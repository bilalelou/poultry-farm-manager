// ============================================================
// مزامنة القطيع العام مع سجلات الإنتاج اليومي والنفوق
// ============================================================

import { db } from './db';
import type { DailyProduction, FlockGroup, IncubatorEggSourceEntry, Sale, UnitType } from './types';

export interface EggInventorySummary {
  totalNetSaleableEggs: number;
  totalSoldEggsUnits: number;
  currentEggsStock: number;
  availableTrays: number;
  availableLooseEggs: number;
  estimatedValue: number;
}

export type EggSaleAllocationStatus = 'sold' | 'partial' | 'unsold';

export interface EggProductionSaleStatus {
  status: EggSaleAllocationStatus;
  soldCount: number;
  remainingCount: number;
  totalSaleable: number;
}

/**
 * تحويل كمية البيع إلى عدد بيضات (الصينية = 30 بيضة)
 */
export function toEggUnits(quantity: number, unitType: UnitType): number {
  const safeQty = Number.isFinite(quantity) && quantity > 0 ? quantity : 0;
  return unitType === 'tray' ? safeQty * 30 : safeQty;
}

/**
 * حساب ملخص مخزون البيض المتوفر للبيع بعد خصم جميع المبيعات (كاملة وجزئية)
 */
export function computeEggInventorySummary(
  productions: Array<Pick<DailyProduction, 'netSaleableEggs'>>,
  sales: Array<Pick<Sale, 'type' | 'quantity' | 'unitType'>>,
  eggUnitPrice: number = 1.5
): EggInventorySummary {
  const totalNetSaleableEggs = productions.reduce((sum, p) => sum + Math.max(0, p.netSaleableEggs || 0), 0);
  const totalSoldEggsUnits = sales
    .filter(s => s.type === 'eggs')
    .reduce((sum, s) => sum + toEggUnits(s.quantity, s.unitType), 0);
  const currentEggsStock = Math.max(0, totalNetSaleableEggs - totalSoldEggsUnits);
  return {
    totalNetSaleableEggs,
    totalSoldEggsUnits,
    currentEggsStock,
    availableTrays: Math.floor(currentEggsStock / 30),
    availableLooseEggs: currentEggsStock % 30,
    estimatedValue: Math.round(currentEggsStock * eggUnitPrice * 100) / 100,
  };
}

/**
 * معاينة أثر بيع كمية محددة (جزئية أو كاملة) على المخزون المتوفر
 */
export function previewEggSaleDeduction(
  currentStock: number,
  quantity: number,
  unitType: UnitType
): { eggsToDeduct: number; remainingStock: number; exceedsStock: boolean } {
  const eggsToDeduct = toEggUnits(quantity, unitType);
  return {
    eggsToDeduct,
    remainingStock: Math.max(0, currentStock - eggsToDeduct),
    exceedsStock: eggsToDeduct > currentStock,
  };
}

/**
 * توزيع الكميات المباعة من البيض على صفوف الإنتاج اليومي بنظام الأقدم أولاً (FIFO):
 * - يمتلئ كل صف قديم بـ 'sold' (تم البيع) حتى يستنفد الكمية المباعة
 * - الصف الذي يكتمل عنده البيع مع وجود بقية يظهر 'partial' (تم البيع بشكل جزئي + العدد المباع والمتبقي)
 * - الصفوف الأحدث المتبقية تظهر 'unsold'
 */
export function computeProductionEggSaleStatuses<
  T extends Pick<DailyProduction, 'id' | 'date' | 'netSaleableEggs'>
>(
  productions: T[],
  sales: Array<Pick<Sale, 'type' | 'quantity' | 'unitType'>>
): Map<T, EggProductionSaleStatus> {
  let remainingSold = sales
    .filter(s => s.type === 'eggs')
    .reduce((sum, s) => sum + toEggUnits(s.quantity, s.unitType), 0);

  const orderedOldestFirst = [...productions].sort(
    (a, b) => a.date.localeCompare(b.date) || (a.id ?? 0) - (b.id ?? 0)
  );

  const result = new Map<T, EggProductionSaleStatus>();

  for (const row of orderedOldestFirst) {
    const totalSaleable = Math.max(0, row.netSaleableEggs || 0);
    if (totalSaleable === 0) {
      result.set(row, {
        status: 'unsold',
        soldCount: 0,
        remainingCount: 0,
        totalSaleable: 0,
      });
      continue;
    }

    const soldCount = Math.min(totalSaleable, Math.max(0, remainingSold));
    const remainingCount = Math.max(0, totalSaleable - soldCount);
    remainingSold = Math.max(0, remainingSold - soldCount);

    const status: EggSaleAllocationStatus =
      soldCount >= totalSaleable ? 'sold' : soldCount > 0 ? 'partial' : 'unsold';

    result.set(row, {
      status,
      soldCount,
      remainingCount,
      totalSaleable,
    });
  }

  return result;
}

export interface IncubationRowAllocation {
  productionId: number;
  date: string;
  unsoldAvailableOnRow: number;
  takenCount: number;
  remainingUnsoldOnRow: number;
  previousIncubatorEggs: number;
  newIncubatorEggs: number;
  newNetSaleableEggs: number;
  notes: string;
}

/**
 * حساب عدد البيض الداخلي الجديد المطلوب اقتطاعه من مخزون الإنتاج الحالي
 */
export function getPendingInternalEggsCount(entries: IncubatorEggSourceEntry[]): number {
  return entries.reduce((sum, e) => {
    if (e.sourceType !== 'internal' || (e.eggCount || 0) <= 0) return sum;
    const allocated = Array.isArray(e.allocatedRows)
      ? e.allocatedRows.reduce((s, r) => s + (r.count || 0), 0)
      : 0;
    return sum + (e.deductedFromProduction ? Math.max(0, e.eggCount - allocated) : e.eggCount);
  }, 0);
}

/**
 * التحقق من توفر كمية البيض الداخلي المطلوبة للفقاسة ضمن البيض غير المباع حالياً
 */
export function verifyInternalEggStockAvailability(
  entries: IncubatorEggSourceEntry[],
  productions: Array<Pick<DailyProduction, 'netSaleableEggs'>>,
  sales: Array<Pick<Sale, 'type' | 'quantity' | 'unitType'>>,
  previousEntries?: IncubatorEggSourceEntry[]
): {
  pendingNeeded: number;
  availableUnsold: number;
  effectiveAvailableUnsold: number;
  releasedOnEdit: number;
  remainingAfter: number;
  exceedsStock: boolean;
  shortfall: number;
} {
  const pendingNeeded = getPendingInternalEggsCount(entries);
  const { currentEggsStock: availableUnsold } = computeEggInventorySummary(productions, sales);

  const previouslyAllocated = (previousEntries ?? []).reduce((sum, e) => {
    if (!Array.isArray(e.allocatedRows)) return sum;
    return sum + e.allocatedRows.reduce((s, r) => s + (r.count || 0), 0);
  }, 0);
  const retainedFromExisting = entries.reduce((sum, e) => {
    if (e.sourceType !== 'internal' || !Array.isArray(e.allocatedRows)) return sum;
    const allocated = e.allocatedRows.reduce((s, r) => s + (r.count || 0), 0);
    return sum + Math.min(allocated, Math.max(0, e.eggCount || 0));
  }, 0);
  const releasedOnEdit = Math.max(0, previouslyAllocated - retainedFromExisting);
  const effectiveAvailableUnsold = availableUnsold + releasedOnEdit;
  const exceedsStock = pendingNeeded > effectiveAvailableUnsold;

  return {
    pendingNeeded,
    availableUnsold,
    effectiveAvailableUnsold,
    releasedOnEdit,
    remainingAfter: Math.max(0, effectiveAvailableUnsold - pendingNeeded),
    exceedsStock,
    shortfall: Math.max(0, pendingNeeded - effectiveAvailableUnsold),
  };
}

/**
 * تحديد واقتطاع البيض الداخلي المخصص للتفقيس من صفوف الإنتاج اليومي غير المباعة،
 * بحيث يبدأ افتراضياً من أقدم صف غير مباع وصولاً إلى الأحدث (FIFO) مع التحقق من إجمالي غير المباع حالياً.
 */
export function planInternalEggAllocations(
  productions: DailyProduction[],
  sales: Array<Pick<Sale, 'type' | 'quantity' | 'unitType'>>,
  neededEggs: number,
  batchCode: string,
  strategy: 'oldest' | 'newest' = 'oldest',
  manualCountsById?: Record<number, number>
): {
  allocations: IncubationRowAllocation[];
  allocatedTotal: number;
  shortfall: number;
  availableUnsoldTotal: number;
  remainingUnsoldAfter: number;
} {
  const target = Math.max(0, Math.round(Number(neededEggs) || 0));
  const saleStatuses = computeProductionEggSaleStatuses(productions, sales);
  const availableUnsoldTotal = computeEggInventorySummary(productions, sales).currentEggsStock;

  if (target === 0) {
    return {
      allocations: [],
      allocatedTotal: 0,
      shortfall: 0,
      availableUnsoldTotal,
      remainingUnsoldAfter: availableUnsoldTotal,
    };
  }

  const eligible = productions
    .filter((p) => typeof p.id === 'number' && p.id > 0)
    .map((row) => ({
      row,
      available: saleStatuses.get(row)?.remainingCount ?? Math.max(0, row.netSaleableEggs || 0),
    }))
    .filter((x) => x.available > 0);

  const ordered = manualCountsById
    ? eligible
    : [...eligible].sort((a, b) =>
        strategy === 'oldest'
          ? a.row.date.localeCompare(b.row.date) || (a.row.id ?? 0) - (b.row.id ?? 0)
          : b.row.date.localeCompare(a.row.date) || (b.row.id ?? 0) - (a.row.id ?? 0)
      );

  let remainingNeeded = target;
  const allocations: IncubationRowAllocation[] = [];

  for (const { row, available } of ordered) {
    if (!manualCountsById && remainingNeeded <= 0) break;
    const requested = manualCountsById
      ? Math.max(0, Math.round(Number(manualCountsById[row.id!]) || 0))
      : remainingNeeded;
    const take = Math.min(available, requested);
    if (take <= 0) continue;

    const prevInc = row.incubatorEggs || 0;
    const newIncubatorEggs = prevInc + take;
    const newNetSaleableEggs = Math.max(0, (row.netSaleableEggs || 0) - take);
    const tag = `تفقيس ${batchCode} (${take} بيضة)`;
    const existingNotes = (row.notes || '').trim();
    const notes = existingNotes ? `${existingNotes} | ${tag}` : tag;

    allocations.push({
      productionId: row.id!,
      date: row.date,
      unsoldAvailableOnRow: available,
      takenCount: take,
      remainingUnsoldOnRow: Math.max(0, available - take),
      previousIncubatorEggs: prevInc,
      newIncubatorEggs,
      newNetSaleableEggs,
      notes,
    });
    remainingNeeded = Math.max(0, remainingNeeded - take);
  }

  const allocatedTotal = allocations.reduce((s, a) => s + a.takenCount, 0);
  return {
    allocations,
    allocatedTotal,
    shortfall: Math.max(0, target - allocatedTotal),
    availableUnsoldTotal,
    remainingUnsoldAfter: Math.max(0, availableUnsoldTotal - allocatedTotal),
  };
}

/**
 * حساب صافي البيض القابل للبيع ونسبة الإنتاج اليومية بدقة
 */
export function computeProductionMetrics(
  activeHenCount: number,
  totalEggsCollected: number,
  brokenEggs: number,
  incubatorEggs: number,
  personalUse: number
): { netSaleableEggs: number; productionRate: number } {
  const net = totalEggsCollected - brokenEggs - incubatorEggs - personalUse;
  const rate = activeHenCount > 0 ? (totalEggsCollected / activeHenCount) * 100 : 0;
  return {
    netSaleableEggs: Math.max(0, net),
    productionRate: Math.round(rate * 10) / 10,
  };
}

/**
 * دمج إدخال جديد لنفس اليوم مع سجل إنتاج موجود مسبقاً دون ضياع الأرقام السابقة
 */
export function mergeDailyProductionRecords(
  existing: DailyProduction,
  incoming: Pick<
    DailyProduction,
    | 'activeHenCount'
    | 'dailyMortality'
    | 'totalEggsCollected'
    | 'brokenEggs'
    | 'incubatorEggs'
    | 'personalUse'
    | 'minTemp'
    | 'maxTemp'
  >
): Omit<DailyProduction, 'id'> {
  const activeHenCount = existing.activeHenCount > 0 ? existing.activeHenCount : incoming.activeHenCount;
  const dailyMortality = (existing.dailyMortality || 0) + (incoming.dailyMortality || 0);
  const totalEggsCollected = (existing.totalEggsCollected || 0) + (incoming.totalEggsCollected || 0);
  const brokenEggs = (existing.brokenEggs || 0) + (incoming.brokenEggs || 0);
  const incubatorEggs = (existing.incubatorEggs || 0) + (incoming.incubatorEggs || 0);
  const personalUse = (existing.personalUse || 0) + (incoming.personalUse || 0);
  const { netSaleableEggs, productionRate } = computeProductionMetrics(
    activeHenCount,
    totalEggsCollected,
    brokenEggs,
    incubatorEggs,
    personalUse
  );

  const minCandidates = [existing.minTemp, incoming.minTemp].filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v)
  );
  const maxCandidates = [existing.maxTemp, incoming.maxTemp].filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v)
  );
  let minTemp: number | null = minCandidates.length > 0 ? Math.min(...minCandidates) : null;
  let maxTemp: number | null = maxCandidates.length > 0 ? Math.max(...maxCandidates) : null;
  if (minTemp !== null && maxTemp !== null && minTemp > maxTemp) {
    [minTemp, maxTemp] = [maxTemp, minTemp];
  }

  return {
    date: existing.date,
    activeHenCount,
    dailyMortality,
    totalEggsCollected,
    brokenEggs,
    incubatorEggs,
    personalUse,
    netSaleableEggs,
    productionRate,
    minTemp,
    maxTemp,
    notes: existing.notes,
  };
}

/**
 * حساب عدد الدجاج البياض النشط من مجموعات القطيع العام
 */
export function getActiveLayingHensFromFlock(flockGroups: FlockGroup[]): number {
  const layerGroups = flockGroups.filter(g => g.category === 'layers');
  if (layerGroups.length === 0) return 0;
  return layerGroups.reduce((sum, g) => sum + (g.femalesCount > 0 ? g.femalesCount : g.headCount), 0);
}

/**
 * تعديل عدد الإناث البياضة في القطيع حسب فرق النفوق (delta):
 * - قيمة موجبة (> 0): تخصم الفرق كنفوق وتسجل حركة mortality
 * - قيمة سالبة (< 0): تعيد الطيور عند إنقاص النفوق أو حذف سجل قديم وتسجل حركة addition تصحيحية
 */
export async function adjustFlockLayerCount(
  mortalityDelta: number,
  date: string,
  sourceNote?: string
): Promise<void> {
  if (!mortalityDelta || mortalityDelta === 0) return;

  const groups = await db.flockGroups.toArray();
  const layerGroups = groups
    .filter(g => g.category === 'layers' && g.id !== undefined)
    .sort((a, b) => b.femalesCount - a.femalesCount);

  if (layerGroups.length === 0) return;

  if (mortalityDelta > 0) {
    let remainingToDeduct = mortalityDelta;
    for (const g of layerGroups) {
      if (remainingToDeduct <= 0 || !g.id) break;
      const availableFemales = Math.max(0, g.femalesCount);
      const deductFemales = Math.min(availableFemales, remainingToDeduct);
      if (deductFemales <= 0) continue;

      const nextFemales = Math.max(0, g.femalesCount - deductFemales);
      const nextHeadCount = Math.max(0, g.malesCount + nextFemales);

      await db.flockGroups.update(g.id, {
        femalesCount: nextFemales,
        headCount: nextHeadCount,
      });

      await db.flockMovements.add({
        date,
        flockGroupId: g.id,
        flockName: g.name,
        movementType: 'mortality',
        fromLocation: g.housing || g.name,
        malesCount: 0,
        femalesCount: deductFemales,
        totalCount: deductFemales,
        reason: sourceNote || 'نفوق مسجل من الإنتاج اليومي',
      });

      remainingToDeduct -= deductFemales;
    }
    return;
  }

  // استرجاع العدد عند إنقاص النفوق أو حذف سجل الإنتاج إلى مجموعة البياض الرئيسية
  const restoreCount = Math.abs(mortalityDelta);
  const mainGroup = layerGroups[0];
  if (!mainGroup?.id) return;

  const nextFemales = Math.max(0, mainGroup.femalesCount) + restoreCount;
  const nextHeadCount = Math.max(0, mainGroup.malesCount) + nextFemales;

  await db.flockGroups.update(mainGroup.id, {
    femalesCount: nextFemales,
    headCount: nextHeadCount,
  });

  await db.flockMovements.add({
    date,
    flockGroupId: mainGroup.id,
    flockName: mainGroup.name,
    movementType: 'addition',
    toLocation: mainGroup.housing || mainGroup.name,
    malesCount: 0,
    femalesCount: restoreCount,
    totalCount: restoreCount,
    reason: sourceNote || 'تصحيح واسترجاع عدد الدجاج بعد تعديل أو حذف سجل الإنتاج',
  });
}

/**
 * خصم النفوق اليومي المسجل في الإنتاج من مجموعة الدجاج البياض وتوثيقه في تاريخ التحركات
 */
export async function applyDailyMortalityToFlock(
  mortalityCount: number,
  date: string,
  sourceNote: string = 'نفوق مسجل من الإنتاج اليومي'
): Promise<void> {
  if (!mortalityCount || mortalityCount <= 0) return;
  await adjustFlockLayerCount(mortalityCount, date, sourceNote);
}

export const OPTIMAL_TEMP_MIN_C = 12;
export const OPTIMAL_TEMP_MAX_C = 28;

export type TemperatureBand = 'cold' | 'optimal' | 'hot';

export interface TemperatureBandStats {
  band: TemperatureBand;
  label: string;
  daysCount: number;
  avgLayingRate: number;
  avgBrokenRate: number;
  totalMortality: number;
  avgMortalityPerDay: number;
  avgTemp: number | null;
}

export interface TemperatureChartPoint {
  date: string;
  shortDate: string;
  minTemp: number | null;
  maxTemp: number | null;
  avgTemp: number | null;
  productionRate: number;
  brokenRate: number;
  dailyMortality: number;
  band: TemperatureBand | null;
}

export interface TemperatureProductionAnalysis {
  totalDays: number;
  trackedDays: number;
  coldStats: TemperatureBandStats;
  optimalStats: TemperatureBandStats;
  hotStats: TemperatureBandStats;
  overallAvgMinTemp: number | null;
  overallAvgMaxTemp: number | null;
  lowestMinRecord: { date: string; temp: number; productionRate: number } | null;
  highestMaxRecord: { date: string; temp: number; productionRate: number } | null;
  rateDeltaOptimalVsHot: number | null;
  rateDeltaOptimalVsCold: number | null;
  chartPoints: TemperatureChartPoint[];
  insight: string;
}

export function parseOptionalTemperature(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const trimmed = raw.trim().replace(',', '.');
  if (trimmed === '') return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function isValidTemp(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function classifyTemperatureBand(
  minTemp?: number | null,
  maxTemp?: number | null
): TemperatureBand | null {
  const hasMin = isValidTemp(minTemp);
  const hasMax = isValidTemp(maxTemp);
  if (!hasMin && !hasMax) return null;

  if (hasMax && maxTemp > OPTIMAL_TEMP_MAX_C) return 'hot';
  if (hasMin && minTemp < OPTIMAL_TEMP_MIN_C) return 'cold';
  if (!hasMin && hasMax && maxTemp < OPTIMAL_TEMP_MIN_C) return 'cold';
  if (!hasMax && hasMin && minTemp > OPTIMAL_TEMP_MAX_C) return 'hot';
  return 'optimal';
}

function computeBandStats(
  band: TemperatureBand,
  label: string,
  items: { prod: DailyProduction; avgTemp: number | null }[]
): TemperatureBandStats {
  if (items.length === 0) {
    return {
      band,
      label,
      daysCount: 0,
      avgLayingRate: 0,
      avgBrokenRate: 0,
      totalMortality: 0,
      avgMortalityPerDay: 0,
      avgTemp: null,
    };
  }

  const totalRate = items.reduce((sum, item) => sum + (item.prod.productionRate || 0), 0);
  const totalEggs = items.reduce((sum, item) => sum + Math.max(0, item.prod.totalEggsCollected || 0), 0);
  const totalBroken = items.reduce((sum, item) => sum + Math.max(0, item.prod.brokenEggs || 0), 0);
  const totalMortality = items.reduce((sum, item) => sum + Math.max(0, item.prod.dailyMortality || 0), 0);
  const validAvgs = items.map(i => i.avgTemp).filter((t): t is number => t !== null);

  return {
    band,
    label,
    daysCount: items.length,
    avgLayingRate: Math.round((totalRate / items.length) * 10) / 10,
    avgBrokenRate: totalEggs > 0 ? Math.round((totalBroken / totalEggs) * 1000) / 10 : 0,
    totalMortality,
    avgMortalityPerDay: Math.round((totalMortality / items.length) * 10) / 10,
    avgTemp:
      validAvgs.length > 0
        ? Math.round((validAvgs.reduce((s, v) => s + v, 0) / validAvgs.length) * 10) / 10
        : null,
  };
}

/**
 * تحليل تأثير درجات الحرارة اليومية (الدنيا والقصوى) على نسبة وضع البيض والكسور والنفوق
 */
export function computeTemperatureProductionAnalysis(
  productions: DailyProduction[]
): TemperatureProductionAnalysis {
  const sorted = [...productions].sort((a, b) => a.date.localeCompare(b.date));
  const groups: Record<TemperatureBand, { prod: DailyProduction; avgTemp: number | null }[]> = {
    cold: [],
    optimal: [],
    hot: [],
  };

  const minValues: number[] = [];
  const maxValues: number[] = [];
  let lowestMinRecord: { date: string; temp: number; productionRate: number } | null = null;
  let highestMaxRecord: { date: string; temp: number; productionRate: number } | null = null;
  const chartPoints: TemperatureChartPoint[] = [];

  for (const p of sorted) {
    const minT = isValidTemp(p.minTemp) ? p.minTemp : null;
    const maxT = isValidTemp(p.maxTemp) ? p.maxTemp : null;
    const band = classifyTemperatureBand(minT, maxT);
    if (band === null) continue;

    const avgTemp =
      minT !== null && maxT !== null
        ? Math.round(((minT + maxT) / 2) * 10) / 10
        : minT ?? maxT;

    groups[band].push({ prod: p, avgTemp });

    if (minT !== null) {
      minValues.push(minT);
      if (!lowestMinRecord || minT < lowestMinRecord.temp) {
        lowestMinRecord = {
          date: p.date,
          temp: minT,
          productionRate: Math.round((p.productionRate || 0) * 10) / 10,
        };
      }
    }

    if (maxT !== null) {
      maxValues.push(maxT);
      if (!highestMaxRecord || maxT > highestMaxRecord.temp) {
        highestMaxRecord = {
          date: p.date,
          temp: maxT,
          productionRate: Math.round((p.productionRate || 0) * 10) / 10,
        };
      }
    }

    const brokenRate =
      p.totalEggsCollected > 0
        ? Math.round(((p.brokenEggs || 0) / p.totalEggsCollected) * 1000) / 10
        : 0;

    chartPoints.push({
      date: p.date,
      shortDate: p.date.slice(5),
      minTemp: minT,
      maxTemp: maxT,
      avgTemp,
      productionRate: Math.round((p.productionRate || 0) * 10) / 10,
      brokenRate,
      dailyMortality: p.dailyMortality || 0,
      band,
    });
  }

  const coldStats = computeBandStats('cold', `بارد (< ${OPTIMAL_TEMP_MIN_C}°C)`, groups.cold);
  const optimalStats = computeBandStats(
    'optimal',
    `مثالي (${OPTIMAL_TEMP_MIN_C}–${OPTIMAL_TEMP_MAX_C}°C)`,
    groups.optimal
  );
  const hotStats = computeBandStats('hot', `إجهاد حراري (> ${OPTIMAL_TEMP_MAX_C}°C)`, groups.hot);

  const trackedDays = chartPoints.length;
  const overallAvgMinTemp =
    minValues.length > 0
      ? Math.round((minValues.reduce((s, v) => s + v, 0) / minValues.length) * 10) / 10
      : null;
  const overallAvgMaxTemp =
    maxValues.length > 0
      ? Math.round((maxValues.reduce((s, v) => s + v, 0) / maxValues.length) * 10) / 10
      : null;

  const rateDeltaOptimalVsHot =
    optimalStats.daysCount > 0 && hotStats.daysCount > 0
      ? Math.round((optimalStats.avgLayingRate - hotStats.avgLayingRate) * 10) / 10
      : null;
  const rateDeltaOptimalVsCold =
    optimalStats.daysCount > 0 && coldStats.daysCount > 0
      ? Math.round((optimalStats.avgLayingRate - coldStats.avgLayingRate) * 10) / 10
      : null;

  let insight = '';
  if (trackedDays === 0) {
    insight =
      'لم يتم تسجيل درجات الحرارة اليومية بعد. أدخل الحرارة الدنيا والقصوى عند تسجيل الإنتاج لبدء تحليل تأثير المناخ على نسبة الوضع والكسور.';
  } else if (trackedDays < 3) {
    insight = `تم رصد الحرارة لـ ${trackedDays} ${
      trackedDays === 1 ? 'يوم' : 'أيام'
    }. أضف 3 أيام على الأقل للحصول على مقارنة موثوقة بين الأيام المعتدلة وأيام البرد أو الإجهاد الحراري.`;
  } else {
    const notes: string[] = [];
    if (rateDeltaOptimalVsHot !== null) {
      if (rateDeltaOptimalVsHot > 1) {
        notes.push(
          `تراجع معدل الوضع بـ ${rateDeltaOptimalVsHot}% خلال أيام الإجهاد الحراري (> ${OPTIMAL_TEMP_MAX_C}°C) مقارنة بالنطاق المثالي؛ يُنصح بتعزيز التهوية وتبريد مياه الشرب.`
        );
      } else if (rateDeltaOptimalVsHot < -1) {
        notes.push(
          `ارتفع معدل الوضع بنسبة ${Math.abs(rateDeltaOptimalVsHot)}% في الأيام الحارة، مع ضرورة مراقبة الكسور (${hotStats.avgBrokenRate}%) والنفوق.`
        );
      }
    }
    if (rateDeltaOptimalVsCold !== null && rateDeltaOptimalVsCold > 1) {
      notes.push(
        `انخفض معدل الوضع بـ ${rateDeltaOptimalVsCold}% في الأيام الباردة (< ${OPTIMAL_TEMP_MIN_C}°C) مقارنة بالنطاق المثالي؛ يُنصح بتدفئة العنبر وتقليل تيارات الهواء ليلاً.`
      );
    }
    if (
      optimalStats.daysCount > 0 &&
      hotStats.daysCount > 0 &&
      hotStats.avgBrokenRate > optimalStats.avgBrokenRate + 0.5
    ) {
      notes.push(
        `ارتفعت نسبة البيض المكسور في الحرارة المرتفعة إلى ${hotStats.avgBrokenRate}% مقابل ${optimalStats.avgBrokenRate}% في الجو المعتدل.`
      );
    }
    if (notes.length === 0) {
      if (optimalStats.daysCount === trackedDays) {
        insight = `جميع الأيام المرصودة (${trackedDays} يوم) تقع ضمن النطاق الحراري المثالي (${OPTIMAL_TEMP_MIN_C}–${OPTIMAL_TEMP_MAX_C}°C) بمتوسط إنتاج ${optimalStats.avgLayingRate}%.`;
      } else {
        insight = `أداء القطيع مستقر حرارياً عبر ${trackedDays} يوماً مرصوداً؛ واصل تسجيل الحرارة يومياً لرصد أي انحراف مبكراً.`;
      }
    } else {
      insight = notes.join(' ');
    }
  }

  return {
    totalDays: productions.length,
    trackedDays,
    coldStats,
    optimalStats,
    hotStats,
    overallAvgMinTemp,
    overallAvgMaxTemp,
    lowestMinRecord,
    highestMaxRecord,
    rateDeltaOptimalVsHot,
    rateDeltaOptimalVsCold,
    chartPoints,
    insight,
  };
}
