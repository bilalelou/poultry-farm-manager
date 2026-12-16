import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  FlockGroup,
  FlockMovement,
  IncubatorBatch,
  RearingBatch,
  Settings,
  ValuationItem,
} from '../types';

const mockState = {
  incubatorBatches: [] as IncubatorBatch[],
  flockGroups: [] as FlockGroup[],
  flockMovements: [] as FlockMovement[],
  rearingBatches: [] as RearingBatch[],
  valuationItems: [] as ValuationItem[],
  loggedEvents: [] as Record<string, unknown>[],
  settings: {
    incubatorCapacity: 605,
    feedPrices: { starter: 5.5, grower: 5.0, preLayer: 5.0, layer: 5.0 },
    dailyFeedConsumption: { starter: 25, grower: 65, preLayer: 90, layer: 110 },
    sellingPrices: {
      egg: 2.0,
      tray: 60,
      fertilizedEgg: 3.5,
      chick: 7.0,
      culledHen: 40,
      maleBroiler: 30,
      manure: 15,
    },
    marketReadyHenPrice: 75,
    targetRates: { fertility: 85, hatch: 80, production: 75, maxMortality: 5 },
    housingDensity: 6,
    incubatorElectricityCost: 60,
    incubatorCleaningCost: 20,
    currency: 'MAD',
    currencySymbol: 'د.م',
  } as Settings,
};

vi.mock('../db', () => ({
  getSettings: vi.fn(async () => mockState.settings),
  db: {
    incubatorBatches: {
      update: vi.fn(async (id: number, patch: Partial<IncubatorBatch>) => {
        const idx = mockState.incubatorBatches.findIndex((b) => b.id === id);
        if (idx >= 0) {
          mockState.incubatorBatches[idx] = { ...mockState.incubatorBatches[idx], ...patch };
        }
      }),
    },
    flockGroups: {
      toArray: vi.fn(async () => [...mockState.flockGroups]),
      add: vi.fn(async (item: FlockGroup) => {
        const id = mockState.flockGroups.length + 1;
        mockState.flockGroups.push({ ...item, id });
        return id;
      }),
    },
    flockMovements: {
      toArray: vi.fn(async () => [...mockState.flockMovements]),
      add: vi.fn(async (item: FlockMovement) => {
        const id = mockState.flockMovements.length + 1;
        mockState.flockMovements.push({ ...item, id });
        return id;
      }),
    },
    rearingBatches: {
      toArray: vi.fn(async () => [...mockState.rearingBatches]),
      add: vi.fn(async (item: RearingBatch) => {
        const id = mockState.rearingBatches.length + 1;
        mockState.rearingBatches.push({ ...item, id });
        return id;
      }),
    },
    valuationItems: {
      toArray: vi.fn(async () => [...mockState.valuationItems]),
      add: vi.fn(async (item: ValuationItem) => {
        const id = mockState.valuationItems.length + 1;
        mockState.valuationItems.push({ ...item, id });
        return id;
      }),
      update: vi.fn(async (id: number, patch: Partial<ValuationItem>) => {
        const idx = mockState.valuationItems.findIndex((v) => v.id === id);
        if (idx >= 0) {
          mockState.valuationItems[idx] = { ...mockState.valuationItems[idx], ...patch };
        }
      }),
    },
  },
}));

vi.mock('../logger', () => ({
  logSystemEvent: vi.fn(async (entry: Record<string, unknown>) => {
    mockState.loggedEvents.push(entry);
  }),
}));

import {
  formatEggSourcesDisplay,
  getBatchFlockSyncStatus,
  getIncubatorBatchMetrics,
  normalizeEggSourcesForForm,
  saveIncubatorHatchResult,
  summarizeEggSources,
  syncIncubatorBatchToFlockAndRearing,
} from '../incubator-helpers';

describe('incubator-helpers — تفاصيل الفقاسة بعد 21 يوماً ونسبة الخروج والقطيع العام', () => {
  beforeEach(() => {
    mockState.incubatorBatches = [];
    mockState.flockGroups = [];
    mockState.flockMovements = [];
    mockState.rearingBatches = [];
    mockState.valuationItems = [];
    mockState.loggedEvents = [];
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('يحسب تفاصيل اليوم المتجاوز لـ 21 يوماً ويتعامل بأمان مع الحقول الفارغة null', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-09T12:00:00Z'));

    const batch = {
      id: 2,
      batchCode: 'F2611-01',
      startDate: '2026-11-18',
      eggCount: 71,
      eggSource: 'external' as const,
      eggCost: 220.5,
      fertilizedCount: null as unknown as undefined,
      fertilityRate: null as unknown as undefined,
      hatchedChicks: null as unknown as undefined,
      spoiledEggs: null as unknown as undefined,
      hatchRate: null as unknown as undefined,
      electricityCost: 60,
      cleaningCost: 20,
      status: 'incubating' as const,
      createdAt: '2026-11-18',
    };

    const m = getIncubatorBatchMetrics(batch);

    expect(m.day).toBe(22);
    expect(m.isOverdue).toBe(true);
    expect(m.overdueDays).toBe(1);
    expect(m.isReadyToHatch).toBe(true);
    expect(m.progressPercent).toBe(100);
    expect(m.hasCandling).toBe(false);
    expect(m.hasHatch).toBe(false);
    expect(m.fertilityRate).toBeNull();
    expect(m.overallHatchRate).toBeNull();
    expect(m.totalCost).toBe(300.5);
    expect(m.costPerEgg).toBe(4.23);
  });

  it('يحسب نسبة التي خرجت من إجمالي البيض ونسبة الفقس من المخصب وتكلفة الكتكوت بدقة', () => {
    const batch: IncubatorBatch = {
      id: 2,
      batchCode: 'F2611-01',
      startDate: '2026-11-18',
      eggCount: 71,
      eggSource: 'external',
      eggCost: 220.5,
      fertilizedCount: 60,
      hatchedChicks: 50,
      electricityCost: 60,
      cleaningCost: 20,
      status: 'hatched',
      createdAt: '2026-11-18',
    };

    const m = getIncubatorBatchMetrics(batch);

    expect(m.hasCandling).toBe(true);
    expect(m.hasHatch).toBe(true);
    expect(m.fertilityRate).toBe(84.5);
    expect(m.overallHatchRate).toBe(70.4); // 50 / 71
    expect(m.fertileHatchRate).toBe(83.3); // 50 / 60
    expect(m.unhatchedEggs).toBe(21);
    expect(m.costPerChick).toBe(6.01); // 300.5 / 50
  });

  it('يسجل الفقس ويضيف الكتاكيت إلى القطيع العام والتربية والتقييم دون تكرار عند إعادة التشغيل', async () => {
    vi.stubGlobal('window', {});
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-09T12:00:00Z'));

    const batch: IncubatorBatch = {
      id: 2,
      batchCode: 'F2611-01',
      startDate: '2026-11-18',
      eggCount: 71,
      eggSource: 'external',
      eggCost: 220.5,
      electricityCost: 60,
      cleaningCost: 20,
      status: 'incubating',
      createdAt: '2026-11-18',
    };
    mockState.incubatorBatches.push(batch);
    mockState.valuationItems.push({
      id: 6,
      category: 'cash',
      name: 'مخزون بيض مخصب قيد التحضين بالفقاسة (71 بيضة)',
      quantity: 71,
      unitValue: 3.5,
      totalValue: 248.5,
      notes: 'دفعة F2611-01 (63 شراء خارجي + 8 من المزرعة)',
    });

    const preSync = getBatchFlockSyncStatus(
      { ...batch, hatchedChicks: 45, status: 'hatched' },
      mockState.flockGroups,
      mockState.flockMovements,
      mockState.rearingBatches
    );
    expect(preSync.needsFlockSync).toBe(true);

    const res = await saveIncubatorHatchResult(batch, {
      hatchedChicks: 45,
      spoiledEggs: 26,
      syncToFlockAndRearing: true,
    });

    expect(res.overallHatchRate).toBe(63.4);
    expect(res.updatedBatch.status).toBe('transferred');
    expect(mockState.flockGroups).toHaveLength(1);
    expect(mockState.flockGroups[0]).toMatchObject({
      category: 'chicks',
      headCount: 45,
      femalesCount: 45,
      malesCount: 0,
      ageWeeks: 0,
    });
    expect(mockState.flockMovements).toHaveLength(1);
    expect(mockState.flockMovements[0]).toMatchObject({
      movementType: 'addition',
      totalCount: 45,
    });
    expect(mockState.rearingBatches).toHaveLength(1);
    expect(mockState.rearingBatches[0]).toMatchObject({
      incubatorBatchId: 2,
      initialChickCount: 45,
      currentHealthyCount: 45,
      currentAgeWeeks: 0,
      status: 'rearing',
    });
    expect(mockState.valuationItems[0].category).toBe('livestock');
    expect(mockState.valuationItems[0].quantity).toBe(45);

    // التحقق من حالة المزامنة ومنع التكرار
    const postSync = getBatchFlockSyncStatus(
      res.updatedBatch,
      mockState.flockGroups,
      mockState.flockMovements,
      mockState.rearingBatches
    );
    expect(postSync.syncedToFlock).toBe(true);
    expect(postSync.syncedToRearing).toBe(true);
    expect(postSync.needsFlockSync).toBe(false);

    const repeatRes = await syncIncubatorBatchToFlockAndRearing(res.updatedBatch, {
      createRearing: true,
    });
    expect(repeatRes.alreadyInFlock).toBe(true);
    expect(repeatRes.alreadyInRearing).toBe(true);
    expect(repeatRes.addedChicks).toBe(0);
    expect(mockState.flockGroups).toHaveLength(1);
    expect(mockState.rearingBatches).toHaveLength(1);
  });

  it('يدعم تعدد مصادر البيض ويحسب المجموع الكلي للبيض والتكلفة وتصنيف المصدر تلقائياً', () => {
    const sum = summarizeEggSources([
      { sourceType: 'external', sourceName: 'مورد أول', eggCount: 505, eggCost: 2000 },
      { sourceType: 'external', sourceName: 'مورد ثانٍ', eggCount: 73, eggCost: 255.5 },
    ]);

    expect(sum.eggCount).toBe(578);
    expect(sum.eggCost).toBe(2255.5);
    expect(sum.eggSource).toBe('mixed');
    expect(
      formatEggSourcesDisplay({ eggSource: sum.eggSource, eggSources: sum.normalizedSources })
    ).toBe('مورد أول (505) + مورد ثانٍ (73)');

    const single = normalizeEggSourcesForForm({
      eggCount: 50,
      eggSource: 'internal',
      eggCost: 0,
    });
    expect(single).toEqual([
      { sourceType: 'internal', sourceName: 'إنتاج المزرعة', eggCount: 50, eggCost: 0 },
    ]);
  });
});
