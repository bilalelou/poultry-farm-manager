import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  DailyProduction,
  FeedMovement,
  FlockGroup,
  IncubatorBatch,
  RearingBatch,
  RearingWeeklyLog,
  Settings,
  VaccinationRecord,
} from '../types';

const mockData = {
  settings: {
    incubatorCapacity: 605,
    feedPrices: { starter: 5.5, grower: 5.0, preLayer: 5.0, layer: 5.0 },
    dailyFeedConsumption: { starter: 25, grower: 65, preLayer: 90, layer: 110 },
    sellingPrices: { egg: 2.0, tray: 60, fertilizedEgg: 3.5, chick: 7.0, culledHen: 40, maleBroiler: 30, manure: 15 },
    marketReadyHenPrice: 75,
    targetRates: { fertility: 85, hatch: 80, production: 75, maxMortality: 5 },
    housingDensity: 6,
    incubatorElectricityCost: 60,
    incubatorCleaningCost: 20,
    currency: 'MAD',
    currencySymbol: 'د.م',
  } as Settings,
  incubatorBatches: [] as IncubatorBatch[],
  rearingBatches: [] as RearingBatch[],
  dailyProduction: [] as DailyProduction[],
  rearingWeeklyLogs: [] as RearingWeeklyLog[],
  feedMovements: [] as FeedMovement[],
  flockGroups: [] as FlockGroup[],
  vaccinationRecords: [] as VaccinationRecord[],
  autoTransferred: [] as string[],
};

vi.mock('../db', () => ({
  getSettings: vi.fn(async () => mockData.settings),
  db: {
    incubatorBatches: { toArray: vi.fn(async () => mockData.incubatorBatches) },
    rearingBatches: { toArray: vi.fn(async () => mockData.rearingBatches) },
    dailyProduction: { toArray: vi.fn(async () => mockData.dailyProduction) },
    rearingWeeklyLogs: { toArray: vi.fn(async () => mockData.rearingWeeklyLogs) },
    feedMovements: { toArray: vi.fn(async () => mockData.feedMovements) },
    flockGroups: { toArray: vi.fn(async () => mockData.flockGroups) },
    vaccinationRecords: { toArray: vi.fn(async () => mockData.vaccinationRecords) },
  },
}));

vi.mock('../transfer-helpers', () => ({
  checkAndRunAutoTransfers: vi.fn(async () => mockData.autoTransferred),
}));

import { computeFarmAlerts } from '../alerts-engine';

describe('alerts-engine — محرك التنبيهات الذكية', () => {
  beforeEach(() => {
    mockData.incubatorBatches = [];
    mockData.rearingBatches = [];
    mockData.dailyProduction = [];
    mockData.rearingWeeklyLogs = [];
    mockData.feedMovements = [];
    mockData.flockGroups = [];
    mockData.vaccinationRecords = [];
    mockData.autoTransferred = [];
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('يُطلق تنبيهات الفقاسة (اليوم 7 فحص ضوئي، اليوم 18 إيقاف التقليب) وتذكير الإنتاج اليومي وانخفاض العلف', async () => {
    vi.stubGlobal('window', {});
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-28T10:00:00Z'));

    mockData.incubatorBatches = [
      {
        id: 1,
        batchCode: 'F2611-D7',
        startDate: '2026-11-22', // اليوم 7 من 21 في 2026-11-28
        eggCount: 71,
        eggSource: 'external',
        eggCost: 220,
        electricityCost: 60,
        cleaningCost: 20,
        status: 'incubating',
        createdAt: '2026-11-22',
      },
      {
        id: 2,
        batchCode: 'F2611-D18',
        startDate: '2026-11-11', // اليوم 18 في 2026-11-28
        eggCount: 100,
        fertilizedCount: 85,
        eggSource: 'internal',
        eggCost: 150,
        electricityCost: 60,
        cleaningCost: 20,
        status: 'incubating',
        createdAt: '2026-11-11',
      },
    ];

    // مخزون علف منخفض جداً (8 كغ)
    mockData.feedMovements = [
      { date: '2026-11-20', movementType: 'purchase', feedType: 'layer', quantityKg: 8, cost: 40 },
    ];

    const alerts = await computeFarmAlerts();

    expect(alerts.some((a) => a.id === 'inc-candling-1' && a.category === 'incubator')).toBe(true);
    expect(alerts.some((a) => a.id === 'inc-day18-2' && a.type === 'danger')).toBe(true);
    expect(alerts.some((a) => a.category === 'production')).toBe(true);
    expect(alerts.some((a) => a.category === 'feed' && a.type === 'danger')).toBe(true);
  });

  it('يُطلق تنبيهات التربية (الأسبوع 18 قيد الاقتراب، اللقاح، النفوق المرتفع، والنقل التلقائي)', async () => {
    vi.stubGlobal('window', {});
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-28T10:00:00Z'));

    mockData.autoTransferred = ['ATK-OLD'];
    mockData.dailyProduction = [
      {
        id: 1,
        date: '2026-11-28',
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
    mockData.feedMovements = [
      { date: '2026-11-20', movementType: 'purchase', feedType: 'layer', quantityKg: 500, cost: 2500 },
    ];
    mockData.rearingBatches = [
      {
        id: 10,
        batchCode: 'ATK-2611',
        startDate: '2026-07-24',
        initialChickCount: 25,
        initialCostPerChick: 15,
        currentHealthyCount: 20,
        mortalityCount: 5, // 20% > 5% الحد الأقصى
        malesCount: 2,
        currentAgeWeeks: 18,
        ageReferenceDate: '2026-11-27',
        status: 'rearing',
        createdAt: '2026-11-01',
      },
    ];

    const alerts = await computeFarmAlerts();

    expect(alerts.some((a) => a.id.startsWith('rear-autotrans-ATK-OLD'))).toBe(true);
    expect(alerts.some((a) => a.id === 'rear-soon-10')).toBe(true);
    // الأسبوع 18 يطابق لقاح التهاب الشعب الهوائية في DEFAULT_VACCINATION_SCHEDULE
    expect(alerts.some((a) => a.id === 'rear-vax-10-w18' && a.category === 'vaccination')).toBe(true);
    expect(alerts.some((a) => a.id === 'rear-mort-10' && a.type === 'danger')).toBe(true);
  });

  it('يُزيل تذكير اللقاح بمجرد تأكيده في vaccinationRecords ويُطلق تنبيهاً للجرعات المجدولة في موعدها', async () => {
    vi.stubGlobal('window', {});
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-28T10:00:00Z'));

    mockData.dailyProduction = [
      {
        id: 1,
        date: '2026-11-28',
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
    mockData.feedMovements = [
      { date: '2026-11-20', movementType: 'purchase', feedType: 'layer', quantityKg: 500, cost: 2500 },
    ];
    mockData.rearingBatches = [
      {
        id: 10,
        batchCode: 'ATK-2611',
        startDate: '2026-07-24',
        initialChickCount: 25,
        initialCostPerChick: 15,
        currentHealthyCount: 25,
        mortalityCount: 0,
        malesCount: 2,
        currentAgeWeeks: 18,
        ageReferenceDate: '2026-11-27',
        status: 'rearing',
        createdAt: '2026-11-01',
      },
    ];
    mockData.vaccinationRecords = [
      {
        id: 1,
        date: '2026-11-28',
        recordType: 'vaccination',
        rearingBatchId: 10,
        targetName: 'ATK-2611',
        weekNumber: 18,
        vaccineName: 'التهاب الشعب الهوائية (ما قبل البيض)',
        cost: 40,
        status: 'completed',
      },
      {
        id: 2,
        date: '2026-11-28',
        recordType: 'treatment',
        flockGroupId: 1,
        targetName: 'القطيع البياض الرئيسي',
        vaccineName: 'فيتامينات داعم شهري',
        cost: 0,
        status: 'scheduled',
      },
    ];

    const alerts = await computeFarmAlerts();

    expect(alerts.some((a) => a.id === 'rear-vax-10-w18')).toBe(false);
    expect(alerts.some((a) => a.id === 'vax-due-2-2026-11-28' && a.type === 'warning')).toBe(true);
  });

  it('يزيل تنبيه التلقيح عن دفعة التربية عندما يُسجل الإجراء عبر مجموعة القطيع العام المرتبطة', async () => {
    vi.stubGlobal('window', {});
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T10:00:00Z'));

    mockData.dailyProduction = [
      {
        id: 1,
        date: '2026-12-10',
        activeHenCount: 10,
        dailyMortality: 0,
        totalEggsCollected: 5,
        brokenEggs: 0,
        incubatorEggs: 0,
        personalUse: 0,
        netSaleableEggs: 5,
        productionRate: 50,
      },
    ];
    mockData.feedMovements = [
      { date: '2026-12-09', movementType: 'purchase', feedType: 'starter', quantityKg: 10, cost: 55 },
      { date: '2026-12-07', movementType: 'purchase', feedType: 'layer', quantityKg: 500, cost: 2500 },
    ];
    mockData.incubatorBatches = [
      {
        id: 2,
        batchCode: 'F2611-01',
        startDate: '2026-11-18',
        eggCount: 71,
        eggSource: 'external',
        eggCost: 220.5,
        electricityCost: 60,
        cleaningCost: 20,
        hatchedChicks: 67,
        status: 'transferred',
        linkedRearingBatchId: 3,
        createdAt: '2026-11-18',
      },
    ];
    mockData.rearingBatches = [
      {
        id: 3,
        batchCode: 'T261209-12',
        incubatorBatchId: 2,
        startDate: '2026-12-09',
        initialChickCount: 67,
        initialCostPerChick: 4.49,
        currentHealthyCount: 67,
        mortalityCount: 0,
        currentAgeWeeks: 0,
        ageReferenceDate: '2026-12-09',
        status: 'rearing',
        createdAt: '2026-12-09',
      },
    ];
    mockData.flockGroups = [
      {
        id: 4,
        name: 'كتاكيت فقاسة F2611-01',
        category: 'chicks',
        breed: 'بلدي خليط',
        headCount: 67,
        malesCount: 0,
        femalesCount: 67,
        ageWeeks: 0,
        ageReferenceDate: '2026-12-09',
        healthStatus: 'ممتازة',
      },
    ];
    mockData.vaccinationRecords = [
      {
        id: 10,
        date: '2026-12-09',
        recordType: 'vaccination',
        flockGroupId: 4,
        targetName: 'كتاكيت فقاسة F2611-01',
        weekNumber: 0,
        vaccineName: 'استقبال الكتاكيت',
        cost: 0,
        status: 'completed',
      },
    ];

    const alerts = await computeFarmAlerts();
    expect(alerts.some((a) => a.id === 'rear-vax-3-w0')).toBe(false);
    expect(alerts.some((a) => a.id === 'rear-vax-3-w1' && a.type === 'info')).toBe(true);
  });
});
