import { describe, expect, it } from 'vitest';
import {
  classifyFeedExpense,
  computeEggProductionProfitSummary,
  summarizeExpenses,
  summarizeFeedExpensesByTarget,
} from '../expense-helpers';
import type { Expense, FeedMovement, Sale } from '../types';

describe('summarizeExpenses', () => {
  it('sums operational and capital expenses accurately without dropping entries', () => {
    const result = summarizeExpenses([
      { scope: 'foundation', type: 'capital', total: 4100 },
      { scope: 'foundation', type: 'capital', total: 110 },
      { scope: 'foundation', type: 'capital', total: 50 },
      { scope: 'batch', type: 'operational', total: 1440 },
      { scope: 'batch', type: 'operational', total: 220.5 },
      { scope: 'general', type: 'operational', total: 250 },
      { scope: 'general', type: 'operational', total: 50 },
      { scope: 'general', type: 'operational', total: 50 },
      { scope: 'general', type: 'operational', total: 320 },
      { scope: 'general', type: 'operational', total: 55 },
      { scope: 'batch', type: 'operational', total: 80 },
      { scope: 'batch', type: 'operational', total: 2000 },
      { scope: 'batch', type: 'operational', total: 255.5 },
      { scope: 'batch', type: 'operational', total: 725 },
      { scope: 'general', type: 'operational', total: 105 },
      { scope: 'general', type: 'operational', total: 40 },
      { scope: 'general', type: 'operational', total: 250 },
      { scope: 'general', type: 'operational', total: 50 },
    ]);

    expect(result.count).toBe(18);
    expect(result.totalCapital).toBe(4260);
    expect(result.totalOperational).toBe(5891);
    expect(result.totalAll).toBe(10151);
  });

  it('includes expenses even if an imported entry has an unexpected type label', () => {
    const result = summarizeExpenses([
      { scope: 'general', type: 'operational', total: 100 },
      { scope: 'general', type: 'incubation' as never, total: 255.5 },
    ]);

    expect(result.totalAll).toBe(355.5);
    expect(result.totalCapital).toBe(0);
    expect(result.totalOperational).toBe(355.5);
  });
});

describe('feed separation and egg profit summary', () => {
  const sampleExpenses: Expense[] = [
    { id: 32, date: '2026-11-18', scope: 'general', type: 'operational', category: 'feed', description: 'علف بياض (5 درهم / كغ)', quantity: 50, unitPrice: 5, total: 250 },
    { id: 33, date: '2026-12-07', scope: 'general', type: 'operational', category: 'feed', description: 'شراء علف بياض (50 د.م)', quantity: 10, unitPrice: 5, total: 50 },
    { id: 34, date: '2026-12-01', scope: 'general', type: 'operational', category: 'feed', description: 'شراء علف بياض (50 د.م)', quantity: 10, unitPrice: 5, total: 50 },
    { id: 36, date: '2026-12-09', scope: 'general', type: 'operational', category: 'medicine', description: 'أدوية للكتاكيت', quantity: 1, unitPrice: 320, total: 320 },
    { id: 37, date: '2026-12-09', scope: 'general', type: 'operational', category: 'feed', description: 'علف ديمارج للكتاكيت (10 كيلو)', quantity: 10, unitPrice: 5.5, total: 55 },
    { id: 40, date: '2026-12-16', scope: 'batch', type: 'operational', category: 'other', description: 'شراء 505 بيضة للتفقيس', quantity: 505, unitPrice: 3.96, total: 2000 },
    { id: 43, date: '2026-12-16', scope: 'general', type: 'operational', category: 'transport', description: 'مصاريف النقل (القطيع العام)', quantity: 1, unitPrice: 105, total: 105 },
    { id: 44, date: '2026-12-16', scope: 'general', type: 'operational', category: 'cleaning', description: 'مصاريف التنظيف (القطيع العام)', quantity: 1, unitPrice: 40, total: 40 },
    { id: 45, date: '2026-12-16', scope: 'general', type: 'operational', category: 'feed', description: 'علف ديمارج 50 كيلو (القطيع العام)', quantity: 50, unitPrice: 5, total: 250 },
    { id: 46, date: '2026-12-09', scope: 'general', type: 'operational', category: 'feed', description: 'مصاريف العلف يوم الأربعاء (القطيع العام)', quantity: 1, unitPrice: 50, total: 50 },
    { id: 47, date: '2026-12-24', scope: 'general', type: 'operational', category: 'feed', description: 'علف البيض (10 كيلو)', quantity: 10, unitPrice: 5, total: 50 },
  ];

  const sampleMovements: FeedMovement[] = [
    { id: 2, date: '2026-12-07', movementType: 'purchase', feedType: 'layer', quantityKg: 10, cost: 50, expenseId: 33 },
    { id: 3, date: '2026-12-01', movementType: 'purchase', feedType: 'layer', quantityKg: 10, cost: 50, expenseId: 34 },
    { id: 4, date: '2026-12-09', movementType: 'purchase', feedType: 'starter', quantityKg: 10, cost: 55, expenseId: 37 },
    { id: 5, date: '2026-12-16', movementType: 'purchase', feedType: 'starter', quantityKg: 50, cost: 250, expenseId: 45 },
    { id: 6, date: '2026-12-24', movementType: 'purchase', feedType: 'layer', quantityKg: 10, cost: 50, expenseId: 47 },
  ];

  it('classifies and isolates chicken/layer feed vs chick feed vs unassigned feed', () => {
    expect(classifyFeedExpense(sampleExpenses[0], sampleMovements)).toBe('layers');
    expect(classifyFeedExpense(sampleExpenses[4], sampleMovements)).toBe('chicks');
    expect(classifyFeedExpense(sampleExpenses[9], sampleMovements)).toBe('unassigned');

    const breakdown = summarizeFeedExpensesByTarget(sampleExpenses, sampleMovements);
    expect(breakdown.layers.totalCost).toBe(400);
    expect(breakdown.layers.totalKg).toBe(80);
    expect(breakdown.layers.count).toBe(4);
    expect(breakdown.chicks.totalCost).toBe(305);
    expect(breakdown.chicks.totalKg).toBe(60);
    expect(breakdown.chicks.count).toBe(2);
    expect(breakdown.unassigned.totalCost).toBe(50);
    expect(breakdown.unassigned.totalKg).toBe(0);
    expect(breakdown.unassigned.count).toBe(1);
    expect(breakdown.totalFeedCost).toBe(755);
  });

  it('computes egg profit excluding chick feed, medicines, and incubator egg purchases', () => {
    const sales: Sale[] = [
      { id: 1, date: '2026-12-20', type: 'eggs', quantity: 194, unitType: 'unit', unitPrice: 2.06, total: 400 },
      { id: 2, date: '2026-12-26', type: 'males', quantity: 1, unitType: 'unit', unitPrice: 90, total: 90 },
    ];
    const summary = computeEggProductionProfitSummary(sales, sampleExpenses, sampleMovements, 6, 2);

    expect(summary.eggSalesRevenue).toBe(400);
    expect(summary.eggSalesCount).toBe(194);
    expect(summary.layerFeedCost).toBe(400);
    expect(summary.otherEggDirectCost).toBe(0);
    expect(summary.totalDirectEggExpenses).toBe(400);
    expect(summary.eggNetProfit).toBe(0);
    expect(summary.eggProfitWithStock).toBe(12);
    expect(summary.unassignedFeedCost).toBe(50);
    expect(summary.eggNetProfitIncludingUnassignedFeed).toBe(-50);
    expect(summary.generalFlockSharedCost).toBe(145);
    expect(summary.eggNetProfitIncludingShared).toBe(-195);
  });
});
