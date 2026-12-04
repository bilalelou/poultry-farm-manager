// ============================================================
// حساب مخزون العلف والاستهلاك اليومي المتوقع للقطيع
// ============================================================

import type { FeedMovement, FeedStockType, FlockGroup, Settings } from './types';
import { getDynamicAgeWeeks, todayISO } from './utils';

export interface FeedInventorySummary {
  currentStockKg: number;
  totalPurchasedKg: number;
  totalConsumedKg: number;
  stockByType: Record<FeedStockType, number>;
  dailyFlockConsumptionKg: number;
  dailyByTypeKg: Record<FeedStockType, number>;
  daysRemaining: number | null;
  estimatedStockValue: number;
  estimatedRemainingKg: number;
  estimatedRemainingByType: Record<FeedStockType, number>;
  estimatedRemainingDaysByType: Record<FeedStockType, number | null>;
  estimatedDaysRemainingFromLive: number | null;
  unloggedDaysByType: Record<FeedStockType, number>;
}

function parseIsoDayMs(dateStr?: string): number | null {
  if (!dateStr) return null;
  const parts = dateStr.split('T')[0].split('-').map(Number);
  if (parts.length !== 3 || parts.some(n => !Number.isFinite(n))) return null;
  return Date.UTC(parts[0], parts[1] - 1, parts[2]);
}

function elapsedCalendarDays(fromIso: string, toIso: string): number {
  const fromMs = parseIsoDayMs(fromIso);
  const toMs = parseIsoDayMs(toIso);
  if (fromMs === null || toMs === null || toMs <= fromMs) return 0;
  return Math.floor((toMs - fromMs) / 86400000);
}

/**
 * حساب الرصيد المتبقي بعد كل حركة زمنياً لكل نوع علف للعرض في جدول الحركات
 */
export function computeRunningFeedBalanceMap(movements: FeedMovement[]): Map<FeedMovement, number> {
  const sorted = [...movements].sort(
    (a, b) => a.date.localeCompare(b.date) || (a.id ?? 0) - (b.id ?? 0)
  );
  const running: Record<FeedStockType, number> = {
    starter: 0,
    grower: 0,
    preLayer: 0,
    layer: 0,
  };
  const result = new Map<FeedMovement, number>();
  for (const m of sorted) {
    const fType: FeedStockType = m.feedType || 'layer';
    if (m.movementType === 'purchase') running[fType] += m.quantityKg;
    else if (m.movementType === 'consumption') running[fType] -= m.quantityKg;
    else running[fType] += m.quantityKg;
    result.set(m, Math.max(0, Math.round(running[fType] * 100) / 100));
  }
  return result;
}

/**
 * تحديد نوع العلف المناسب لمجموعة قطيع حسب التصنيف والعمر
 */
export function getFlockFeedType(group: FlockGroup): FeedStockType {
  if (group.category === 'layers' || group.category === 'roosters') return 'layer';
  if (group.category === 'chicks') return 'starter';
  if (group.category === 'broilers') return 'grower';
  // pullets
  const liveAgeWeeks = getDynamicAgeWeeks(group.ageWeeks, group.ageReferenceDate || group.createdAt);
  if (liveAgeWeeks <= 6) return 'starter';
  if (liveAgeWeeks <= 18) return 'grower';
  return 'preLayer';
}

/**
 * حساب الرصيد الخام (غير المقصوص عند الصفر) لكل نوع علف من سجل الحركات
 */
export function computeRawFeedStockByType(movements: FeedMovement[]): Record<FeedStockType, number> {
  const stockByType: Record<FeedStockType, number> = {
    starter: 0,
    grower: 0,
    preLayer: 0,
    layer: 0,
  };

  for (const m of movements) {
    const type: FeedStockType = m.feedType || 'layer';
    if (m.movementType === 'purchase') {
      stockByType[type] += m.quantityKg;
    } else if (m.movementType === 'consumption') {
      stockByType[type] -= m.quantityKg;
    } else {
      // adjustment: quantityKg can be positive or negative
      stockByType[type] += m.quantityKg;
    }
  }

  return stockByType;
}

/**
 * حساب قيمة التعديل (delta) المطلوبة للوصول من الرصيد الحالي إلى الرصيد الفعلي الجديد (targetStockKg >= 0)
 */
export function calculateStockAdjustmentDelta(
  movements: FeedMovement[],
  feedType: FeedStockType,
  targetStockKg: number
): number {
  const safeTarget = Math.max(0, Number.isFinite(targetStockKg) ? targetStockKg : 0);
  const rawStock = computeRawFeedStockByType(movements)[feedType] || 0;
  return Math.round((safeTarget - rawStock) * 100) / 100;
}

/**
 * حساب ملخص مخزون العلف الحالي والاستهلاك اليومي
 */
export function computeFeedInventory(
  movements: FeedMovement[],
  flockGroups: FlockGroup[],
  settings: Settings,
  referenceDate: string = todayISO()
): FeedInventorySummary {
  const stockByType = computeRawFeedStockByType(movements);

  let totalPurchasedKg = 0;
  let totalConsumedKg = 0;
  const lastMovementDateByType: Record<FeedStockType, string | null> = {
    starter: null,
    grower: null,
    preLayer: null,
    layer: null,
  };

  for (const m of movements) {
    const fType: FeedStockType = m.feedType || 'layer';
    const dayStr = m.date?.split('T')[0] || '';
    if (dayStr && (!lastMovementDateByType[fType] || dayStr > lastMovementDateByType[fType]!)) {
      lastMovementDateByType[fType] = dayStr;
    }
    if (m.movementType === 'purchase') {
      totalPurchasedKg += m.quantityKg;
    } else if (m.movementType === 'consumption') {
      totalConsumedKg += m.quantityKg;
    }
  }

  for (const k of Object.keys(stockByType) as FeedStockType[]) {
    stockByType[k] = Math.max(0, Math.round(stockByType[k] * 100) / 100);
  }

  const currentStockKg = Math.max(
    0,
    Math.round((stockByType.starter + stockByType.grower + stockByType.preLayer + stockByType.layer) * 100) / 100
  );

  // الاستهلاك اليومي المقدر من القطيع العام
  const dailyByTypeKg: Record<FeedStockType, number> = {
    starter: 0,
    grower: 0,
    preLayer: 0,
    layer: 0,
  };

  for (const g of flockGroups) {
    const fType = getFlockFeedType(g);
    const gramsPerBird = settings.dailyFeedConsumption?.[fType] ?? 110;
    dailyByTypeKg[fType] += (g.headCount * gramsPerBird) / 1000;
  }

  for (const k of Object.keys(dailyByTypeKg) as FeedStockType[]) {
    dailyByTypeKg[k] = Math.round(dailyByTypeKg[k] * 100) / 100;
  }

  const dailyFlockConsumptionKg = Math.round(
    (dailyByTypeKg.starter + dailyByTypeKg.grower + dailyByTypeKg.preLayer + dailyByTypeKg.layer) * 100
  ) / 100;

  const daysRemaining =
    dailyFlockConsumptionKg > 0 ? Math.floor(currentStockKg / dailyFlockConsumptionKg) : null;

  const unloggedDaysByType: Record<FeedStockType, number> = {
    starter: 0,
    grower: 0,
    preLayer: 0,
    layer: 0,
  };
  const estimatedRemainingByType: Record<FeedStockType, number> = {
    starter: 0,
    grower: 0,
    preLayer: 0,
    layer: 0,
  };
  const estimatedRemainingDaysByType: Record<FeedStockType, number | null> = {
    starter: null,
    grower: null,
    preLayer: null,
    layer: null,
  };

  for (const k of ['starter', 'grower', 'preLayer', 'layer'] as FeedStockType[]) {
    const lastDate = lastMovementDateByType[k];
    const elapsed = lastDate && stockByType[k] > 0 ? elapsedCalendarDays(lastDate, referenceDate) : 0;
    unloggedDaysByType[k] = elapsed;
    estimatedRemainingByType[k] = Math.max(
      0,
      Math.round((stockByType[k] - elapsed * dailyByTypeKg[k]) * 100) / 100
    );
    estimatedRemainingDaysByType[k] =
      dailyByTypeKg[k] > 0 ? Math.floor(estimatedRemainingByType[k] / dailyByTypeKg[k]) : null;
  }

  const estimatedRemainingKg = Math.max(
    0,
    Math.round(
      (estimatedRemainingByType.starter +
        estimatedRemainingByType.grower +
        estimatedRemainingByType.preLayer +
        estimatedRemainingByType.layer) *
        100
    ) / 100
  );

  const estimatedDaysRemainingFromLive =
    dailyFlockConsumptionKg > 0 ? Math.floor(estimatedRemainingKg / dailyFlockConsumptionKg) : null;

  const estimatedStockValue = Math.round(
    (stockByType.starter * (settings.feedPrices?.starter ?? 5.5) +
      stockByType.grower * (settings.feedPrices?.grower ?? 5) +
      stockByType.preLayer * (settings.feedPrices?.preLayer ?? 5) +
      stockByType.layer * (settings.feedPrices?.layer ?? 5)) *
      100
  ) / 100;

  return {
    currentStockKg,
    totalPurchasedKg: Math.round(totalPurchasedKg * 100) / 100,
    totalConsumedKg: Math.round(totalConsumedKg * 100) / 100,
    stockByType,
    dailyFlockConsumptionKg,
    dailyByTypeKg,
    daysRemaining,
    estimatedStockValue,
    estimatedRemainingKg,
    estimatedRemainingByType,
    estimatedRemainingDaysByType,
    estimatedDaysRemainingFromLive,
    unloggedDaysByType,
  };
}
