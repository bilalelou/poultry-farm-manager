import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Expense, VaccinationRecord } from '../types';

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
  deleteVaccinationRecord,
  getCompletedScheduleMap,
  recordVaccinationOrTreatment,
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
});
