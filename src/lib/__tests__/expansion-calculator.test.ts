import { describe, expect, it } from 'vitest';
import {
  estimateMonthlyProfitPerHen,
  generateStrategicExpansionPlan,
  type FarmBaseline,
} from '../expansion-calculator';
import { DEFAULT_SETTINGS } from '../db';

function makeBaseline(overrides: Partial<FarmBaseline> = {}): FarmBaseline {
  return {
    settings: {
      ...DEFAULT_SETTINGS,
      sellingPrices: { ...DEFAULT_SETTINGS.sellingPrices, egg: 2.0 },
    },
    currentLayingHens: 10,
    currentRoosters: 5,
    pendingPulletsHens: 20,
    pendingPulletsMales: 2,
    incubatingEggsCount: 71,
    incubatorCapacity: 605,
    rearingBatches: [
      {
        batchCode: 'ATK-2611',
        startDate: '2026-07-24',
        currentAgeWeeks: 18,
        femalesCount: 20,
        malesCount: 2,
      },
    ],
    incubatorBatches: [
      {
        batchCode: 'F2611-01',
        startDate: '2026-11-18',
        eggCount: 71,
      },
    ],
    today: '2026-11-27',
    ...overrides,
  };
}

describe('expansion-calculator — محرك خطة التوسع الاستراتيجية', () => {
  it('يحسب الربح الشهري التقريبي لكل دجاجة بياضة بدقة', () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      sellingPrices: { ...DEFAULT_SETTINGS.sellingPrices, egg: 2.0 },
      targetRates: { ...DEFAULT_SETTINGS.targetRates, production: 75 },
      dailyFeedConsumption: { ...DEFAULT_SETTINGS.dailyFeedConsumption, layer: 110 },
      feedPrices: { ...DEFAULT_SETTINGS.feedPrices, layer: 5.0 },
    };

    // 30 * 0.75 * 2.0 = 45 درهم إيراد
    // (110*30/1000)*5 = 16.5 علف دجاجة + 16.5/12 = 1.375 حصة الديك + 2 مصاريف = 19.875
    // الصافي المتوقع = 25.125
    const profitPerHen = estimateMonthlyProfitPerHen(settings);
    expect(profitPerHen).toBeCloseTo(25.125, 3);
  });

  it('ينتج خطة 12 شهراً كاملة باستراتيجية التفقيس التدريجي بدون NaN ويضيف دفعة ATK-2611 في وقتها', () => {
    const baseline = makeBaseline();
    const plan = generateStrategicExpansionPlan(baseline, {
      targetMonthlyProfit: 5000,
      durationMonths: 12,
      strategy: 'incubator',
    });

    expect(plan.months).toHaveLength(12);
    expect(plan.targetHensNeeded).toBeGreaterThan(150);
    expect(plan.finalActiveHens).toBeGreaterThan(baseline.currentLayingHens);

    // الشهر 2 يجب أن يشهد دخول إناث ATK-2611 (عمرها 18 أسبوعاً عند 2026-11-27)
    expect(plan.months[1].addedHens).toBeGreaterThanOrEqual(20);

    // التأكد من عدم وجود أي قيم NaN ومراكمة الربح التراكمي بشكل متسق (مع هامش تقريب Math.round)
    let expectedCumulative = 0;
    for (const row of plan.months) {
      expect(Number.isFinite(row.expectedProfit)).toBe(true);
      expect(Number.isFinite(row.expectedRevenue)).toBe(true);
      expect(Number.isFinite(row.operationalCost)).toBe(true);
      expect(row.requiredSpaceM2).toBeGreaterThanOrEqual(0);
      expectedCumulative += row.expectedProfit;
      expect(Math.abs(row.cumulativeProfit - expectedCumulative)).toBeLessThanOrEqual(5);
    }
    expect(plan.totalCumulativeProfit).toBe(plan.months[11].cumulativeProfit);
  });

  it('يدعم استراتيجية الوصول لـ 100 دجاجة ثم ملء الفقاسة (pullets_100_full_inc) واستراتيجية التعلم لـ 3 أشهر', () => {
    const baseline = makeBaseline();

    const pulletsPlan = generateStrategicExpansionPlan(baseline, {
      targetMonthlyProfit: 5000,
      durationMonths: 12,
      strategy: 'pullets_100_full_inc',
      fillIncubatorFull: true,
      monthlyPulletsAdd: 30,
      pulletTargetHens: 100,
    });

    expect(pulletsPlan.months).toHaveLength(12);
    expect(pulletsPlan.totalIncubatorEggsUsed).toBeGreaterThanOrEqual(605);

    const stagedPlan = generateStrategicExpansionPlan(baseline, {
      targetMonthlyProfit: 5000,
      durationMonths: 12,
      strategy: 'staged_3m_learn_full_inc',
      fillIncubatorFull: true,
      learningEggsCount: 100,
    });

    expect(stagedPlan.months).toHaveLength(12);
    // الشهر 2 يضع ~100 بيضة للتعلم والشهر 3 يملأ الفقاسة 605 بيضة
    expect(stagedPlan.months[1].incubatorEggsUsed).toBe(100);
    expect(stagedPlan.months[2].incubatorEggsUsed).toBe(605);
  });
});
