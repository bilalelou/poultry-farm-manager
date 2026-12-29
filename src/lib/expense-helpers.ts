import type { DailyProduction, Expense, FeedMovement, FeedStockType, Sale } from './types';

export interface ExpenseSummary {
  totalAll: number;
  totalOperational: number;
  totalCapital: number;
  count: number;
}

export type FeedTargetGroup = 'layers' | 'chicks' | 'unassigned';

export const FEED_TARGET_LABELS: Record<FeedTargetGroup, string> = {
  layers: 'دجاج / بياض',
  chicks: 'كتاكيت / ديمارج',
  unassigned: 'عام / غير مصنّف',
};

export interface FeedTargetBreakdownItem {
  target: FeedTargetGroup;
  totalCost: number;
  totalKg: number;
  count: number;
  items: Expense[];
}

export interface FeedExpensesBreakdown {
  layers: FeedTargetBreakdownItem;
  chicks: FeedTargetBreakdownItem;
  unassigned: FeedTargetBreakdownItem;
  totalFeedCost: number;
  totalFeedKg: number;
  totalFeedCount: number;
}

export interface EggProfitSummary {
  eggSalesRevenue: number;
  eggSalesCount: number;
  currentStockEstimatedValue: number;
  layerFeedCost: number;
  layerFeedKg: number;
  layerFeedExpenses: Expense[];
  otherEggDirectExpenses: Expense[];
  otherEggDirectCost: number;
  totalDirectEggExpenses: number;
  unassignedFeedCost: number;
  unassignedFeedExpenses: Expense[];
  generalFlockSharedCost: number;
  generalFlockSharedExpenses: Expense[];
  eggNetProfit: number;
  eggNetProfitIncludingUnassignedFeed: number;
  eggNetProfitIncludingShared: number;
  eggProfitWithStock: number;
  costPerEggSold: number | null;
  revenuePerEggSold: number | null;
  profitPerEggSold: number | null;
  marginPercent: number | null;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

const CHICK_FEED_REGEX =
  /كتاكيت|كتكوت|ديمارج|ديماراج|بادي|نامي|حضانة|starter|grower|demarrage|démarrage|poussin/i;
const LAYER_FEED_REGEX =
  /بياض|البيض|دجاج|عتوكة|ما قبل البيض|layer|prelayer|poule|pondeuse/i;
const INCUBATOR_OR_PURCHASE_REGEX =
  /فقاس|تفقيس|مخصب|للفقاسة|شراء\s+\d+\s*(?:عتوك|دجاج|ديك|قطيع)|شراء\s+قطيع|تعاونية|بنك|محكمة|تنبر/i;
const GENERAL_SHARED_REGEX = /القطيع العام/;

/**
 * تصنيف نوع العلف (دجاج/بياض أم كتاكيت/ديمارج أم غير مصنّف) بالاعتماد أولاً
 * على حركة المخزون المرتبطة (FeedMovement) ثم على نص الوصف والملاحظات.
 */
export function classifyFeedExpense(
  expense: Pick<Expense, 'id' | 'category' | 'description' | 'notes'>,
  feedMovements: Pick<FeedMovement, 'expenseId' | 'movementType' | 'feedType'>[] = []
): FeedTargetGroup | null {
  if (expense.category !== 'feed') return null;

  if (expense.id !== undefined) {
    const linked = feedMovements.find(
      m => m.expenseId === expense.id && m.movementType === 'purchase'
    );
    if (linked) {
      if (linked.feedType === 'layer' || linked.feedType === 'preLayer') return 'layers';
      if (linked.feedType === 'starter' || linked.feedType === 'grower') return 'chicks';
    }
  }

  const text = `${expense.description || ''} ${expense.notes || ''}`;
  if (CHICK_FEED_REGEX.test(text)) return 'chicks';
  if (LAYER_FEED_REGEX.test(text)) return 'layers';
  return 'unassigned';
}

/**
 * تحديد نوع العلف الافتراضي في نموذج تعديل المصروف بناءً على الحركة المرتبطة أو النص.
 */
export function inferFeedStockType(
  expense: Pick<Expense, 'id' | 'category' | 'description' | 'notes'>,
  feedMovements: Pick<FeedMovement, 'expenseId' | 'movementType' | 'feedType'>[] = []
): FeedStockType {
  if (expense.id !== undefined) {
    const linked = feedMovements.find(
      m => m.expenseId === expense.id && m.movementType === 'purchase'
    );
    if (linked?.feedType) return linked.feedType;
  }
  const text = `${expense.description || ''} ${expense.notes || ''}`;
  if (/نامي|grower/i.test(text)) return 'grower';
  if (/ما قبل البيض|prelayer/i.test(text)) return 'preLayer';
  if (CHICK_FEED_REGEX.test(text)) return 'starter';
  return 'layer';
}

/**
 * استخراج وزن العلف (كغ) لمصروف علف من حركة المخزون المرتبطة أو من النص/الكمية.
 */
export function extractFeedKgForExpense(
  expense: Pick<Expense, 'id' | 'category' | 'quantity' | 'description' | 'notes'>,
  feedMovements: Pick<FeedMovement, 'expenseId' | 'movementType' | 'quantityKg'>[] = []
): number {
  if (expense.category !== 'feed') return 0;

  if (expense.id !== undefined) {
    const linked = feedMovements.filter(
      m => m.expenseId === expense.id && m.movementType === 'purchase'
    );
    if (linked.length > 0) {
      return round2(linked.reduce((sum, m) => sum + Math.max(0, Number(m.quantityKg) || 0), 0));
    }
  }

  const text = `${expense.description || ''} ${expense.notes || ''}`;
  const match = text.match(/(\d+(?:[.,]\d+)?)\s*(?:كغ|كيلو|kg)/i);
  if (match) {
    const parsed = Number(match[1].replace(',', '.'));
    if (Number.isFinite(parsed) && parsed > 0) return round2(parsed);
  }

  const qty = Number(expense.quantity);
  if (Number.isFinite(qty) && qty > 1) return round2(qty);

  return 0;
}

/**
 * عزل مصاريف الأعلاف بين الدجاج/البياض، الكتاكيت/الديمارج، والعلف العام غير المصنّف.
 */
export function summarizeFeedExpensesByTarget(
  expenses: Expense[],
  feedMovements: FeedMovement[] = []
): FeedExpensesBreakdown {
  const buckets: Record<FeedTargetGroup, FeedTargetBreakdownItem> = {
    layers: { target: 'layers', totalCost: 0, totalKg: 0, count: 0, items: [] },
    chicks: { target: 'chicks', totalCost: 0, totalKg: 0, count: 0, items: [] },
    unassigned: { target: 'unassigned', totalCost: 0, totalKg: 0, count: 0, items: [] },
  };

  for (const e of expenses) {
    const target = classifyFeedExpense(e, feedMovements);
    if (!target) continue;
    const amount = Number(e.total);
    if (!Number.isFinite(amount)) continue;
    const kg = extractFeedKgForExpense(e, feedMovements);
    buckets[target].totalCost += amount;
    buckets[target].totalKg += kg;
    buckets[target].count += 1;
    buckets[target].items.push(e);
  }

  for (const key of ['layers', 'chicks', 'unassigned'] as FeedTargetGroup[]) {
    buckets[key].totalCost = round2(buckets[key].totalCost);
    buckets[key].totalKg = round2(buckets[key].totalKg);
  }

  return {
    layers: buckets.layers,
    chicks: buckets.chicks,
    unassigned: buckets.unassigned,
    totalFeedCost: round2(buckets.layers.totalCost + buckets.chicks.totalCost + buckets.unassigned.totalCost),
    totalFeedKg: round2(buckets.layers.totalKg + buckets.chicks.totalKg + buckets.unassigned.totalKg),
    totalFeedCount: buckets.layers.count + buckets.chicks.count + buckets.unassigned.count,
  };
}

/**
 * حساب ربحية إنتاج البيض بعد خصم مصاريف علف الدجاج/البياض والمصاريف المباشرة للبيض فقط،
 * مع عرض العلف العام غير المصنّف والمصاريف المشتركة (نقل/تنظيف) بشفافية منفصلة.
 */
export function computeEggProductionProfitSummary(
  sales: Sale[],
  expenses: Expense[],
  feedMovements: FeedMovement[],
  currentEggsStock: number,
  unitEggPrice: number
): EggProfitSummary {
  const eggSales = sales.filter(s => s.type === 'eggs');
  const eggSalesRevenue = round2(
    eggSales.reduce((sum, s) => sum + (Number.isFinite(Number(s.total)) ? Number(s.total) : 0), 0)
  );
  const eggSalesCount = eggSales.reduce((sum, s) => {
    const qty = Number(s.quantity) || 0;
    return sum + (s.unitType === 'tray' ? qty * 30 : qty);
  }, 0);
  const currentStockEstimatedValue = round2(
    Math.max(0, Number(currentEggsStock) || 0) * Math.max(0, Number(unitEggPrice) || 0)
  );

  const feedBreakdown = summarizeFeedExpensesByTarget(expenses, feedMovements);
  const otherEggDirectExpenses: Expense[] = [];
  const generalFlockSharedExpenses: Expense[] = [];

  for (const e of expenses) {
    if (e.category === 'feed') continue;
    if (e.type === 'capital' || e.scope === 'foundation') continue;
    const text = `${e.description || ''} ${e.notes || ''}`;

    if (CHICK_FEED_REGEX.test(text)) continue;
    if (INCUBATOR_OR_PURCHASE_REGEX.test(text)) continue;

    if (e.category === 'transport' || e.category === 'cleaning') {
      if (GENERAL_SHARED_REGEX.test(text)) {
        generalFlockSharedExpenses.push(e);
        continue;
      }
    }

    if (LAYER_FEED_REGEX.test(text) || /صوان|أطباق|كراتين|كرتون|تغليف|تعبئة/.test(text)) {
      otherEggDirectExpenses.push(e);
    }
  }

  const otherEggDirectCost = round2(
    otherEggDirectExpenses.reduce((sum, e) => sum + (Number(e.total) || 0), 0)
  );
  const generalFlockSharedCost = round2(
    generalFlockSharedExpenses.reduce((sum, e) => sum + (Number(e.total) || 0), 0)
  );
  const totalDirectEggExpenses = round2(feedBreakdown.layers.totalCost + otherEggDirectCost);
  const eggNetProfit = round2(eggSalesRevenue - totalDirectEggExpenses);
  const eggNetProfitIncludingUnassignedFeed = round2(
    eggNetProfit - feedBreakdown.unassigned.totalCost
  );
  const eggNetProfitIncludingShared = round2(
    eggNetProfitIncludingUnassignedFeed - generalFlockSharedCost
  );
  const eggProfitWithStock = round2(
    eggSalesRevenue + currentStockEstimatedValue - totalDirectEggExpenses
  );

  return {
    eggSalesRevenue,
    eggSalesCount,
    currentStockEstimatedValue,
    layerFeedCost: feedBreakdown.layers.totalCost,
    layerFeedKg: feedBreakdown.layers.totalKg,
    layerFeedExpenses: feedBreakdown.layers.items,
    otherEggDirectExpenses,
    otherEggDirectCost,
    totalDirectEggExpenses,
    unassignedFeedCost: feedBreakdown.unassigned.totalCost,
    unassignedFeedExpenses: feedBreakdown.unassigned.items,
    generalFlockSharedCost,
    generalFlockSharedExpenses,
    eggNetProfit,
    eggNetProfitIncludingUnassignedFeed,
    eggNetProfitIncludingShared,
    eggProfitWithStock,
    costPerEggSold: eggSalesCount > 0 ? round2(totalDirectEggExpenses / eggSalesCount) : null,
    revenuePerEggSold: eggSalesCount > 0 ? round2(eggSalesRevenue / eggSalesCount) : null,
    profitPerEggSold: eggSalesCount > 0 ? round2(eggNetProfit / eggSalesCount) : null,
    marginPercent:
      eggSalesRevenue > 0 ? round2((eggNetProfit / eggSalesRevenue) * 100) : null,
  };
}

export interface EggProfitGoalForecast {
  targetProfit: number;
  currentNetProfit: number;
  remainingProfit: number;
  progressPercent: number;
  avgEggsPerDay: number;
  avgNetEggsPerDay: number;
  avgSellingPrice: number;
  recentSampleDays: number;
  dailyRevenueEstimate: number;
  recordedDailyFeedCost: number;
  standardDailyFeedCost: number;
  dailyNetProfitRecorded: number;
  dailyNetProfitStandard: number;
  daysToGoalRecorded: number | null;
  daysToGoalStandard: number | null;
  estimatedDateRecorded: string | null;
  estimatedDateStandard: string | null;
  targetEggsAt60Pct: number;
  dailyNetProfitAt60Pct: number;
  daysToGoalAt60Pct: number | null;
  estimatedDateAt60Pct: string | null;
}

function addIsoDaysUtc(isoDate: string, days: number): string {
  const base = isoDate.slice(0, 10);
  const dt = new Date(`${base}T00:00:00Z`);
  if (isNaN(dt.getTime())) return base;
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/**
 * حساب توقع الوصول إلى هدف ربح صافي من البيض (افتراضياً 500 د.م) بناءً على
 * معدل الإنتاج الفعلي لآخر 7 أيام مكتملة ومتوسط سعر البيع ومصاريف العلف.
 */
export function computeEggProfitGoalForecast(params: {
  targetProfit: number;
  currentNetProfit: number;
  productions: Pick<DailyProduction, 'date' | 'totalEggsCollected' | 'netSaleableEggs' | 'activeHenCount'>[];
  eggSales: Pick<Sale, 'date' | 'type' | 'quantity' | 'unitType' | 'total'>[];
  layerFeedExpenses: Pick<Expense, 'date' | 'total'>[];
  activeHenCount: number;
  fallbackEggPrice: number;
  layerFeedPricePerKg?: number;
  dailyLayerFeedGramsPerHen?: number;
  todayIso?: string;
}): EggProfitGoalForecast {
  const targetProfit = Math.max(0, round2(Number(params.targetProfit) || 0));
  const currentNetProfit = round2(Number(params.currentNetProfit) || 0);
  const remainingProfit = Math.max(0, round2(targetProfit - currentNetProfit));
  const progressPercent =
    targetProfit > 0
      ? Math.max(0, Math.min(100, round2((currentNetProfit / targetProfit) * 100)))
      : 0;

  const todayIso = (params.todayIso || new Date().toISOString().slice(0, 10)).slice(0, 10);

  // استبعاد سجل اليوم الجزئي إذا توفرت 3 أيام سابقة على الأقل لتفادي تشويه المتوسط
  const sortedProds = [...params.productions].sort((a, b) => a.date.localeCompare(b.date));
  const completedProds = sortedProds.filter(p => p.date.slice(0, 10) < todayIso);
  const baseSample = completedProds.length >= 3 ? completedProds : sortedProds;
  const recent7 = baseSample.slice(-7);
  const recentSampleDays = recent7.length;

  const avgEggsPerDay =
    recentSampleDays > 0
      ? round2(recent7.reduce((s, p) => s + (Number(p.totalEggsCollected) || 0), 0) / recentSampleDays)
      : 0;
  const avgNetEggsPerDay =
    recentSampleDays > 0
      ? round2(recent7.reduce((s, p) => s + (Number(p.netSaleableEggs) || 0), 0) / recentSampleDays)
      : 0;

  // متوسط سعر البيع الفعلي من آخر 4 مبيعات بيض (أو كل مبيعات البيض)
  const sortedEggSales = params.eggSales
    .filter(s => s.type === 'eggs')
    .sort((a, b) => a.date.localeCompare(b.date));
  const priceSample = sortedEggSales.slice(-4);
  const sampleQty = priceSample.reduce(
    (sum, s) => sum + (s.unitType === 'tray' ? (Number(s.quantity) || 0) * 30 : Number(s.quantity) || 0),
    0
  );
  const sampleRev = priceSample.reduce((sum, s) => sum + (Number(s.total) || 0), 0);
  const avgSellingPrice =
    sampleQty > 0
      ? round2(sampleRev / sampleQty)
      : Math.max(0, round2(Number(params.fallbackEggPrice) || 2));

  const dailyRevenueEstimate = round2(avgNetEggsPerDay * avgSellingPrice);

  // متوسط مصروف علف البياض المسجل يومياً
  let recordedDailyFeedCost = 0;
  if (params.layerFeedExpenses.length > 0) {
    const feedDates = params.layerFeedExpenses.map(e => e.date.slice(0, 10)).sort();
    const firstMs = new Date(`${feedDates[0]}T00:00:00Z`).getTime();
    const endMs = new Date(`${todayIso}T00:00:00Z`).getTime();
    const spanDays =
      !isNaN(firstMs) && !isNaN(endMs) && endMs >= firstMs
        ? Math.max(1, Math.floor((endMs - firstMs) / 86400000) + 1)
        : 1;
    const totalFeed = params.layerFeedExpenses.reduce((s, e) => s + (Number(e.total) || 0), 0);
    recordedDailyFeedCost = round2(totalFeed / spanDays);
  }

  // تكلفة العلف القياسية الكاملة حسب عدد الدجاج البياض
  const hens =
    params.activeHenCount > 0
      ? params.activeHenCount
      : recent7[recent7.length - 1]?.activeHenCount || 0;
  const feedPrice = Number(params.layerFeedPricePerKg) > 0 ? Number(params.layerFeedPricePerKg) : 5;
  const gramsPerHen =
    Number(params.dailyLayerFeedGramsPerHen) > 0 ? Number(params.dailyLayerFeedGramsPerHen) : 100;
  const standardDailyFeedCost = round2(((hens * gramsPerHen) / 1000) * feedPrice);

  const dailyNetProfitRecorded = round2(dailyRevenueEstimate - recordedDailyFeedCost);
  const dailyNetProfitStandard = round2(dailyRevenueEstimate - standardDailyFeedCost);

  const calcDays = (dailyNet: number): number | null => {
    if (remainingProfit <= 0) return 0;
    if (dailyNet <= 0) return null;
    return Math.ceil(remainingProfit / dailyNet);
  };

  const daysToGoalRecorded = calcDays(dailyNetProfitRecorded);
  const daysToGoalStandard = calcDays(dailyNetProfitStandard);

  // سيناريو تحسّن الإنتاج إلى 60%
  const targetEggsAt60Pct = Math.max(0, Math.round(hens * 0.6));
  const dailyRevAt60 = round2(targetEggsAt60Pct * avgSellingPrice);
  const dailyNetProfitAt60Pct = round2(dailyRevAt60 - standardDailyFeedCost);
  const daysToGoalAt60Pct = calcDays(dailyNetProfitAt60Pct);

  return {
    targetProfit,
    currentNetProfit,
    remainingProfit,
    progressPercent,
    avgEggsPerDay,
    avgNetEggsPerDay,
    avgSellingPrice,
    recentSampleDays,
    dailyRevenueEstimate,
    recordedDailyFeedCost,
    standardDailyFeedCost,
    dailyNetProfitRecorded,
    dailyNetProfitStandard,
    daysToGoalRecorded,
    daysToGoalStandard,
    estimatedDateRecorded:
      daysToGoalRecorded !== null ? addIsoDaysUtc(todayIso, daysToGoalRecorded) : null,
    estimatedDateStandard:
      daysToGoalStandard !== null ? addIsoDaysUtc(todayIso, daysToGoalStandard) : null,
    targetEggsAt60Pct,
    dailyNetProfitAt60Pct,
    daysToGoalAt60Pct,
    estimatedDateAt60Pct:
      daysToGoalAt60Pct !== null ? addIsoDaysUtc(todayIso, daysToGoalAt60Pct) : null,
  };
}

/**
 * تلخيص إجمالي المصاريف بحيث يساوي المجموع العام دائماً sum(e.total) دون إسقاط أي مصروف
 * ذي تصنيف غير قياسي، مع فرز المصاريف الرأسمالية/التأسيسية بدقة.
 */
export function summarizeExpenses(expenses: Pick<Expense, 'total' | 'type' | 'scope'>[]): ExpenseSummary {
  let totalAllRaw = 0;
  let totalCapRaw = 0;

  for (const e of expenses) {
    const amount = Number(e.total);
    if (!Number.isFinite(amount)) continue;
    totalAllRaw += amount;
    if (e.type === 'capital' || e.scope === 'foundation') {
      totalCapRaw += amount;
    }
  }

  const totalAll = round2(totalAllRaw);
  const totalCapital = round2(totalCapRaw);
  const totalOperational = round2(totalAll - totalCapital);

  return {
    totalAll,
    totalOperational,
    totalCapital,
    count: expenses.length,
  };
}
