import { describe, expect, it } from 'vitest';
import { summarizeExpenses } from '../expense-helpers';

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
