import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DailyProduction, FlockGroup, RearingBatch, ValuationItem } from '../types';

const mockState = {
  flockGroups: [] as FlockGroup[],
  flockMovements: [] as Record<string, unknown>[],
  rearingBatches: [] as RearingBatch[],
  dailyProduction: [] as DailyProduction[],
  valuationItems: [] as ValuationItem[],
  loggedEvents: [] as Record<string, unknown>[],
};

vi.mock('../db', () => ({
  db: {
    flockGroups: {
      toArray: vi.fn(async () => [...mockState.flockGroups]),
      add: vi.fn(async (item: FlockGroup) => {
        const id = mockState.flockGroups.length + 1;
        mockState.flockGroups.push({ ...item, id });
        return id;
      }),
      update: vi.fn(async (id: number, patch: Partial<FlockGroup>) => {
        const idx = mockState.flockGroups.findIndex((g) => g.id === id);
        if (idx >= 0) mockState.flockGroups[idx] = { ...mockState.flockGroups[idx], ...patch };
      }),
      delete: vi.fn(async (id: number) => {
        mockState.flockGroups = mockState.flockGroups.filter((g) => g.id !== id);
      }),
    },
    flockMovements: {
      add: vi.fn(async (item: Record<string, unknown>) => {
        const id = mockState.flockMovements.length + 1;
        mockState.flockMovements.push({ ...item, id });
        return id;
      }),
    },
    rearingBatches: {
      toArray: vi.fn(async () => [...mockState.rearingBatches]),
      update: vi.fn(async (id: number, patch: Partial<RearingBatch>) => {
        const idx = mockState.rearingBatches.findIndex((b) => b.id === id);
        if (idx >= 0) mockState.rearingBatches[idx] = { ...mockState.rearingBatches[idx], ...patch };
      }),
    },
    dailyProduction: {
      orderBy: vi.fn(() => ({
        reverse: () => ({
          toArray: async () =>
            [...mockState.dailyProduction].sort((a, b) => b.date.localeCompare(a.date)),
        }),
      })),
      add: vi.fn(async (item: DailyProduction) => {
        const id = mockState.dailyProduction.length + 1;
        mockState.dailyProduction.push({ ...item, id });
        return id;
      }),
      update: vi.fn(async (id: number, patch: Partial<DailyProduction>) => {
        const idx = mockState.dailyProduction.findIndex((p) => p.id === id);
        if (idx >= 0) mockState.dailyProduction[idx] = { ...mockState.dailyProduction[idx], ...patch };
      }),
    },
    valuationItems: {
      toArray: vi.fn(async () => [...mockState.valuationItems]),
      update: vi.fn(async (id: number, patch: Partial<ValuationItem>) => {
        const idx = mockState.valuationItems.findIndex((v) => v.id === id);
        if (idx >= 0) mockState.valuationItems[idx] = { ...mockState.valuationItems[idx], ...patch };
      }),
    },
  },
}));

vi.mock('../logger', () => ({
  logSystemEvent: vi.fn(async (ev: Record<string, unknown>) => {
    mockState.loggedEvents.push(ev);
  }),
}));

import {
  adjustFlockLayerCount,
  applyDailyMortalityToFlock,
  classifyTemperatureBand,
  computeEggInventorySummary,
  computeProductionEggSaleStatuses,
  computeProductionMetrics,
  computeTemperatureProductionAnalysis,
  getActiveLayingHensFromFlock,
  mergeDailyProductionRecords,
  parseOptionalTemperature,
  planInternalEggAllocations,
  previewEggSaleDeduction,
  verifyInternalEggStockAvailability,
} from '../flock-sync';
import { checkAndRunAutoTransfers, transferRearingBatchToProduction } from '../transfer-helpers';

describe('flock-sync & transfer-helpers — مزامنة القطيع والنقل التلقائي', () => {
  beforeEach(() => {
    mockState.flockGroups = [];
    mockState.flockMovements = [];
    mockState.rearingBatches = [];
    mockState.dailyProduction = [];
    mockState.valuationItems = [];
    mockState.loggedEvents = [];
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe('getActiveLayingHensFromFlock & applyDailyMortalityToFlock', () => {
    it('يحسب الإناث البياضة فقط من مجموعات layers', () => {
      const count = getActiveLayingHensFromFlock([
        {
          id: 1,
          name: 'بياض 1',
          category: 'layers',
          breed: 'بلدي',
          headCount: 15,
          malesCount: 5,
          femalesCount: 10,
          ageWeeks: 28,
          healthStatus: 'ممتازة',
        },
        {
          id: 2,
          name: 'عتوكة',
          category: 'pullets',
          breed: 'بلدي',
          headCount: 22,
          malesCount: 2,
          femalesCount: 20,
          ageWeeks: 18,
          healthStatus: 'جيدة',
        },
      ]);
      expect(count).toBe(10);
    });

    it('يخصم النفوق من إناث الدجاج البياض ويسجل حركة نفوق في flockMovements', async () => {
      mockState.flockGroups = [
        {
          id: 1,
          name: 'القطيع البياض الرئيسي',
          category: 'layers',
          breed: 'بلدي',
          headCount: 15,
          malesCount: 5,
          femalesCount: 10,
          ageWeeks: 28,
          housing: 'عنبر 1',
          healthStatus: 'ممتازة',
        },
      ];

      await applyDailyMortalityToFlock(2, '2026-11-28', 'نفوق مسجل اختباري');

      expect(mockState.flockGroups[0].femalesCount).toBe(8);
      expect(mockState.flockGroups[0].headCount).toBe(13);
      expect(mockState.flockMovements).toHaveLength(1);
      expect(mockState.flockMovements[0]).toMatchObject({
        movementType: 'mortality',
        femalesCount: 2,
        totalCount: 2,
        date: '2026-11-28',
      });
    });

    it('يتجاهل النفوق الصفري أو السالب دون تعديل', async () => {
      mockState.flockGroups = [
        {
          id: 1,
          name: 'بياض',
          category: 'layers',
          breed: 'بلدي',
          headCount: 10,
          malesCount: 0,
          femalesCount: 10,
          ageWeeks: 25,
          healthStatus: 'ممتازة',
        },
      ];

      await applyDailyMortalityToFlock(0, '2026-11-28');
      expect(mockState.flockGroups[0].femalesCount).toBe(10);
      expect(mockState.flockMovements).toHaveLength(0);
    });

    it('يعيد عدد الدجاج عند إنقاص النفوق أو حذف سجل الإنتاج (delta سالب) ويوثق حركة addition', async () => {
      mockState.flockGroups = [
        {
          id: 1,
          name: 'القطيع البياض الرئيسي',
          category: 'layers',
          breed: 'بلدي',
          headCount: 13,
          malesCount: 5,
          femalesCount: 8,
          ageWeeks: 28,
          housing: 'عنبر 1',
          healthStatus: 'ممتازة',
        },
      ];

      // استرجاع دجاجتين بعد حذف سجل أو إنقاص النفوق من 3 إلى 1 (delta = -2)
      await adjustFlockLayerCount(-2, '2026-11-28', 'استرجاع عدد الدجاج بعد حذف سجل الإنتاج');

      expect(mockState.flockGroups[0].femalesCount).toBe(10);
      expect(mockState.flockGroups[0].headCount).toBe(15);
      expect(mockState.flockMovements).toHaveLength(1);
      expect(mockState.flockMovements[0]).toMatchObject({
        movementType: 'addition',
        femalesCount: 2,
        totalCount: 2,
        date: '2026-11-28',
      });
    });

    it('يدمج إدخالين لنفس اليوم دون استبدال البيانات السابقة ويحسب صافي البيع والنسبة بدقة', () => {
      const existing: DailyProduction = {
        id: 5,
        date: '2026-11-28',
        activeHenCount: 10,
        dailyMortality: 1,
        totalEggsCollected: 5,
        brokenEggs: 1,
        incubatorEggs: 0,
        personalUse: 1,
        netSaleableEggs: 3,
        productionRate: 50,
      };

      const merged = mergeDailyProductionRecords(existing, {
        activeHenCount: 10,
        dailyMortality: 1,
        totalEggsCollected: 4,
        brokenEggs: 0,
        incubatorEggs: 2,
        personalUse: 0,
      });

      expect(merged.dailyMortality).toBe(2);
      expect(merged.totalEggsCollected).toBe(9);
      expect(merged.brokenEggs).toBe(1);
      expect(merged.incubatorEggs).toBe(2);
      expect(merged.personalUse).toBe(1);
      // صافي البيع: 9 - (1 + 2 + 1) = 5
      expect(merged.netSaleableEggs).toBe(5);
      expect(merged.productionRate).toBe(90);

      const zeroMetrics = computeProductionMetrics(0, 5, 10, 0, 0);
      expect(zeroMetrics).toEqual({ netSaleableEggs: 0, productionRate: 0 });
    });

    it('يحسب مخزون البيض وينقص الكمية بدقة عند البيع الجزئي (مثل بيع 20 بيضة فقط)', () => {
      const productions = [{ netSaleableEggs: 35 }, { netSaleableEggs: 30 }]; // إجمالي 65 بيضة صالحة للبيع
      const initialSummary = computeEggInventorySummary(productions, [], 2.0);

      expect(initialSummary.totalNetSaleableEggs).toBe(65);
      expect(initialSummary.currentEggsStock).toBe(65);
      expect(initialSummary.availableTrays).toBe(2);
      expect(initialSummary.availableLooseEggs).toBe(5);

      // معاينة بيع جزئي لـ 20 بيضة فقط
      const preview20 = previewEggSaleDeduction(initialSummary.currentEggsStock, 20, 'unit');
      expect(preview20).toEqual({ eggsToDeduct: 20, remainingStock: 45, exceedsStock: false });

      // تطبيق البيع الفعلي لـ 20 بيضة ثم صينية واحدة (30 بيضة)
      const afterPartial = computeEggInventorySummary(
        productions,
        [{ type: 'eggs', quantity: 20, unitType: 'unit' }],
        2.0
      );
      expect(afterPartial.currentEggsStock).toBe(45);
      expect(afterPartial.availableTrays).toBe(1);
      expect(afterPartial.availableLooseEggs).toBe(15);
      expect(afterPartial.estimatedValue).toBe(90);

      const afterTray = computeEggInventorySummary(
        productions,
        [
          { type: 'eggs', quantity: 20, unitType: 'unit' },
          { type: 'eggs', quantity: 1, unitType: 'tray' },
        ],
        2.0
      );
      expect(afterTray.currentEggsStock).toBe(15);

      // تنبيه تجاوز المخزون عند طلب كمية أكبر من المتاح
      const oversell = previewEggSaleDeduction(afterTray.currentEggsStock, 1, 'tray');
      expect(oversell.exceedsStock).toBe(true);
      expect(oversell.eggsToDeduct).toBe(30);
    });

    it('يوزع المبيعات على صفوف الإنتاج من الأقدم للأحدث (تم البيع / بيع جزئي / غير مباع)', () => {
      // مصفوفة مرتبة تنازلياً مثل الجدول في الواجهة (إجمالي 50 بيضة)
      const newest = { id: 4, date: '2026-11-24', netSaleableEggs: 12 };
      const middlePartial = { id: 3, date: '2026-11-23', netSaleableEggs: 13 };
      const zeroRow = { id: 2, date: '2026-11-22', netSaleableEggs: 0 };
      const oldest = { id: 1, date: '2026-11-21', netSaleableEggs: 25 };

      // بيع 40 بيضة (1 صينية = 30 + 10 بيضات = 40)
      // المتوقع (FIFO): الأقدم 25 مباع بالكامل -> الصفر 0 يُتخطى -> الأوسط 13 مباع بالكامل (المجموع 38)
      // -> الأحدث 12 يُباع منه 2 فقط (38 + 2 = 40) ويتبقى 10!
      const statusMap = computeProductionEggSaleStatuses(
        [newest, middlePartial, zeroRow, oldest],
        [
          { type: 'eggs', quantity: 1, unitType: 'tray' },
          { type: 'eggs', quantity: 10, unitType: 'unit' },
        ]
      );

      expect(statusMap.get(oldest)).toEqual({
        status: 'sold',
        soldCount: 25,
        remainingCount: 0,
        totalSaleable: 25,
      });
      expect(statusMap.get(zeroRow)).toEqual({
        status: 'unsold',
        soldCount: 0,
        remainingCount: 0,
        totalSaleable: 0,
      });
      expect(statusMap.get(middlePartial)).toEqual({
        status: 'sold',
        soldCount: 13,
        remainingCount: 0,
        totalSaleable: 13,
      });
      expect(statusMap.get(newest)).toEqual({
        status: 'partial',
        soldCount: 2,
        remainingCount: 10,
        totalSaleable: 12,
      });
    });

    it('يُظهر الصفوف الأحدث كغير مباعة متى اكتملت الكمية المباعة في الصفوف الأقدم', () => {
      const r1 = { id: 1, date: '2026-11-20', netSaleableEggs: 20 };
      const r2 = { id: 2, date: '2026-11-21', netSaleableEggs: 15 };
      const r3 = { id: 3, date: '2026-11-22', netSaleableEggs: 15 };

      const statusMap = computeProductionEggSaleStatuses(
        [r3, r2, r1],
        [{ type: 'eggs', quantity: 20, unitType: 'unit' }]
      );

      expect(statusMap.get(r1)?.status).toBe('sold');
      expect(statusMap.get(r2)).toEqual({
        status: 'unsold',
        soldCount: 0,
        remainingCount: 15,
        totalSaleable: 15,
      });
      expect(statusMap.get(r3)?.status).toBe('unsold');
    });
  });

  describe('transferRearingBatchToProduction & checkAndRunAutoTransfers', () => {
    it('ينقل الإناث السليمة فقط للإنتاج ويعزل الذكور ويحدّث القطيع والتقييم', async () => {
      vi.stubGlobal('window', {});
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-18T10:00:00Z'));

      const batch: RearingBatch = {
        id: 7,
        batchCode: 'ATK-2611',
        startDate: '2026-07-24',
        initialChickCount: 25,
        initialCostPerChick: 15,
        currentHealthyCount: 22,
        mortalityCount: 3,
        malesCount: 2,
        currentAgeWeeks: 18,
        ageReferenceDate: '2026-11-27',
        status: 'rearing',
        autoTransferToProduction: true,
        createdAt: '2026-11-01T00:00:00Z',
      };

      mockState.rearingBatches = [batch];
      mockState.dailyProduction = [
        {
          id: 1,
          date: '2026-12-17',
          activeHenCount: 10,
          dailyMortality: 0,
          totalEggsCollected: 8,
          brokenEggs: 0,
          incubatorEggs: 0,
          personalUse: 0,
          netSaleableEggs: 8,
          productionRate: 80,
        },
      ];
      mockState.flockGroups = [
        {
          id: 1,
          name: 'القطيع البياض الرئيسي',
          category: 'layers',
          breed: 'بلدي',
          headCount: 10,
          malesCount: 0,
          femalesCount: 10,
          ageWeeks: 30,
          healthStatus: 'ممتازة',
        },
        {
          id: 2,
          name: 'دفعة ATK-2611',
          category: 'pullets',
          breed: 'بلدي',
          headCount: 22,
          malesCount: 2,
          femalesCount: 20,
          ageWeeks: 18,
          healthStatus: 'ممتازة',
          notes: 'ATK-2611',
        },
      ];
      mockState.valuationItems = [
        { id: 1, category: 'livestock', name: 'قطيع دجاج بياض منتج', quantity: 10, unitValue: 80, totalValue: 800 },
        { id: 2, category: 'livestock', name: 'قطيع عتوكة ATK-2611', quantity: 20, unitValue: 75, totalValue: 1500 },
      ];

      const result = await transferRearingBatchToProduction(batch);

      expect(result).toEqual({
        femalesTransferred: 20,
        malesIsolated: 2,
        newActiveLayerCount: 30,
      });
      expect(mockState.rearingBatches[0].status).toBe('transferred');
      expect(mockState.dailyProduction).toHaveLength(2);
      expect(mockState.dailyProduction[1].activeHenCount).toBe(30);
      expect(mockState.flockGroups[0].femalesCount).toBe(30);
      expect(mockState.flockGroups[1].femalesCount).toBe(0);
      expect(mockState.flockGroups[1].malesCount).toBe(2);
      expect(mockState.valuationItems[0].quantity).toBe(30);
      expect(mockState.valuationItems[1].quantity).toBe(0);
    });

    it('ينقل تلقائياً الدفعات التي أتمت الأسبوع 21 ويتجاهل الدفعات المعطلة أو دون السن', async () => {
      vi.stubGlobal('window', {});
      vi.useFakeTimers();
      // بعد 21 يوماً من 2026-11-27 -> عمر 18 يصبح 21 أسبوعاً
      vi.setSystemTime(new Date('2026-12-18T10:00:00Z'));

      mockState.rearingBatches = [
        {
          id: 1,
          batchCode: 'ATK-AUTO',
          startDate: '2026-07-24',
          initialChickCount: 22,
          initialCostPerChick: 15,
          currentHealthyCount: 22,
          malesCount: 2,
          currentAgeWeeks: 18,
          ageReferenceDate: '2026-11-27',
          status: 'rearing',
          autoTransferToProduction: true,
          createdAt: '2026-11-01T00:00:00Z',
        },
        {
          id: 2,
          batchCode: 'ATK-MANUAL',
          startDate: '2026-07-24',
          initialChickCount: 15,
          initialCostPerChick: 15,
          currentHealthyCount: 15,
          malesCount: 0,
          currentAgeWeeks: 18,
          ageReferenceDate: '2026-11-27',
          status: 'rearing',
          autoTransferToProduction: false,
          createdAt: '2026-11-01T00:00:00Z',
        },
        {
          id: 3,
          batchCode: 'ATK-YOUNG',
          startDate: '2026-10-01',
          initialChickCount: 30,
          initialCostPerChick: 15,
          currentHealthyCount: 30,
          malesCount: 5,
          currentAgeWeeks: 10,
          ageReferenceDate: '2026-11-27',
          status: 'rearing',
          autoTransferToProduction: true,
          createdAt: '2026-11-01T00:00:00Z',
        },
      ];

      const transferredCodes = await checkAndRunAutoTransfers();

      expect(transferredCodes).toEqual(['ATK-AUTO']);
      expect(mockState.rearingBatches[0].status).toBe('transferred');
      expect(mockState.rearingBatches[1].status).toBe('rearing');
      expect(mockState.rearingBatches[2].status).toBe('rearing');
      expect(mockState.loggedEvents).toHaveLength(1);
    });
  });

  describe('temperature tracking & analysis — تتبع وتحليل درجات الحرارة', () => {
    it('يحول النصوص الفارغة إلى null ويحفظ الصفر والأرقام السالبة بدقة', () => {
      expect(parseOptionalTemperature('')).toBeNull();
      expect(parseOptionalTemperature('   ')).toBeNull();
      expect(parseOptionalTemperature(null)).toBeNull();
      expect(parseOptionalTemperature(undefined)).toBeNull();
      expect(parseOptionalTemperature('0')).toBe(0);
      expect(parseOptionalTemperature('-3.5')).toBe(-3.5);
      expect(parseOptionalTemperature('32,4')).toBe(32.4);
      expect(parseOptionalTemperature('abc')).toBeNull();
    });

    it('يصنف النطاقات الحرارية ويدمج السجلات المتكررة بالحفاظ على أدنى وأعلى حرارة', () => {
      expect(classifyTemperatureBand(null, null)).toBeNull();
      expect(classifyTemperatureBand(12, 28)).toBe('optimal');
      expect(classifyTemperatureBand(10, 22)).toBe('cold');
      expect(classifyTemperatureBand(18, 31)).toBe('hot');

      const merged = mergeDailyProductionRecords(
        {
          id: 1,
          date: '2026-12-01',
          activeHenCount: 100,
          dailyMortality: 0,
          totalEggsCollected: 40,
          brokenEggs: 1,
          incubatorEggs: 0,
          personalUse: 0,
          netSaleableEggs: 39,
          productionRate: 40,
          minTemp: 14,
          maxTemp: 25,
        },
        {
          activeHenCount: 100,
          dailyMortality: 1,
          totalEggsCollected: 35,
          brokenEggs: 0,
          incubatorEggs: 0,
          personalUse: 0,
          minTemp: 11,
          maxTemp: 29,
        }
      );

      expect(merged.totalEggsCollected).toBe(75);
      expect(merged.minTemp).toBe(11);
      expect(merged.maxTemp).toBe(29);

      const mergedWithoutTemp = mergeDailyProductionRecords(
        {
          id: 2,
          date: '2026-12-02',
          activeHenCount: 100,
          dailyMortality: 0,
          totalEggsCollected: 20,
          brokenEggs: 0,
          incubatorEggs: 0,
          personalUse: 0,
          netSaleableEggs: 20,
          productionRate: 20,
          minTemp: null,
          maxTemp: null,
        },
        {
          activeHenCount: 100,
          dailyMortality: 0,
          totalEggsCollected: 30,
          brokenEggs: 0,
          incubatorEggs: 0,
          personalUse: 0,
        }
      );

      expect(mergedWithoutTemp.minTemp).toBeNull();
      expect(mergedWithoutTemp.maxTemp).toBeNull();
    });

    it('يحلل تأثير الحرارة على نسبة الوضع والكسور والنفوق ويرتب نقاط الرسم البياني', () => {
      const analysis = computeTemperatureProductionAnalysis([
        {
          id: 3,
          date: '2026-12-03',
          activeHenCount: 100,
          dailyMortality: 2,
          totalEggsCollected: 60,
          brokenEggs: 6,
          incubatorEggs: 0,
          personalUse: 0,
          netSaleableEggs: 54,
          productionRate: 60,
          minTemp: 22,
          maxTemp: 34, // hot
        },
        {
          id: 1,
          date: '2026-12-01',
          activeHenCount: 100,
          dailyMortality: 0,
          totalEggsCollected: 80,
          brokenEggs: 2,
          incubatorEggs: 0,
          personalUse: 0,
          netSaleableEggs: 78,
          productionRate: 80,
          minTemp: 14,
          maxTemp: 24, // optimal
        },
        {
          id: 2,
          date: '2026-12-02',
          activeHenCount: 100,
          dailyMortality: 1,
          totalEggsCollected: 70,
          brokenEggs: 2,
          incubatorEggs: 0,
          personalUse: 0,
          netSaleableEggs: 68,
          productionRate: 70,
          minTemp: 8,
          maxTemp: 17, // cold
        },
        {
          id: 4,
          date: '2026-11-30',
          activeHenCount: 100,
          dailyMortality: 0,
          totalEggsCollected: 75,
          brokenEggs: 0,
          incubatorEggs: 0,
          personalUse: 0,
          netSaleableEggs: 75,
          productionRate: 75,
          minTemp: null,
          maxTemp: null, // بدون حرارة: يُستثنى من التحليل الحراري
        },
      ]);

      expect(analysis.totalDays).toBe(4);
      expect(analysis.trackedDays).toBe(3);
      expect(analysis.optimalStats.daysCount).toBe(1);
      expect(analysis.optimalStats.avgLayingRate).toBe(80);
      expect(analysis.hotStats.daysCount).toBe(1);
      expect(analysis.hotStats.avgLayingRate).toBe(60);
      expect(analysis.hotStats.avgBrokenRate).toBe(10);
      expect(analysis.hotStats.totalMortality).toBe(2);
      expect(analysis.coldStats.daysCount).toBe(1);
      expect(analysis.coldStats.avgLayingRate).toBe(70);

      expect(analysis.rateDeltaOptimalVsHot).toBe(20);
      expect(analysis.rateDeltaOptimalVsCold).toBe(10);
      expect(analysis.lowestMinRecord).toEqual({
        date: '2026-12-02',
        temp: 8,
        productionRate: 70,
      });
      expect(analysis.highestMaxRecord).toEqual({
        date: '2026-12-03',
        temp: 34,
        productionRate: 60,
      });
      expect(analysis.chartPoints.map(p => p.date)).toEqual([
        '2026-12-01',
        '2026-12-02',
        '2026-12-03',
      ]);
      expect(analysis.insight).toContain('الإجهاد الحراري');
      expect(analysis.insight).toContain('الأيام الباردة');
    });

    it('يعيد رسالة توجيهية واضحة عندما لا تتوفر درجات حرارة مسجلة', () => {
      const emptyAnalysis = computeTemperatureProductionAnalysis([]);
      expect(emptyAnalysis.trackedDays).toBe(0);
      expect(emptyAnalysis.chartPoints).toEqual([]);
      expect(emptyAnalysis.insight).toContain('لم يتم تسجيل درجات الحرارة');
    });
  });

  describe('planInternalEggAllocations & verifyInternalEggStockAvailability — اقتطاع البيض الداخلي من الأقدم غير مباع إلى الأحدث', () => {
    it('يبدأ الاقتطاع تلقائياً من أقدم صف غير مباع وصولاً إلى الأحدث دون المساس بالبيض المباع', () => {
      const productions: DailyProduction[] = [
        { id: 1, date: '2026-12-08', activeHenCount: 10, dailyMortality: 0, totalEggsCollected: 5, brokenEggs: 0, incubatorEggs: 0, personalUse: 0, netSaleableEggs: 5, productionRate: 50 },
        { id: 2, date: '2026-12-09', activeHenCount: 10, dailyMortality: 0, totalEggsCollected: 8, brokenEggs: 0, incubatorEggs: 0, personalUse: 0, netSaleableEggs: 8, productionRate: 80 },
        { id: 3, date: '2026-12-10', activeHenCount: 10, dailyMortality: 0, totalEggsCollected: 5, brokenEggs: 0, incubatorEggs: 0, personalUse: 0, netSaleableEggs: 5, productionRate: 50 },
        { id: 4, date: '2026-12-11', activeHenCount: 10, dailyMortality: 0, totalEggsCollected: 6, brokenEggs: 0, incubatorEggs: 0, personalUse: 0, netSaleableEggs: 6, productionRate: 60 },
        { id: 5, date: '2026-12-12', activeHenCount: 10, dailyMortality: 0, totalEggsCollected: 7, brokenEggs: 0, incubatorEggs: 0, personalUse: 0, netSaleableEggs: 7, productionRate: 70 },
        { id: 6, date: '2026-12-13', activeHenCount: 10, dailyMortality: 0, totalEggsCollected: 8, brokenEggs: 0, incubatorEggs: 0, personalUse: 0, netSaleableEggs: 8, productionRate: 80 },
        { id: 7, date: '2026-12-14', activeHenCount: 10, dailyMortality: 0, totalEggsCollected: 8, brokenEggs: 0, incubatorEggs: 0, personalUse: 0, netSaleableEggs: 8, productionRate: 80 },
        { id: 8, date: '2026-12-15', activeHenCount: 10, dailyMortality: 0, totalEggsCollected: 5, brokenEggs: 0, incubatorEggs: 0, personalUse: 0, netSaleableEggs: 5, productionRate: 50 },
      ];
      // المجموع قبل البيع: 52، بيع 10 (5 في 12-08 بالكامل + 5 من أصل 8 في 12-09) => المتبقي غير المباع 42 بيضة
      const sales = [{ type: 'eggs' as const, quantity: 10, unitType: 'unit' as const }];

      const checkOk = verifyInternalEggStockAvailability(
        [{ sourceType: 'internal', sourceName: 'إنتاج المزرعة', eggCount: 29, eggCost: 0 }],
        productions,
        sales
      );
      expect(checkOk.availableUnsold).toBe(42);
      expect(checkOk.exceedsStock).toBe(false);
      expect(checkOk.remainingAfter).toBe(13);

      const res = planInternalEggAllocations(productions, sales, 29, 'F2612-17');
      expect(res.availableUnsoldTotal).toBe(42);
      expect(res.allocatedTotal).toBe(29);
      expect(res.remainingUnsoldAfter).toBe(13);
      expect(res.shortfall).toBe(0);
      expect(res.allocations.map((a) => ({ date: a.date, taken: a.takenCount, avail: a.unsoldAvailableOnRow }))).toEqual([
        { date: '2026-12-09', taken: 3, avail: 3 },
        { date: '2026-12-10', taken: 5, avail: 5 },
        { date: '2026-12-11', taken: 6, avail: 6 },
        { date: '2026-12-12', taken: 7, avail: 7 },
        { date: '2026-12-13', taken: 8, avail: 8 },
      ]);
      // 2026-12-09: 5 مباعة محفوظة + 3 للتفقيس = 8
      expect(res.allocations[0].newIncubatorEggs).toBe(3);
      expect(res.allocations[0].newNetSaleableEggs).toBe(5);
      expect(res.allocations[0].notes).toContain('تفقيس F2612-17 (3 بيضة)');
      // 2026-12-13: أخذ كل الـ 8
      expect(res.allocations[4].newIncubatorEggs).toBe(8);
      expect(res.allocations[4].newNetSaleableEggs).toBe(0);
    });

    it('يرصد تجاوز المطلوب للبيض غير المباع حالياً ويمنع الاقتطاع الزائد', () => {
      const productions: DailyProduction[] = [
        { id: 1, date: '2026-12-14', activeHenCount: 10, dailyMortality: 0, totalEggsCollected: 8, brokenEggs: 0, incubatorEggs: 0, personalUse: 0, netSaleableEggs: 8, productionRate: 80 },
        { id: 2, date: '2026-12-15', activeHenCount: 10, dailyMortality: 0, totalEggsCollected: 5, brokenEggs: 0, incubatorEggs: 0, personalUse: 0, netSaleableEggs: 5, productionRate: 50 },
      ];
      const sales = [{ type: 'eggs' as const, quantity: 3, unitType: 'unit' as const }]; // المتبقي غير المباع: 10 فقط

      const checkExceed = verifyInternalEggStockAvailability(
        [{ sourceType: 'internal', sourceName: 'إنتاج المزرعة', eggCount: 15, eggCost: 0 }],
        productions,
        sales
      );
      expect(checkExceed.availableUnsold).toBe(10);
      expect(checkExceed.exceedsStock).toBe(true);
      expect(checkExceed.shortfall).toBe(5);

      const plan = planInternalEggAllocations(productions, sales, 15, 'F2612-18');
      expect(plan.allocatedTotal).toBe(10);
      expect(plan.shortfall).toBe(5);
    });
  });
});
