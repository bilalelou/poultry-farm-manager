// ============================================================
// مزامنة القطيع العام مع سجلات الإنتاج اليومي والنفوق
// ============================================================

import { db } from './db';
import type { DailyProduction, FlockGroup, Sale, UnitType } from './types';

export interface EggInventorySummary {
  totalNetSaleableEggs: number;
  totalSoldEggsUnits: number;
  currentEggsStock: number;
  availableTrays: number;
  availableLooseEggs: number;
  estimatedValue: number;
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
    'activeHenCount' | 'dailyMortality' | 'totalEggsCollected' | 'brokenEggs' | 'incubatorEggs' | 'personalUse'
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
