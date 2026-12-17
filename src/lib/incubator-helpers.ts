// ============================================================
// حسابات ومقاييس دفعات الفقاسة ومزامنتها مع التربية والقطيع العام والتقييم
// ============================================================

import { db, getSettings } from './db';
import { logSystemEvent } from './logger';
import { planInternalEggAllocations } from './flock-sync';
import type {
  EggSource,
  FlockGroup,
  FlockMovement,
  IncubatorBatch,
  IncubatorEggSourceEntry,
  RearingBatch,
} from './types';
import { addDays, generateBatchCode, getIncubatorDay, todayISO } from './utils';

export interface IncubatorBatchMetrics {
  day: number;
  expectedDay7: string;
  expectedDay18: string;
  expectedDay21: string;
  daysRemaining: number;
  overdueDays: number;
  isOverdue: boolean;
  isReadyToHatch: boolean;
  progressPercent: number;
  phase: 'phase1' | 'phase2' | 'due_or_overdue' | 'completed';
  phaseLabel: string;
  hasCandling: boolean;
  hasHatch: boolean;
  fertilityRate: number | null;
  overallHatchRate: number | null;
  fertileHatchRate: number | null;
  unhatchedEggs: number | null;
  unhatchedRate: number | null;
  totalCost: number;
  costPerEgg: number;
  costPerChick: number | null;
}

export interface BatchFlockSyncStatus {
  syncedToFlock: boolean;
  matchedGroup?: FlockGroup;
  syncedToRearing: boolean;
  needsFlockSync: boolean;
}

export interface SyncIncubatorResult {
  flockGroupId?: number;
  rearingBatchId?: number;
  addedChicks: number;
  alreadyInFlock: boolean;
  alreadyInRearing: boolean;
  overallHatchRate: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value * 10) / 10));
}

export function normalizeEggSourcesForForm(
  batch?: Partial<IncubatorBatch> | null
): IncubatorEggSourceEntry[] {
  if (Array.isArray(batch?.eggSources) && batch.eggSources.length > 0) {
    return batch.eggSources.map((s) => ({
      sourceType: s.sourceType === 'internal' ? 'internal' : 'external',
      sourceName: s.sourceName || (s.sourceType === 'internal' ? 'إنتاج المزرعة' : 'شراء خارجي'),
      eggCount: Math.max(0, Math.round(Number(s.eggCount) || 0)),
      eggCost: Math.max(0, Math.round((Number(s.eggCost) || 0) * 100) / 100),
      deductedFromProduction: s.deductedFromProduction,
      allocatedRows: s.allocatedRows,
    }));
  }
  const count = Math.max(0, Math.round(Number(batch?.eggCount) || 0));
  const cost = Math.max(0, Math.round((Number(batch?.eggCost) || 0) * 100) / 100);
  const sourceType = batch?.eggSource === 'internal' ? 'internal' : 'external';
  return [
    {
      sourceType,
      sourceName: sourceType === 'internal' ? 'إنتاج المزرعة' : 'شراء خارجي',
      eggCount: count,
      eggCost: cost,
    },
  ];
}

export function summarizeEggSources(entries: IncubatorEggSourceEntry[]): {
  eggCount: number;
  eggCost: number;
  eggSource: EggSource;
  normalizedSources: IncubatorEggSourceEntry[];
} {
  const normalizedSources = entries
    .map((e) => ({
      sourceType: (e.sourceType === 'internal' ? 'internal' : 'external') as 'internal' | 'external',
      sourceName:
        (e.sourceName || '').trim() || (e.sourceType === 'internal' ? 'إنتاج المزرعة' : 'شراء خارجي'),
      eggCount: Math.max(0, Math.round(Number(e.eggCount) || 0)),
      eggCost: Math.max(0, Math.round((Number(e.eggCost) || 0) * 100) / 100),
      ...(e.deductedFromProduction !== undefined ? { deductedFromProduction: e.deductedFromProduction } : {}),
      ...(Array.isArray(e.allocatedRows) && e.allocatedRows.length > 0 ? { allocatedRows: e.allocatedRows } : {}),
    }))
    .filter((e) => e.eggCount > 0 || (e.eggCost ?? 0) > 0);

  const eggCount = normalizedSources.reduce((s, e) => s + e.eggCount, 0);
  const eggCost = round2(normalizedSources.reduce((s, e) => s + (e.eggCost ?? 0), 0));
  const hasInternal = normalizedSources.some((e) => e.sourceType === 'internal');
  const hasExternal = normalizedSources.some((e) => e.sourceType === 'external');

  let eggSource: EggSource = 'external';
  if (hasInternal && hasExternal) eggSource = 'mixed';
  else if (hasInternal) eggSource = 'internal';
  else if (normalizedSources.length > 1) eggSource = 'mixed';

  return { eggCount, eggCost, eggSource, normalizedSources };
}

export function formatEggSourcesDisplay(
  batch: Pick<IncubatorBatch, 'eggSource' | 'eggSources'>
): string {
  if (Array.isArray(batch.eggSources) && batch.eggSources.length > 0) {
    return batch.eggSources
      .map((s) => `${s.sourceName || (s.sourceType === 'internal' ? 'داخلي' : 'خارجي')} (${s.eggCount})`)
      .join(' + ');
  }
  if (batch.eggSource === 'internal') return 'إنتاج داخلي';
  if (batch.eggSource === 'mixed') return 'مصادر متعددة';
  return 'شراء خارجي';
}

/**
 * اقتطاع البيض الداخلي المخصص للتفقيس تلقائياً من صفوف الإنتاج اليومي في قاعدة البيانات
 * وتوثيق الصفوف التي تم الأخذ منها داخل بيانات المصدر، دون تكرار الاقتطاع عند التعديل.
 */
export async function applyInternalEggDeductionsForBatch(
  entries: IncubatorEggSourceEntry[],
  batchCode: string,
  strategy: 'newest' | 'oldest' = 'newest',
  manualCountsById?: Record<number, number>
): Promise<{
  updatedEntries: IncubatorEggSourceEntry[];
  totalDeducted: number;
  shortfall: number;
  affectedDates: string[];
}> {
  const pendingIndices = entries
    .map((e, idx) => ({ e, idx }))
    .filter(({ e }) => {
      if (e.sourceType !== 'internal' || e.eggCount <= 0) return false;
      const alreadyAllocated = Array.isArray(e.allocatedRows)
        ? e.allocatedRows.reduce((s, r) => s + (r.count || 0), 0)
        : 0;
      if (e.deductedFromProduction && alreadyAllocated >= e.eggCount) return false;
      return true;
    });

  if (pendingIndices.length === 0) {
    return { updatedEntries: entries, totalDeducted: 0, shortfall: 0, affectedDates: [] };
  }

  const [productions, sales] = await Promise.all([
    db.dailyProduction.toArray(),
    db.sales.toArray(),
  ]);

  let currentProds = [...productions];
  const updatedEntries = entries.map((e) => ({
    ...e,
    allocatedRows: e.allocatedRows ? [...e.allocatedRows] : undefined,
  }));
  let totalDeducted = 0;
  let totalShortfall = 0;
  const affectedDates: string[] = [];

  for (const { idx } of pendingIndices) {
    const entry = updatedEntries[idx];
    const alreadyAllocated = Array.isArray(entry.allocatedRows)
      ? entry.allocatedRows.reduce((s, r) => s + (r.count || 0), 0)
      : 0;
    const neededDelta = entry.deductedFromProduction
      ? Math.max(0, entry.eggCount - alreadyAllocated)
      : entry.eggCount;

    if (neededDelta <= 0) continue;

    const plan = planInternalEggAllocations(
      currentProds,
      sales,
      neededDelta,
      batchCode,
      strategy,
      manualCountsById
    );

    for (const alloc of plan.allocations) {
      await db.dailyProduction.update(alloc.productionId, {
        incubatorEggs: alloc.newIncubatorEggs,
        netSaleableEggs: alloc.newNetSaleableEggs,
        notes: alloc.notes,
      });
      currentProds = currentProds.map((p) =>
        p.id === alloc.productionId
          ? {
              ...p,
              incubatorEggs: alloc.newIncubatorEggs,
              netSaleableEggs: alloc.newNetSaleableEggs,
              notes: alloc.notes,
            }
          : p
      );
      if (!affectedDates.includes(alloc.date)) {
        affectedDates.push(alloc.date);
      }
    }

    const newRows = plan.allocations.map((a) => ({
      productionId: a.productionId,
      date: a.date,
      count: a.takenCount,
    }));
    entry.allocatedRows = [...(entry.allocatedRows || []), ...newRows];
    entry.deductedFromProduction = true;
    totalDeducted += plan.allocatedTotal;
    totalShortfall += plan.shortfall;
  }

  return { updatedEntries, totalDeducted, shortfall: totalShortfall, affectedDates };
}

/**
 * حساب كافة المؤشرات الزمنية والإنتاجية والمالية لدفعة الفقاسة بشكل موثوق
 * يشمل: نسبة الخروج من إجمالي البيض، نسبة الفقس من المخصب، وتجاوز مدة 21 يوماً
 */
export function getIncubatorBatchMetrics(batch: IncubatorBatch): IncubatorBatchMetrics {
  const day = getIncubatorDay(batch.startDate);
  const expectedDay7 = addDays(batch.startDate, 6);
  const expectedDay18 = addDays(batch.startDate, 17);
  const expectedDay21 = addDays(batch.startDate, 20);
  const daysRemaining = Math.max(0, 21 - day);
  const overdueDays = batch.status === 'incubating' && day > 21 ? day - 21 : 0;
  const isOverdue = overdueDays > 0;
  const isReadyToHatch = batch.status === 'incubating' && day >= 21;
  const progressPercent =
    batch.status === 'incubating' ? Math.min(100, Math.max(0, Math.round((day / 21) * 100))) : 100;

  let phase: IncubatorBatchMetrics['phase'] = 'completed';
  let phaseLabel = batch.status === 'transferred' ? 'منقولة للتربية' : 'تم الفقس';
  if (batch.status === 'incubating') {
    if (day <= 18) {
      phase = 'phase1';
      phaseLabel = 'المرحلة الأولى (الحضن والتقليب 1-18)';
    } else if (day <= 21) {
      phase = 'phase2';
      phaseLabel = 'مرحلة التفقيس (إيقاف التقليب 19-21)';
    } else {
      phase = 'due_or_overdue';
      phaseLabel = `تجاوز مدة 21 يوماً (+${overdueDays} ${overdueDays === 1 ? 'يوم' : 'أيام'})`;
    }
  }

  const hasCandling = batch.fertilizedCount != null && Number.isFinite(batch.fertilizedCount);
  const hasHatch = batch.hatchedChicks != null && Number.isFinite(batch.hatchedChicks);

  const fertilityRate =
    hasCandling && batch.eggCount > 0
      ? clampPercent((batch.fertilizedCount! / batch.eggCount) * 100)
      : batch.fertilityRate != null
        ? clampPercent(batch.fertilityRate)
        : null;

  // نسبة التي خرجت من إجمالي البيض الموضوع في الفقاسة
  const overallHatchRate =
    hasHatch && batch.eggCount > 0
      ? clampPercent((batch.hatchedChicks! / batch.eggCount) * 100)
      : null;

  // نسبة الفقس من المخصب (إذا كان الفحص الضوئي مسجلاً)
  const fertileHatchRate =
    hasHatch && hasCandling && batch.fertilizedCount! > 0
      ? clampPercent((batch.hatchedChicks! / batch.fertilizedCount!) * 100)
      : batch.hatchRate != null && hasHatch
        ? clampPercent(batch.hatchRate)
        : null;

  const unhatchedEggs = hasHatch
    ? batch.spoiledEggs != null && Number.isFinite(batch.spoiledEggs)
      ? Math.max(0, batch.spoiledEggs)
      : Math.max(0, batch.eggCount - batch.hatchedChicks!)
    : null;

  const unhatchedRate =
    unhatchedEggs != null && batch.eggCount > 0
      ? clampPercent((unhatchedEggs / batch.eggCount) * 100)
      : null;

  const totalCost = round2((batch.eggCost || 0) + (batch.electricityCost || 0) + (batch.cleaningCost || 0));
  const costPerEgg = batch.eggCount > 0 ? round2(totalCost / batch.eggCount) : 0;
  const costPerChick =
    hasHatch && batch.hatchedChicks! > 0 ? round2(totalCost / batch.hatchedChicks!) : null;

  return {
    day,
    expectedDay7,
    expectedDay18,
    expectedDay21,
    daysRemaining,
    overdueDays,
    isOverdue,
    isReadyToHatch,
    progressPercent,
    phase,
    phaseLabel,
    hasCandling,
    hasHatch,
    fertilityRate,
    overallHatchRate,
    fertileHatchRate,
    unhatchedEggs,
    unhatchedRate,
    totalCost,
    costPerEgg,
    costPerChick,
  };
}

/**
 * التحقق مما إذا كانت كتاكيت دفعة الفقاسة قد أضيفت مسبقاً للقطيع العام أو التربية
 */
export function getBatchFlockSyncStatus(
  batch: IncubatorBatch,
  flockGroups: FlockGroup[],
  flockMovements: FlockMovement[],
  rearingBatches: RearingBatch[] = []
): BatchFlockSyncStatus {
  const code = batch.batchCode?.trim();
  const matchedGroup = code
    ? flockGroups.find(
        (g) => g.name.includes(code) || (g.notes || '').includes(code)
      )
    : undefined;

  const hasAdditionMovement = code
    ? flockMovements.some(
        (m) =>
          m.movementType === 'addition' &&
          (m.flockName.includes(code) ||
            (m.reason || '').includes(code) ||
            (m.notes || '').includes(code) ||
            (m.fromLocation || '').includes(code))
      )
    : false;

  const syncedToFlock = Boolean(matchedGroup || hasAdditionMovement);
  const syncedToRearing = Boolean(
    batch.linkedRearingBatchId != null ||
      (batch.id != null && rearingBatches.some((r) => r.incubatorBatchId === batch.id))
  );

  const chicks = batch.hatchedChicks ?? 0;
  const needsFlockSync = chicks > 0 && !syncedToFlock;

  return {
    syncedToFlock,
    matchedGroup,
    syncedToRearing,
    needsFlockSync,
  };
}

/**
 * مزامنة الكتاكيت الخارجة من الفقاسة مع القطيع العام ودفعات التربية وتقييم الأصول بشكل آمن دون تكرار
 */
export async function syncIncubatorBatchToFlockAndRearing(
  batch: IncubatorBatch,
  options: {
    createRearing?: boolean;
    housing?: string;
    hatchDate?: string;
  } = {}
): Promise<SyncIncubatorResult> {
  const chicks = Math.max(0, Math.round(batch.hatchedChicks ?? 0));
  const metrics = getIncubatorBatchMetrics(batch);
  const overallHatchRate = metrics.overallHatchRate ?? 0;

  if (!batch.id || chicks <= 0) {
    return {
      addedChicks: 0,
      alreadyInFlock: false,
      alreadyInRearing: false,
      overallHatchRate,
    };
  }

  const hatchDate = options.hatchDate || todayISO();
  const housing = options.housing || 'حضّانة الكتاكيت';
  const createRearing = options.createRearing !== false;

  const [flockGroups, flockMovements, rearingBatches, valuations, settings] = await Promise.all([
    db.flockGroups.toArray(),
    db.flockMovements.toArray(),
    db.rearingBatches.toArray(),
    db.valuationItems.toArray(),
    getSettings(),
  ]);

  const status = getBatchFlockSyncStatus(batch, flockGroups, flockMovements, rearingBatches);

  let flockGroupId = status.matchedGroup?.id;
  const alreadyInFlock = status.syncedToFlock;

  if (!alreadyInFlock) {
    const createdGroupId = await db.flockGroups.add({
      name: `كتاكيت فقاسة ${batch.batchCode}`,
      category: 'chicks',
      breed: 'بلدي خليط',
      headCount: chicks,
      malesCount: 0,
      femalesCount: chicks,
      ageWeeks: 0,
      ageReferenceDate: hatchDate,
      housing,
      healthStatus: 'ممتازة',
      notes: `ناتجة عن دفعة الفقاسة ${batch.batchCode} (${chicks} كتكوت من ${batch.eggCount} بيضة — نسبة الخروج ${overallHatchRate}%). غير مفروزة جنسياً بعد.`,
    });
    flockGroupId = typeof createdGroupId === 'number' ? createdGroupId : undefined;

    await db.flockMovements.add({
      date: hatchDate,
      flockGroupId,
      flockName: `كتاكيت فقاسة ${batch.batchCode}`,
      movementType: 'addition',
      fromLocation: `الفقاسة (${batch.batchCode})`,
      toLocation: housing,
      malesCount: 0,
      femalesCount: chicks,
      totalCount: chicks,
      reason: `فقس دفعة ${batch.batchCode} — خروج ${chicks} كتكوت (${overallHatchRate}%)`,
    });
  }

  let rearingBatchId =
    batch.linkedRearingBatchId ??
    rearingBatches.find((r) => r.incubatorBatchId === batch.id)?.id;
  const alreadyInRearing = status.syncedToRearing;

  if (createRearing && !alreadyInRearing) {
    const createdRearingId = await db.rearingBatches.add({
      batchCode: generateBatchCode('T'),
      incubatorBatchId: batch.id,
      startDate: hatchDate,
      initialChickCount: chicks,
      initialCostPerChick: metrics.costPerChick ?? 0,
      currentHealthyCount: chicks,
      mortalityCount: 0,
      malesCount: 0,
      currentAgeWeeks: 0,
      ageReferenceDate: hatchDate,
      status: 'rearing',
      autoTransferToProduction: true,
      notes: `محولة من دفعة الفقاسة ${batch.batchCode} (${chicks} كتكوت من أصل ${batch.eggCount} بيضة، نسبة الخروج ${overallHatchRate}%)`,
      createdAt: hatchDate,
    });
    rearingBatchId = typeof createdRearingId === 'number' ? createdRearingId : undefined;

    await db.incubatorBatches.update(batch.id, {
      status: 'transferred',
      linkedRearingBatchId: rearingBatchId,
    });
  }

  // تحديث تقييم الأصول لاستبدال البيض المحضون بقيمة الكتاكيت الخارجة دون تكرار
  if (!alreadyInFlock) {
    try {
      const unitValue =
        metrics.costPerChick && metrics.costPerChick > 0
          ? metrics.costPerChick
          : settings?.sellingPrices?.chick || 7;
      const totalValue = round2(chicks * unitValue);

      const eggVal = valuations.find(
        (v) =>
          (v.notes || '').includes(batch.batchCode) &&
          (v.name.includes('بيض') || v.category === 'cash')
      );
      const existingChickVal = valuations.find(
        (v) =>
          v.category === 'livestock' &&
          (v.name.includes(batch.batchCode) || (v.notes || '').includes(batch.batchCode))
      );

      if (existingChickVal?.id) {
        await db.valuationItems.update(existingChickVal.id, {
          name: `كتاكيت فقاسة ${batch.batchCode} (${chicks} كتكوت)`,
          quantity: chicks,
          unitValue,
          totalValue,
          notes: `ناتجة عن دفعة ${batch.batchCode} (نسبة الخروج ${overallHatchRate}%)`,
        });
      } else if (eggVal?.id) {
        await db.valuationItems.update(eggVal.id, {
          category: 'livestock',
          name: `كتاكيت فقاسة ${batch.batchCode} (${chicks} كتكوت)`,
          quantity: chicks,
          unitValue,
          totalValue,
          notes: `تحويل من بيض دفعة ${batch.batchCode} بعد الفقس (${chicks} من ${batch.eggCount} بيضة)`,
        });
      } else {
        await db.valuationItems.add({
          category: 'livestock',
          name: `كتاكيت فقاسة ${batch.batchCode} (${chicks} كتكوت)`,
          quantity: chicks,
          unitValue,
          totalValue,
          notes: `ناتجة عن دفعة ${batch.batchCode} (نسبة الخروج ${overallHatchRate}%)`,
        });
      }
    } catch (err) {
      console.warn('Valuation sync warning after hatch:', err);
    }
  }

  await logSystemEvent({
    level: 'info',
    source: 'ui',
    page: '/incubator',
    message: `تمت مزامنة فقس الدفعة ${batch.batchCode}: ${chicks} كتكوت (${overallHatchRate}% من إجمالي البيض) إلى القطيع العام${createRearing ? ' والتربية' : ''}`,
  });

  return {
    flockGroupId,
    rearingBatchId,
    addedChicks: alreadyInFlock ? 0 : chicks,
    alreadyInFlock,
    alreadyInRearing,
    overallHatchRate,
  };
}

/**
 * حفظ نتائج الفقس لدفعة الفقاسة وتحديث النسب، مع خيار الترحيل التلقائي للقطيع العام والتربية
 */
export async function saveIncubatorHatchResult(
  batch: IncubatorBatch,
  input: {
    hatchedChicks: number;
    spoiledEggs?: number;
    syncToFlockAndRearing?: boolean;
  }
): Promise<{
  updatedBatch: IncubatorBatch;
  overallHatchRate: number;
  fertileHatchRate: number;
  syncResult?: SyncIncubatorResult;
}> {
  if (!batch.id) {
    throw new Error('معرّف دفعة الفقاسة غير موجود');
  }

  const hatched = Math.max(0, Math.min(batch.eggCount || 1000000, Math.round(input.hatchedChicks || 0)));
  const spoiled =
    input.spoiledEggs !== undefined && Number.isFinite(input.spoiledEggs)
      ? Math.max(0, Math.round(input.spoiledEggs))
      : Math.max(0, (batch.eggCount || 0) - hatched);

  const baseForRate =
    batch.fertilizedCount != null && batch.fertilizedCount > 0
      ? batch.fertilizedCount
      : batch.eggCount || 1;
  const fertileHatchRate = clampPercent((hatched / baseForRate) * 100);
  const overallHatchRate =
    batch.eggCount > 0 ? clampPercent((hatched / batch.eggCount) * 100) : 0;

  const totalCost = round2(
    (batch.eggCost || 0) + (batch.electricityCost || 0) + (batch.cleaningCost || 0)
  );
  const costPerChick = hatched > 0 ? round2(totalCost / hatched) : 0;

  const nextStatus: IncubatorBatch['status'] =
    batch.status === 'transferred' ? 'transferred' : 'hatched';

  await db.incubatorBatches.update(batch.id, {
    hatchedChicks: hatched,
    spoiledEggs: spoiled,
    hatchRate: fertileHatchRate,
    totalCost,
    costPerChick,
    status: nextStatus,
  });

  const updatedBatch: IncubatorBatch = {
    ...batch,
    hatchedChicks: hatched,
    spoiledEggs: spoiled,
    hatchRate: fertileHatchRate,
    totalCost,
    costPerChick,
    status: nextStatus,
  };

  let syncResult: SyncIncubatorResult | undefined;
  if (input.syncToFlockAndRearing !== false && hatched > 0) {
    syncResult = await syncIncubatorBatchToFlockAndRearing(updatedBatch, {
      createRearing: true,
    });
    if (syncResult.rearingBatchId) {
      updatedBatch.status = 'transferred';
      updatedBatch.linkedRearingBatchId = syncResult.rearingBatchId;
    }
  }

  return {
    updatedBatch,
    overallHatchRate,
    fertileHatchRate,
    syncResult,
  };
}
