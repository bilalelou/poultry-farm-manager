import type { Expense } from './types';

export interface ExpenseSummary {
  totalAll: number;
  totalOperational: number;
  totalCapital: number;
  count: number;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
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
