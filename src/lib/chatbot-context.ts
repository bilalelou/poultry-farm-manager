// ============================================================
// بناء لقطة بيانات المزرعة والتعاونية مباشرة من PostgreSQL للمساعد الذكي
// ============================================================

import { prisma } from './prisma';
import { DEFAULT_SETTINGS } from './constants';
import type { FarmChatSnapshot } from './chatbot-engine';
import { computeEggInventorySummary, getActiveLayingHensFromFlock } from './flock-sync';
import { computeFeedInventory } from './feed-inventory';
import { getBatchFlockSyncStatus, getIncubatorBatchMetrics } from './incubator-helpers';
import { computeNameCertCountdown } from './cooperative-deadlines';
import { buildVaccinationScheduleView, resolveLinkedVaccinationTargets } from './vaccination-helpers';
import type {
  CoopFoundingDocsConfig,
  FeedMovement,
  FlockGroup,
  FlockMovement,
  IncubatorBatch,
  PaymentStatus,
  RearingBatch,
  Settings,
  VaccinationRecord,
} from './types';
import { addDays } from './utils';

const INFLOW_COOP_TYPES = new Set(['contribution', 'grant', 'coop_sale']);

function formatServerDateOffset(base: Date, daysDelta: number): string {
  const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + daysDelta));
  return d.toISOString().slice(0, 10);
}

function computeAgeWeeksAtIso(
  baseAgeWeeks: number | null | undefined,
  referenceDate: string | Date | null | undefined,
  fallbackStartDate: string | undefined,
  todayIso: string
): number {
  const refRaw = referenceDate || fallbackStartDate;
  if (typeof baseAgeWeeks === 'number' && Number.isFinite(baseAgeWeeks) && baseAgeWeeks >= 0) {
    if (!refRaw) return baseAgeWeeks;
    const refStr = (refRaw instanceof Date ? refRaw.toISOString() : String(refRaw)).slice(0, 10);
    const refMs = new Date(`${refStr}T00:00:00Z`).getTime();
    const todayMs = new Date(`${todayIso}T00:00:00Z`).getTime();
    if (Number.isNaN(refMs) || Number.isNaN(todayMs)) return baseAgeWeeks;
    const days = Math.max(0, Math.floor((todayMs - refMs) / 86_400_000));
    return baseAgeWeeks + Math.floor(days / 7);
  }
  if (!fallbackStartDate) return 0;
  const startMs = new Date(`${fallbackStartDate.slice(0, 10)}T00:00:00Z`).getTime();
  const todayMs = new Date(`${todayIso}T00:00:00Z`).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(todayMs)) return 0;
  return Math.max(0, Math.floor((todayMs - startMs) / (7 * 86_400_000)));
}

function computeDaysToWeekAtIso(
  targetWeek: number,
  ageWeeks: number,
  referenceDate: string | Date | null | undefined,
  fallbackStartDate: string | undefined,
  todayIso: string
): number {
  const totalDaysNeeded = Math.max(0, (targetWeek - ageWeeks) * 7);
  const refRaw = referenceDate || fallbackStartDate;
  if (!refRaw) return totalDaysNeeded;
  const refStr = (refRaw instanceof Date ? refRaw.toISOString() : String(refRaw)).slice(0, 10);
  const refMs = new Date(`${refStr}T00:00:00Z`).getTime();
  const todayMs = new Date(`${todayIso}T00:00:00Z`).getTime();
  if (Number.isNaN(refMs) || Number.isNaN(todayMs)) return totalDaysNeeded;
  const elapsed = Math.max(0, Math.floor((todayMs - refMs) / 86_400_000));
  return Math.max(0, totalDaysNeeded - elapsed);
}

/**
 * استعلام موحد وسريع من قاعدة البيانات لإمداد المساعد الذكي بالأرقام الحقيقية
 */
export async function buildFarmChatSnapshot(now: Date = new Date()): Promise<FarmChatSnapshot> {
  const today = formatServerDateOffset(now, 0);
  const yesterday = formatServerDateOffset(now, -1);

  const [
    settingsRow,
    flockRows,
    flockMoveRows,
    incRows,
    rearRows,
    prodRows,
    saleRows,
    expRows,
    feedRows,
    vaxRows,
    payableRows,
    investorRows,
    valRows,
    coopProfiles,
    coopMembers,
    coopTxs,
    expansionPlans,
    unresolvedErrorsCount,
  ] = await Promise.all([
    prisma.settings.findFirst(),
    prisma.flockGroup.findMany({ orderBy: { id: 'asc' } }),
    prisma.flockMovement.findMany({ orderBy: { date: 'desc' } }),
    prisma.incubatorBatch.findMany({ orderBy: { startDate: 'desc' } }),
    prisma.rearingBatch.findMany({ include: { weeklyLogs: true }, orderBy: { startDate: 'desc' } }),
    prisma.dailyProduction.findMany({ orderBy: { date: 'desc' } }),
    prisma.sale.findMany({ orderBy: { date: 'desc' } }),
    prisma.expense.findMany({ orderBy: { date: 'desc' } }),
    prisma.feedMovement.findMany({ orderBy: { date: 'desc' } }),
    prisma.vaccinationRecord.findMany({ orderBy: { date: 'desc' } }),
    prisma.payableDebt.findMany({ orderBy: { date: 'desc' } }),
    prisma.investor.findMany({ orderBy: { createdAt: 'desc' } }),
    prisma.valuationItem.findMany({ orderBy: { id: 'asc' } }),
    prisma.cooperativeProfile.findMany({ orderBy: { id: 'asc' }, take: 1 }),
    prisma.cooperativeMember.findMany({ orderBy: { id: 'asc' } }),
    prisma.cooperativeTransaction.findMany({ orderBy: { date: 'desc' } }),
    prisma.expansionPlan.findMany({ orderBy: { createdAt: 'desc' }, take: 5 }),
    prisma.systemLog.count({ where: { level: 'error', resolved: false } }),
  ]);

  const settings: Settings = settingsRow
    ? ({
        ...DEFAULT_SETTINGS,
        ...settingsRow,
        feedPrices: settingsRow.feedPrices as Settings['feedPrices'],
        dailyFeedConsumption: settingsRow.dailyFeedConsumption as Settings['dailyFeedConsumption'],
        sellingPrices: settingsRow.sellingPrices as Settings['sellingPrices'],
        targetRates: settingsRow.targetRates as Settings['targetRates'],
      })
    : DEFAULT_SETTINGS;

  // --- القطيع العام والتحركات ---
  const flockGroups: FlockGroup[] = flockRows.map((g) => ({
    id: g.id,
    name: g.name,
    category: g.category as FlockGroup['category'],
    breed: g.breed,
    headCount: g.headCount,
    malesCount: g.malesCount,
    femalesCount: g.femalesCount,
    ageWeeks: g.ageWeeks,
    ageReferenceDate: g.ageReferenceDate ?? undefined,
    housing: g.housing ?? undefined,
    healthStatus: g.healthStatus,
    notes: g.notes ?? undefined,
    createdAt: g.createdAt.toISOString(),
    updatedAt: g.updatedAt.toISOString(),
  }));

  const flockMovements: FlockMovement[] = flockMoveRows.map((m) => ({
    id: m.id,
    date: m.date,
    flockGroupId: m.flockGroupId ?? undefined,
    flockName: m.flockName,
    movementType: m.movementType as FlockMovement['movementType'],
    fromLocation: m.fromLocation ?? undefined,
    toLocation: m.toLocation ?? undefined,
    malesCount: m.malesCount,
    femalesCount: m.femalesCount,
    totalCount: m.totalCount,
    reason: m.reason ?? undefined,
    notes: m.notes ?? undefined,
    createdAt: m.createdAt.toISOString(),
  }));

  const countByCat = (cat: string) =>
    flockGroups.filter((g) => g.category === cat).reduce((s, g) => s + g.headCount, 0);

  const layingHens = getActiveLayingHensFromFlock(flockGroups);
  const totalBirds = flockGroups.reduce((s, g) => s + g.headCount, 0);

  // --- الإنتاج والمخزون ---
  const eggSummary = computeEggInventorySummary(
    prodRows,
    saleRows.map((s) => ({
      ...s,
      type: s.type as 'eggs',
      unitType: s.unitType as 'unit' | 'tray',
      paymentStatus: s.paymentStatus as PaymentStatus,
    })),
    settings.sellingPrices?.egg || 2
  );
  const yesterdayRow = prodRows.find((r) => r.date === yesterday);
  const todayRow = prodRows.find((r) => r.date === today);
  const latestRow = prodRows[0];
  const avgProductionRate =
    prodRows.length > 0
      ? Math.round((prodRows.reduce((s, r) => s + r.productionRate, 0) / prodRows.length) * 10) / 10
      : 0;

  // --- الفقاسة ---
  const incBatches: IncubatorBatch[] = incRows.map((b) => ({
    id: b.id,
    batchCode: b.batchCode,
    startDate: b.startDate,
    eggCount: b.eggCount,
    eggSource: b.eggSource as IncubatorBatch['eggSource'],
    eggCost: b.eggCost,
    fertilizedCount: b.fertilizedCount ?? undefined,
    fertilityRate: b.fertilityRate ?? undefined,
    hatchedChicks: b.hatchedChicks ?? undefined,
    spoiledEggs: b.spoiledEggs ?? undefined,
    hatchRate: b.hatchRate ?? undefined,
    electricityCost: b.electricityCost,
    cleaningCost: b.cleaningCost,
    totalCost: b.totalCost ?? undefined,
    costPerChick: b.costPerChick ?? undefined,
    status: b.status as IncubatorBatch['status'],
    linkedRearingBatchId: b.linkedRearingBatchId ?? undefined,
    notes: b.notes ?? undefined,
    createdAt: b.createdAt.toISOString(),
  }));

  const weeklyLogsByBatch = new Map<number, (typeof rearRows)[number]['weeklyLogs']>();
  for (const r of rearRows) {
    weeklyLogsByBatch.set(r.id, r.weeklyLogs);
  }

  const rearBatches: RearingBatch[] = rearRows.map((r) => ({
    id: r.id,
    batchCode: r.batchCode,
    incubatorBatchId: r.incubatorBatchId ?? undefined,
    startDate: r.startDate,
    initialChickCount: r.initialChickCount,
    initialCostPerChick: r.initialCostPerChick,
    currentHealthyCount: r.currentHealthyCount ?? undefined,
    mortalityCount: r.mortalityCount ?? undefined,
    malesCount: r.malesCount ?? undefined,
    currentAgeWeeks: r.currentAgeWeeks ?? undefined,
    ageReferenceDate: r.ageReferenceDate ?? undefined,
    status: r.status as RearingBatch['status'],
    autoTransferToProduction: r.autoTransferToProduction,
    notes: r.notes ?? undefined,
    createdAt: r.createdAt.toISOString(),
  }));

  const incSummaryList = incBatches.map((b) => {
    const metrics = getIncubatorBatchMetrics(b);
    const sync = getBatchFlockSyncStatus(b, flockGroups, flockMovements, rearBatches);
    return {
      id: b.id!,
      batchCode: b.batchCode,
      startDate: b.startDate,
      day: metrics.day,
      phaseLabel: metrics.phaseLabel,
      status: b.status,
      eggCount: b.eggCount,
      fertilizedCount: b.fertilizedCount ?? null,
      fertilityRate: metrics.fertilityRate,
      hatchedChicks: b.hatchedChicks ?? null,
      overallHatchRate: metrics.overallHatchRate,
      fertileHatchRate: metrics.fertileHatchRate,
      overdueDays: metrics.overdueDays,
      isOverdue: metrics.isOverdue,
      syncedToFlock: sync.syncedToFlock,
      syncedToRearing: sync.syncedToRearing,
    };
  });

  // --- التربية ---
  const rearingSummaryList = rearBatches.map((r) => {
    const logs = weeklyLogsByBatch.get(r.id!) || [];
    const latestLog = logs.length > 0 ? logs[logs.length - 1] : undefined;
    const currentCount =
      latestLog?.remainingCount ??
      r.currentHealthyCount ??
      Math.max(0, r.initialChickCount - (r.mortalityCount || 0));
    const ageWeeks = computeAgeWeeksAtIso(r.currentAgeWeeks, r.ageReferenceDate || r.createdAt, r.startDate, today);
    const daysToWeek21 = computeDaysToWeekAtIso(
      21,
      r.currentAgeWeeks ?? 0,
      r.ageReferenceDate || r.createdAt,
      r.startDate,
      today
    );
    return {
      id: r.id!,
      batchCode: r.batchCode,
      startDate: r.startDate,
      ageWeeks,
      daysToWeek21,
      currentCount,
      malesCount: r.malesCount || 0,
      femalesCount: Math.max(0, currentCount - (r.malesCount || 0)),
      status: r.status,
    };
  });

  // --- التلقيحات ---
  const vaxRecords: VaccinationRecord[] = vaxRows.map((v) => ({
    id: v.id,
    date: v.date,
    recordType: (v.recordType || 'vaccination') as VaccinationRecord['recordType'],
    rearingBatchId: v.rearingBatchId ?? undefined,
    flockGroupId: v.flockGroupId ?? undefined,
    targetName: v.targetName,
    weekNumber: v.weekNumber ?? undefined,
    vaccineName: v.vaccineName,
    vaccineType: v.vaccineType ?? undefined,
    method: v.method ?? undefined,
    dose: v.dose ?? undefined,
    cost: v.cost,
    status: (v.status || 'completed') as VaccinationRecord['status'],
    nextDueDate: v.nextDueDate ?? undefined,
    notes: v.notes ?? undefined,
    createdAt: v.createdAt.toISOString(),
  }));

  const dueItems: FarmChatSnapshot['vaccinations']['dueItems'] = [];
  let completedScheduledCount = 0;
  let dueCount = 0;
  let upcomingCount = 0;
  const seenTargets = new Set<string>();

  for (const r of rearBatches) {
    if (r.status !== 'rearing') continue;
    const linked = resolveLinkedVaccinationTargets(
      { rearingBatch: r },
      { incubatorBatches: incBatches, rearingBatches: rearBatches, flockGroups }
    );
    const targetKey = `r:${linked.rearingBatchId ?? ''}|f:${linked.flockGroupId ?? ''}`;
    seenTargets.add(targetKey);
    const liveAge = computeAgeWeeksAtIso(r.currentAgeWeeks, r.ageReferenceDate || r.createdAt, r.startDate, today);
    const refDate = (r.ageReferenceDate || r.startDate).slice(0, 10);
    const anchorDate = addDays(refDate, -(r.currentAgeWeeks ?? 0) * 7);
    const view = buildVaccinationScheduleView(vaxRecords, {
      rearingBatchId: linked.rearingBatchId,
      flockGroupId: linked.flockGroupId,
      anchorDate,
      liveAgeWeeks: liveAge,
      today,
    });
    completedScheduledCount += view.completedCount;
    for (const row of view.rows) {
      if (row.state === 'due' || row.state === 'upcoming') {
        if (row.state === 'due') dueCount += 1;
        else upcomingCount += 1;
        dueItems.push({
          targetName: linked.displayTargetName,
          weekNumber: row.item.weekNumber,
          vaccineName: row.item.vaccineName,
          scheduledDate: row.scheduledDate,
          daysDelta: row.daysDeltaFromToday,
          state: row.state,
        });
      }
    }
  }

  for (const g of flockGroups) {
    if (g.category !== 'chicks' && g.category !== 'pullets') continue;
    const linked = resolveLinkedVaccinationTargets(
      { flockGroup: g },
      { incubatorBatches: incBatches, rearingBatches: rearBatches, flockGroups }
    );
    const targetKey = `r:${linked.rearingBatchId ?? ''}|f:${linked.flockGroupId ?? ''}`;
    if (seenTargets.has(targetKey)) continue;
    seenTargets.add(targetKey);
    const liveAge = computeAgeWeeksAtIso(g.ageWeeks, g.ageReferenceDate || g.createdAt, undefined, today);
    const refDate = (g.ageReferenceDate || g.createdAt || today).slice(0, 10);
    const anchorDate = addDays(refDate, -(g.ageWeeks ?? 0) * 7);
    const view = buildVaccinationScheduleView(vaxRecords, {
      rearingBatchId: linked.rearingBatchId,
      flockGroupId: linked.flockGroupId,
      anchorDate,
      liveAgeWeeks: liveAge,
      today,
    });
    completedScheduledCount += view.completedCount;
    for (const row of view.rows) {
      if (row.state === 'due' || row.state === 'upcoming') {
        if (row.state === 'due') dueCount += 1;
        else upcomingCount += 1;
        dueItems.push({
          targetName: g.name,
          weekNumber: row.item.weekNumber,
          vaccineName: row.item.vaccineName,
          scheduledDate: row.scheduledDate,
          daysDelta: row.daysDeltaFromToday,
          state: row.state,
        });
      }
    }
  }

  // --- الأعلاف ---
  const feedMovements: FeedMovement[] = feedRows.map((m) => ({
    id: m.id,
    date: m.date,
    movementType: m.movementType as FeedMovement['movementType'],
    feedType: (m.feedType || 'layer') as FeedMovement['feedType'],
    quantityKg: m.quantityKg,
    cost: m.cost,
    expenseId: m.expenseId ?? undefined,
    notes: m.notes ?? undefined,
    createdAt: m.createdAt.toISOString(),
  }));

  const feedSummary = computeFeedInventory(feedMovements, flockGroups, settings, today);

  // --- المالية والديون ---
  const totalSalesRevenue = saleRows.reduce((s, r) => s + r.total, 0);
  const totalExpenses = expRows.reduce((s, r) => s + r.total, 0);
  const foundationExpenses = expRows.filter((e) => e.scope === 'foundation').reduce((s, e) => s + e.total, 0);
  const operationalExpenses = expRows.filter((e) => e.type === 'operational').reduce((s, e) => s + e.total, 0);
  const capitalExpenses = expRows.filter((e) => e.type === 'capital').reduce((s, e) => s + e.total, 0);
  const todayExpensesTotal = expRows.filter((e) => e.date === today).reduce((s, e) => s + e.total, 0);

  let customerReceivablesTotal = 0;
  let unpaidSalesCount = 0;
  for (const s of saleRows) {
    const paid = s.paymentStatus === 'paid' ? (s.paidAmount ?? s.total) : (s.paidAmount ?? 0);
    const rem = Math.max(0, Math.round((s.total - paid) * 100) / 100);
    if (rem > 0) {
      customerReceivablesTotal = Math.round((customerReceivablesTotal + rem) * 100) / 100;
      unpaidSalesCount += 1;
    }
  }

  let payableRemainingTotal = 0;
  let unpaidPayablesCount = 0;
  for (const d of payableRows) {
    const rem = Math.max(0, Math.round((d.totalAmount - d.paidAmount) * 100) / 100);
    if (rem > 0) {
      payableRemainingTotal = Math.round((payableRemainingTotal + rem) * 100) / 100;
      unpaidPayablesCount += 1;
    }
  }

  // --- التعاونية ---
  const coopProfile = coopProfiles[0];
  const cfg = (coopProfile?.foundingDocsConfig || null) as CoopFoundingDocsConfig | null;
  const deadlineCountdown = computeNameCertCountdown(cfg?.nameCertIssueDate || '2026-11-25', now);
  const activeMembers = coopMembers.filter((m) => m.status === 'active');
  const paidCapitalTotal = activeMembers.reduce((s, m) => s + (m.paidCapital || 0), 0);
  const inflowsTotal = coopTxs.filter((t) => INFLOW_COOP_TYPES.has(t.type)).reduce((s, t) => s + t.amount, 0);
  const outflowsTotal = coopTxs.filter((t) => !INFLOW_COOP_TYPES.has(t.type)).reduce((s, t) => s + t.amount, 0);

  return {
    generatedAt: now.toISOString(),
    today,
    yesterday,
    currencySymbol: settings.currencySymbol || 'د.م',
    flock: {
      totalBirds,
      layingHens,
      pullets: countByCat('pullets'),
      roosters: countByCat('roosters'),
      chicks: countByCat('chicks'),
      broilers: countByCat('broilers'),
      groups: flockGroups.map((g) => ({
        id: g.id!,
        name: g.name,
        category: g.category,
        headCount: g.headCount,
        malesCount: g.malesCount || 0,
        femalesCount: g.femalesCount || 0,
        ageWeeks: computeAgeWeeksAtIso(g.ageWeeks, g.ageReferenceDate || g.createdAt, undefined, today),
        housing: g.housing,
        healthStatus: g.healthStatus,
      })),
    },
    production: {
      totalRecords: prodRows.length,
      yesterdayDate: yesterday,
      yesterdayEggs: yesterdayRow?.totalEggsCollected ?? null,
      yesterdayRate: yesterdayRow?.productionRate ?? null,
      todayDate: today,
      todayEggs: todayRow?.totalEggsCollected ?? null,
      todayRate: todayRow?.productionRate ?? null,
      latestDate: latestRow?.date ?? null,
      latestEggs: latestRow?.totalEggsCollected ?? null,
      totalNetSaleableEggs: eggSummary.totalNetSaleableEggs,
      totalSoldEggsUnits: eggSummary.totalSoldEggsUnits,
      currentEggsStock: eggSummary.currentEggsStock,
      availableTrays: eggSummary.availableTrays,
      availableLooseEggs: eggSummary.availableLooseEggs,
      estimatedStockValue: eggSummary.estimatedValue,
      avgProductionRate,
    },
    incubator: {
      capacity: settings.incubatorCapacity || 605,
      activeCount: incSummaryList.filter((b) => b.status === 'incubating').length,
      hatchedCount: incSummaryList.filter((b) => b.status !== 'incubating').length,
      totalEggsInActive: incSummaryList.filter((b) => b.status === 'incubating').reduce((s, b) => s + b.eggCount, 0),
      batches: incSummaryList,
    },
    rearing: {
      activeCount: rearingSummaryList.filter((r) => r.status === 'rearing').length,
      completedCount: rearingSummaryList.filter((r) => r.status !== 'rearing').length,
      totalActiveBirds: rearingSummaryList.filter((r) => r.status === 'rearing').reduce((s, r) => s + r.currentCount, 0),
      batches: rearingSummaryList,
    },
    vaccinations: {
      totalRecords: vaxRecords.length,
      completedScheduledCount,
      dueCount,
      upcomingCount,
      dueItems: dueItems.slice(0, 12),
      recentCompleted: vaxRecords
        .filter((v) => v.status === 'completed')
        .slice(0, 5)
        .map((v) => ({
          date: v.date,
          targetName: v.targetName,
          vaccineName: v.vaccineName,
          recordType: v.recordType,
        })),
    },
    feed: {
      currentStockKg: feedSummary.currentStockKg,
      dailyConsumptionKg: feedSummary.dailyFlockConsumptionKg,
      daysRemaining: feedSummary.daysRemaining,
      estimatedStockValue: feedSummary.estimatedStockValue,
      stockByType: feedSummary.stockByType,
      unloggedDaysTotal: Object.values(feedSummary.unloggedDaysByType).reduce((s, n) => s + n, 0),
    },
    finance: {
      totalSalesRevenue: Math.round(totalSalesRevenue * 100) / 100,
      totalExpenses: Math.round(totalExpenses * 100) / 100,
      foundationExpenses: Math.round(foundationExpenses * 100) / 100,
      operationalExpenses: Math.round(operationalExpenses * 100) / 100,
      capitalExpenses: Math.round(capitalExpenses * 100) / 100,
      netCashPosition: Math.round((totalSalesRevenue - totalExpenses) * 100) / 100,
      todayExpensesTotal: Math.round(todayExpensesTotal * 100) / 100,
      recentExpenses: expRows.slice(0, 6).map((e) => ({
        date: e.date,
        description: e.description,
        total: e.total,
        category: e.category,
        scope: e.scope,
      })),
      customerReceivablesTotal,
      unpaidSalesCount,
      payableRemainingTotal,
      unpaidPayablesCount,
    },
    investors: {
      count: investorRows.length,
      totalInvested: Math.round(investorRows.reduce((s, i) => s + i.investedAmount, 0) * 100) / 100,
      assetsTotalValue: Math.round(valRows.reduce((s, v) => s + v.totalValue, 0) * 100) / 100,
      valuationItemsCount: valRows.length,
    },
    cooperative: {
      name: cfg?.coopName || coopProfile?.name || 'تعاونية مراعي الوادي',
      membersCount: coopMembers.length,
      activeMembersCount: activeMembers.length,
      paidCapitalTotal: Math.round(paidCapitalTotal * 100) / 100,
      treasuryBalance: Math.round((inflowsTotal - outflowsTotal) * 100) / 100,
      inflowsTotal: Math.round(inflowsTotal * 100) / 100,
      outflowsTotal: Math.round(outflowsTotal * 100) / 100,
      recentTransactions: coopTxs.slice(0, 6).map((t) => ({
        date: t.date,
        description: t.description,
        amount: t.amount,
        type: t.type,
      })),
      deadlineCountdown: deadlineCountdown
        ? {
            issueDate: deadlineCountdown.issueDate,
            deadlineDate: deadlineCountdown.deadlineDate,
            elapsedDays: deadlineCountdown.elapsedDays,
            remainingDays: deadlineCountdown.remainingDays,
            isExpired: deadlineCountdown.isExpired,
            isUrgent: deadlineCountdown.isUrgent,
          }
        : null,
    },
    expansion: {
      savedPlansCount: expansionPlans.length,
      latestPlanName: expansionPlans[0]?.name ?? null,
      targetMonthlyProfit: expansionPlans[0]?.targetMonthlyProfit ?? null,
      durationMonths: expansionPlans[0]?.durationMonths ?? null,
    },
    system: {
      unresolvedErrorsCount,
    },
  };
}
