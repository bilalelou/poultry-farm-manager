import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeFeedInventory, getFlockFeedType } from '../feed-inventory';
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
});
