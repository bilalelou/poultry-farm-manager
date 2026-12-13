import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  Expense,
  FlockGroup,
  IncubatorBatch,
  RearingBatch,
  VaccinationRecord,
} from '../types';
import { DEFAULT_VACCINATION_SCHEDULE } from '../types';

const mockStore = {
  vaccinations: [] as VaccinationRecord[],
  expenses: [] as Expense[],
};

vi.mock('../db', () => ({
  db: {
    vaccinationRecords: {
      add: vi.fn(async (item: VaccinationRecord) => {
        const id = mockStore.vaccinations.length + 1;
        mockStore.vaccinations.push({ ...item, id });
        return id;
      }),
      update: vi.fn(async (id: number, patch: Partial<VaccinationRecord>) => {
        const idx = mockStore.vaccinations.findIndex(v => v.id === id);
        if (idx >= 0) {
          mockStore.vaccinations[idx] = { ...mockStore.vaccinations[idx], ...patch };
        }
      }),
      delete: vi.fn(async (id: number) => {
        mockStore.vaccinations = mockStore.vaccinations.filter(v => v.id !== id);
      }),
    },
    expenses: {
      add: vi.fn(async (item: Expense) => {
        const id = mockStore.expenses.length + 1;
        mockStore.expenses.push({ ...item, id });
        return id;
      }),
    },
  },
}));

import {
  buildVaccinationScheduleView,
  deleteVaccinationRecord,
  getCompletedScheduleMap,
  markScheduleMilestoneStatus,
  recordVaccinationOrTreatment,
  resolveLinkedVaccinationTargets,
  updateVaccinationRecordEntry,
} from '../vaccination-helpers';

describe('vaccination-helpers — نظام التلقيحات والعلاجات', () => {
  beforeEach(() => {
    mockStore.vaccinations = [];
    mockStore.expenses = [];
  });

  it('يبني خريطة الأسابيع الملقحة فعلياً للدفعة ويتجاهل العلاجات والسجلات المجدولة فقط', () => {
    const records: VaccinationRecord[] = [
      {
        id: 1,
        date: '2026-11-28',
        recordType: 'vaccination',
        rearingBatchId: 10,
        targetName: 'ATK-2611',
        weekNumber: 18,
        vaccineName: 'التهاب الشعب الهوائية',
        cost: 35,
        status: 'completed',
      },
      {
        id: 2,
        date: '2026-12-01',
        recordType: 'vaccination',
        rearingBatchId: 10,
        targetName: 'ATK-2611',
        weekNumber: 16,
        vaccineName: 'نيوكاسل زيتي',
        cost: 0,
        status: 'scheduled',
      },
      {
        id: 3,
        date: '2026-11-28',
        recordType: 'treatment',
        rearingBatchId: 10,
        targetName: 'ATK-2611',
        weekNumber: 16,
        vaccineName: 'فيتامينات AD3E',
        cost: 20,
        status: 'completed',
      },
      {
        id: 4,
        date: '2026-11-20',
        recordType: 'vaccination',
        rearingBatchId: 99,
        targetName: 'أخرى',
        weekNumber: 8,
        vaccineName: 'نيوكاسل',
        cost: 15,
        status: 'completed',
      },
    ];

    const map = getCompletedScheduleMap(records, 10);
    expect(map.has(18)).toBe(true);
    expect(map.get(18)?.id).toBe(1);
    expect(map.has(16)).toBe(false);
    expect(map.has(8)).toBe(false);
  });

  it('يسجل التلقيح أو العلاج ويضيفه اختيارياً إلى سجل المصاريف بالتصنيف الصحيح', async () => {
    const id1 = await recordVaccinationOrTreatment(
      {
        date: '2026-11-28',
        recordType: 'vaccination',
        rearingBatchId: 7,
        targetName: 'ATK-2611',
        weekNumber: 18,
        vaccineName: 'التهاب الشعب الهوائية',
        cost: 45,
        status: 'completed',
      },
      true
    );

    const id2 = await recordVaccinationOrTreatment(
      {
        date: '2026-11-28',
        recordType: 'treatment',
        flockGroupId: 2,
        targetName: 'القطيع البياض',
        vaccineName: 'فيتامينات + أملاح معدنية',
        cost: 60,
        status: 'completed',
      },
      false
    );

    expect(id1).toBe(1);
    expect(id2).toBe(2);
    expect(mockStore.vaccinations).toHaveLength(2);
    // فقط الأول طُلب تسجيله في المصاريف
    expect(mockStore.expenses).toHaveLength(1);
    expect(mockStore.expenses[0]).toMatchObject({
      category: 'vaccination',
      scope: 'batch',
      batchId: 7,
      batchType: 'rearing',
      total: 45,
    });

    await deleteVaccinationRecord(id2);
    expect(mockStore.vaccinations).toHaveLength(1);
  });

  it('يربط التفقيسة بدفعة التربية ومجموعة القطيع العام من أي نقطة دخول', () => {
    const inc: IncubatorBatch = {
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
    };
    const rear: RearingBatch = {
      id: 3,
      batchCode: 'T261209-12',
      incubatorBatchId: 2,
      startDate: '2026-12-09',
      initialChickCount: 67,
      initialCostPerChick: 4.49,
      currentHealthyCount: 67,
      currentAgeWeeks: 0,
      ageReferenceDate: '2026-12-09',
      status: 'rearing',
      createdAt: '2026-12-09',
    };
    const flock: FlockGroup = {
      id: 4,
      name: 'كتاكيت فقاسة F2611-01',
      category: 'chicks',
      breed: 'بلدي خليط',
      headCount: 67,
      malesCount: 0,
      femalesCount: 67,
      ageWeeks: 0,
      ageReferenceDate: '2026-12-09',
      notes: 'ناتجة عن دفعة الفقاسة F2611-01',
      healthStatus: 'ممتازة',
    };

    const fromInc = resolveLinkedVaccinationTargets(
      { incubatorBatch: inc },
      { incubatorBatches: [inc], rearingBatches: [rear], flockGroups: [flock] }
    );
    expect(fromInc.rearingBatchId).toBe(3);
    expect(fromInc.flockGroupId).toBe(4);
    expect(fromInc.anchorDate).toBe('2026-12-09');

    const fromFlock = resolveLinkedVaccinationTargets(
      { flockGroup: flock },
      { incubatorBatches: [inc], rearingBatches: [rear], flockGroups: [flock] }
    );
    expect(fromFlock.rearingBatchId).toBe(3);
    expect(fromFlock.incubatorBatch?.batchCode).toBe('F2611-01');
  });

  it('يبني جدول التلقيحات بالتواريخ المجدولة (أيام 5 و10 و15 و21) ويدعم تأكيد «تم» دون تداخل', async () => {
    const idDay1 = await markScheduleMilestoneStatus({
      item: DEFAULT_VACCINATION_SCHEDULE[0], // اليوم 1 (الفقس)
      status: 'completed',
      date: '2026-12-09',
      flockGroupId: 4,
      rearingBatchId: 3,
      targetName: 'كتاكيت فقاسة F2611-01',
      cost: 320,
    });

    await markScheduleMilestoneStatus({
      item: DEFAULT_VACCINATION_SCHEDULE[1], // اليوم 5
      status: 'skipped',
      date: '2026-12-10',
      flockGroupId: 4,
      rearingBatchId: 3,
      targetName: 'كتاكيت فقاسة F2611-01',
    });

    await markScheduleMilestoneStatus({
      item: DEFAULT_VACCINATION_SCHEDULE[2], // اليوم 10 (weekNumber: 2)
      status: 'completed',
      date: '2026-12-19',
      flockGroupId: 4,
      rearingBatchId: 3,
      targetName: 'كتاكيت فقاسة F2611-01',
    });

    await updateVaccinationRecordEntry(idDay1, { date: '2026-12-10' });

    const view = buildVaccinationScheduleView(mockStore.vaccinations, {
      rearingBatchId: 3,
      flockGroupId: 4,
      anchorDate: '2026-12-09',
      liveAgeWeeks: 0,
      today: '2026-12-10',
    });

    expect(view.total).toBe(12);
    expect(view.completedCount).toBe(2);
    expect(view.skippedCount).toBe(1);
    expect(view.rows[0].scheduledDate).toBe('2026-12-09');
    expect(view.rows[0].state).toBe('completed');
    expect(view.rows[0].record?.date).toBe('2026-12-10');
    expect(view.rows[1].scheduledDate).toBe('2026-12-14');
    expect(view.rows[1].state).toBe('skipped');
    expect(view.rows[2].scheduledDate).toBe('2026-12-19');
    expect(view.rows[2].state).toBe('completed');
    // تأكد أن اليوم 15 (weekNumber: 2 أيضاً) لا يتأثر بتأكيد اليوم 10
    expect(view.rows[3].scheduledDate).toBe('2026-12-24');
    expect(view.rows[3].state).toBe('scheduled');
    expect(view.rows[4].scheduledDate).toBe('2026-12-30');
    expect(view.rows[4].state).toBe('scheduled');
  });
});
