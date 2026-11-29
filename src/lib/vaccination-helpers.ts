// ============================================================
// دوال مساعدة لتسجيل وتتبع التلقيحات والعلاجات وربطها بالمصاريف
// ============================================================

import { db } from './db';
import type { VaccinationRecord } from './types';

/**
 * استرجاع خريطة الأسابيع الملقحة فعلياً لدفعة تربية معينة (أسبوع -> أحدث سجل مكتمل)
 */
export function getCompletedScheduleMap(
  records: VaccinationRecord[],
  rearingBatchId?: number
): Map<number, VaccinationRecord> {
  const map = new Map<number, VaccinationRecord>();
  for (const r of records) {
    if (rearingBatchId !== undefined && r.rearingBatchId !== rearingBatchId) continue;
    if (r.recordType !== 'vaccination' || r.status !== 'completed') continue;
    if (typeof r.weekNumber !== 'number') continue;

    const existing = map.get(r.weekNumber);
    if (!existing || r.date >= existing.date) {
      map.set(r.weekNumber, r);
    }
  }
  return map;
}

/**
 * حفظ سجل تلقيح أو علاج جديد مع خيار تسجيل تكلفته تلقائياً في جدول المصاريف
 */
export async function recordVaccinationOrTreatment(
  input: Omit<VaccinationRecord, 'id' | 'createdAt'>,
  alsoLogExpense: boolean = false
): Promise<number> {
  const recordId = await db.vaccinationRecords.add(input);

  if (alsoLogExpense && input.cost > 0) {
    await db.expenses.add({
      date: input.date,
      scope: input.rearingBatchId ? 'batch' : 'general',
      batchId: input.rearingBatchId,
      batchType: input.rearingBatchId ? 'rearing' : undefined,
      type: 'operational',
      category: input.recordType === 'vaccination' ? 'vaccination' : 'medicine',
      description: `${input.recordType === 'vaccination' ? 'تلقيح' : 'علاج'}: ${input.vaccineName} (${input.targetName})`,
      quantity: 1,
      unitPrice: input.cost,
      total: input.cost,
      notes: input.notes || undefined,
    });
  }

  return recordId;
}

/**
 * حذف سجل تلقيح أو علاج
 */
export async function deleteVaccinationRecord(id: number): Promise<void> {
  await db.vaccinationRecords.delete(id);
}
