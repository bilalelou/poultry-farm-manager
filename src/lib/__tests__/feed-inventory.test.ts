import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  calculateStockAdjustmentDelta,
  computeFeedInventory,
  computeRunningFeedBalanceMap,
  getFlockFeedType,
} from '../feed-inventory';
import { DEFAULT_SETTINGS } from '../db';
import type { FeedMovement, FlockGroup } from '../types';

function makeFlockGroup(overrides: Partial<FlockGroup>): FlockGroup {
  return {
    name: 'مجموعة اختبار',
    category: 'layers',
    breed: 'بلدي',
    headCount: 10,
    malesCount: 0,
    femalesCount: 10,
    ageWeeks: 24,
    healthStatus: 'ممتازة',
    ...overrides,
  };
}

describe('feed-inventory — مخزون العلف والاستهلاك اليومي', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe('getFlockFeedType', () => {
    it('يخصص نوع العلف للبياض والديوك والكتاكيت والتسمين', () => {
      expect(getFlockFeedType(makeFlockGroup({ category: 'layers' }))).toBe('layer');
      expect(getFlockFeedType(makeFlockGroup({ category: 'roosters' }))).toBe('layer');
      expect(getFlockFeedType(makeFlockGroup({ category: 'chicks', ageWeeks: 2 }))).toBe('starter');
      expect(getFlockFeedType(makeFlockGroup({ category: 'broilers', ageWeeks: 5 }))).toBe('grower');
    });

    it('يحوّل عتوكة pullets بين starter و grower و preLayer حسب العمر المتقدم تلقائياً', () => {
      vi.stubGlobal('window', {});
      vi.useFakeTimers();

      vi.setSystemTime(new Date('2026-11-27T10:00:00Z'));
      const youngPullet = makeFlockGroup({ category: 'pullets', ageWeeks: 5, ageReferenceDate: '2026-11-27' });
      const atkPullet = makeFlockGroup({ category: 'pullets', ageWeeks: 18, ageReferenceDate: '2026-11-27' });

      expect(getFlockFeedType(youngPullet)).toBe('starter');
      expect(getFlockFeedType(atkPullet)).toBe('grower');

      // بعد أسبوع واحد: عتوكة الأسبوع 18 تصبح في الأسبوع 19 -> ما قبل البيض (preLayer)
      vi.setSystemTime(new Date('2026-12-04T10:00:00Z'));
      expect(getFlockFeedType(atkPullet)).toBe('preLayer');
    });
  });

  describe('computeFeedInventory', () => {
    it('يحسب الرصيد الحالي، الاستهلاك اليومي، الأيام المتبقية، والقيمة الإجمالية بدقة', () => {
      vi.stubGlobal('window', {});
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-11-27T10:00:00Z'));

      const movements: FeedMovement[] = [
        { date: '2026-11-20', movementType: 'purchase', feedType: 'layer', quantityKg: 100, cost: 500 },
        { date: '2026-11-21', movementType: 'purchase', feedType: 'grower', quantityKg: 50, cost: 250 },
        { date: '2026-11-24', movementType: 'consumption', feedType: 'layer', quantityKg: 20, cost: 100 },
        { date: '2026-11-25', movementType: 'adjustment', feedType: 'grower', quantityKg: -5, cost: 0 },
      ];

      const flockGroups: FlockGroup[] = [
        // 100 دجاجة بياضة * 110غ = 11 كغ/يوم
        makeFlockGroup({ category: 'layers', headCount: 100, femalesCount: 100 }),
        // 20 عتوكة عمر 18 (grower) * 65غ = 1.3 كغ/يوم
        makeFlockGroup({
          category: 'pullets',
          headCount: 20,
          femalesCount: 20,
          ageWeeks: 18,
          ageReferenceDate: '2026-11-27',
        }),
      ];

      const summary = computeFeedInventory(movements, flockGroups, DEFAULT_SETTINGS);

      expect(summary.totalPurchasedKg).toBe(150);
      expect(summary.totalConsumedKg).toBe(20);
      expect(summary.stockByType.layer).toBe(80);
      expect(summary.stockByType.grower).toBe(45);
      expect(summary.currentStockKg).toBe(125);

      expect(summary.dailyByTypeKg.layer).toBe(11);
      expect(summary.dailyByTypeKg.grower).toBe(1.3);
      expect(summary.dailyFlockConsumptionKg).toBe(12.3);
      // floor(125 / 12.3) = 10 أيام
      expect(summary.daysRemaining).toBe(10);
      // 80 * 5 + 45 * 5 = 625 درهم
      expect(summary.estimatedStockValue).toBe(625);
    });

    it('يمنع المخزون السالب ويعيد null للأيام المتبقية عند عدم وجود استهلاك للقطيع', () => {
      const movements: FeedMovement[] = [
        { date: '2026-11-20', movementType: 'purchase', feedType: 'starter', quantityKg: 10, cost: 55 },
        { date: '2026-11-22', movementType: 'consumption', feedType: 'starter', quantityKg: 25, cost: 137.5 },
      ];

      const summary = computeFeedInventory(movements, [], DEFAULT_SETTINGS);

      expect(summary.stockByType.starter).toBe(0);
      expect(summary.currentStockKg).toBe(0);
      expect(summary.dailyFlockConsumptionKg).toBe(0);
      expect(summary.daysRemaining).toBeNull();
      expect(summary.estimatedStockValue).toBe(0);
    });
  });

  describe('calculateStockAdjustmentDelta', () => {
    it('يحسب فرق التسوية بدقة للزيادة والنقصان والثبات', () => {
      const movements: FeedMovement[] = [
        { date: '2026-11-20', movementType: 'purchase', feedType: 'layer', quantityKg: 100, cost: 500 },
        { date: '2026-11-22', movementType: 'consumption', feedType: 'layer', quantityKg: 35, cost: 0 },
      ];
      // الرصيد الحالي = 65 كغ
      expect(calculateStockAdjustmentDelta(movements, 'layer', 80)).toBe(15);
      expect(calculateStockAdjustmentDelta(movements, 'layer', 40)).toBe(-25);
      expect(calculateStockAdjustmentDelta(movements, 'layer', 65)).toBe(0);
    });

    it('يعوّض العجز المتراكم تحت الصفر حتى يطابق الرصيد الفعلي الجديد بعد التسوية', () => {
      const movements: FeedMovement[] = [
        { date: '2026-11-20', movementType: 'purchase', feedType: 'starter', quantityKg: 10, cost: 55 },
        { date: '2026-11-22', movementType: 'consumption', feedType: 'starter', quantityKg: 25, cost: 0 },
      ];
      // الرصيد الخام -15 كغ (يُعرض 0 كغ). للوصول فعلياً إلى 20 كغ يجب أن يكون التعديل +35
      const delta = calculateStockAdjustmentDelta(movements, 'starter', 20);
      expect(delta).toBe(35);

      const updated = computeFeedInventory(
        [
          ...movements,
          { date: '2026-11-29', movementType: 'adjustment', feedType: 'starter', quantityKg: delta, cost: 0 },
        ],
        [],
        DEFAULT_SETTINGS
      );
      expect(updated.stockByType.starter).toBe(20);
    });
  });

  describe('estimatedRemaining & runningFeedBalance', () => {
    it('يحسب العلف المتبقي التقديري بناءً على الأيام المنقضية منذ آخر حركة والرصيد بعد كل حركة', () => {
      const m1: FeedMovement = {
        id: 1,
        date: '2026-11-24',
        movementType: 'purchase',
        feedType: 'layer',
        quantityKg: 80,
        cost: 400,
      };
      const m2: FeedMovement = {
        id: 2,
        date: '2026-11-25',
        movementType: 'purchase',
        feedType: 'grower',
        quantityKg: 45,
        cost: 225,
      };

      const flockGroups: FlockGroup[] = [
        // 100 دجاجة بياضة * 110غ = 11 كغ/يوم
        makeFlockGroup({ category: 'layers', headCount: 100, femalesCount: 100 }),
        // 20 عتوكة عمر 18 (grower) * 65غ = 1.3 كغ/يوم
        makeFlockGroup({
          category: 'pullets',
          headCount: 20,
          femalesCount: 20,
          ageWeeks: 18,
          ageReferenceDate: '2026-11-27',
        }),
      ];

      // المرجع 2026-11-27 -> 3 أيام على البياض (80 - 33 = 47) ويومان على النامي (45 - 2.6 = 42.4)
      const summary = computeFeedInventory([m1, m2], flockGroups, DEFAULT_SETTINGS, '2026-11-27');
      expect(summary.unloggedDaysByType.layer).toBe(3);
      expect(summary.unloggedDaysByType.grower).toBe(2);
      expect(summary.estimatedRemainingByType.layer).toBe(47);
      expect(summary.estimatedRemainingByType.grower).toBe(42.4);
      expect(summary.estimatedRemainingKg).toBe(89.4);
      // floor(89.4 / 12.3) = 7 أيام متبقية تقديرياً
      expect(summary.estimatedDaysRemainingFromLive).toBe(7);

      const runningMap = computeRunningFeedBalanceMap([m1, m2]);
      expect(runningMap.get(m1)).toBe(80);
      expect(runningMap.get(m2)).toBe(45);
    });
  });
});
