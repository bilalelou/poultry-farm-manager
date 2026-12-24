// ============================================================
// دوال مساعدة لتسجيل وتتبع التلقيحات والعلاجات وربطها بالفقاسة والتربية والقطيع العام
// ============================================================

import { db } from './db';
import {
  DEFAULT_VACCINATION_SCHEDULE,
  type FlockGroup,
  type IncubatorBatch,
  type RearingBatch,
  type VaccinationRecord,
  type VaccinationSchedule,
  type VaccinationStatus,
} from './types';
import { addDays, getDynamicAgeWeeks, todayISO } from './utils';

export interface LinkedVaccinationTargets {
  rearingBatch?: RearingBatch;
  flockGroup?: FlockGroup;
  incubatorBatch?: IncubatorBatch;
  rearingBatchId?: number;
  flockGroupId?: number;
  displayTargetName: string;
  anchorDate: string;
  liveAgeWeeks: number;
}

export interface ScheduleMilestoneRow {
  item: VaccinationSchedule;
  scheduledDate: string;
  daysDeltaFromToday: number;
  record?: VaccinationRecord;
  state: 'completed' | 'skipped' | 'due' | 'upcoming' | 'scheduled';
}

export interface ScheduleProgressSummary {
  total: number;
  completedCount: number;
  skippedCount: number;
  dueCount: number;
  completionPercent: number;
  rows: ScheduleMilestoneRow[];
}

function normalizeText(raw: string | null | undefined): string {
  return (raw || '').trim();
}

function textIncludesCode(text: string | null | undefined, code: string | null | undefined): boolean {
  const c = normalizeText(code);
  if (!c) return false;
  return normalizeText(text).includes(c);
}

/**
 * استرجاع روابط الكيان عبر الفقاسة ودفعة التربية والقطيع العام لتوحيد سجلات التلقيح
 */
export function resolveLinkedVaccinationTargets(
  source: {
    incubatorBatch?: IncubatorBatch;
    rearingBatch?: RearingBatch;
    flockGroup?: FlockGroup;
  },
  all: {
    incubatorBatches?: IncubatorBatch[];
    rearingBatches?: RearingBatch[];
    flockGroups?: FlockGroup[];
  }
): LinkedVaccinationTargets {
  const incList = all.incubatorBatches || [];
  const rearList = all.rearingBatches || [];
  const flockList = all.flockGroups || [];

  let incubatorBatch = source.incubatorBatch;
  let rearingBatch = source.rearingBatch;
  let flockGroup = source.flockGroup;

  if (incubatorBatch && !rearingBatch) {
    rearingBatch = rearList.find(
      (r) =>
        (incubatorBatch!.linkedRearingBatchId != null &&
          r.id === incubatorBatch!.linkedRearingBatchId) ||
        (incubatorBatch!.id != null && r.incubatorBatchId === incubatorBatch!.id)
    );
  }

  if (rearingBatch && !incubatorBatch && rearingBatch.incubatorBatchId != null) {
    incubatorBatch = incList.find((inc) => inc.id === rearingBatch!.incubatorBatchId);
  }

  if (flockGroup && !incubatorBatch) {
    incubatorBatch = incList.find(
      (inc) =>
        textIncludesCode(flockGroup!.name, inc.batchCode) ||
        textIncludesCode(flockGroup!.notes, inc.batchCode)
    );
    if (incubatorBatch && !rearingBatch) {
      rearingBatch = rearList.find(
        (r) =>
          (incubatorBatch!.linkedRearingBatchId != null &&
            r.id === incubatorBatch!.linkedRearingBatchId) ||
          (incubatorBatch!.id != null && r.incubatorBatchId === incubatorBatch!.id)
      );
    }
  }

  if (flockGroup && !rearingBatch) {
    rearingBatch = rearList.find(
      (r) =>
        textIncludesCode(flockGroup!.name, r.batchCode) ||
        textIncludesCode(flockGroup!.notes, r.batchCode) ||
        textIncludesCode(r.notes, flockGroup!.name)
    );
  }

  if (!flockGroup && (incubatorBatch || rearingBatch)) {
    const incCode = incubatorBatch?.batchCode;
    const rearCode = rearingBatch?.batchCode;
    flockGroup = flockList.find(
      (g) =>
        (incCode && (textIncludesCode(g.name, incCode) || textIncludesCode(g.notes, incCode))) ||
        (rearCode && (textIncludesCode(g.name, rearCode) || textIncludesCode(g.notes, rearCode)))
    );
  }

  const rearingBatchId = rearingBatch?.id;
  const flockGroupId = flockGroup?.id;
  const displayTargetName =
    flockGroup?.name || rearingBatch?.batchCode || incubatorBatch?.batchCode || 'القطيع';

  let anchorDate = rearingBatch?.startDate || flockGroup?.ageReferenceDate || todayISO();
  let liveAgeWeeks = 0;

  if (rearingBatch) {
    liveAgeWeeks = getDynamicAgeWeeks(
      rearingBatch.currentAgeWeeks,
      rearingBatch.ageReferenceDate || rearingBatch.createdAt,
      rearingBatch.startDate
    );
    const baseAge = rearingBatch.currentAgeWeeks ?? 0;
    const refDate = (rearingBatch.ageReferenceDate || rearingBatch.startDate).slice(0, 10);
    anchorDate = addDays(refDate, -baseAge * 7);
  } else if (flockGroup) {
    liveAgeWeeks = getDynamicAgeWeeks(
      flockGroup.ageWeeks,
      flockGroup.ageReferenceDate || flockGroup.createdAt
    );
    const refDate = (
      flockGroup.ageReferenceDate ||
      flockGroup.createdAt ||
      todayISO()
    ).slice(0, 10);
    anchorDate = addDays(refDate, -(flockGroup.ageWeeks ?? 0) * 7);
  }

  return {
    rearingBatch,
    flockGroup,
    incubatorBatch,
    rearingBatchId,
    flockGroupId,
    displayTargetName,
    anchorDate,
    liveAgeWeeks,
  };
}

/**
 * استخراج السجلات المرتبطة بدفعة تربية أو مجموعة قطيع معاً (دون تكرار)
 */
export function filterMatchingVaccinationRecords(
  records: VaccinationRecord[],
  filter: number | { rearingBatchId?: number; flockGroupId?: number }
): VaccinationRecord[] {
  const rearingBatchId = typeof filter === 'number' ? filter : filter.rearingBatchId;
  const flockGroupId = typeof filter === 'number' ? undefined : filter.flockGroupId;

  if (rearingBatchId === undefined && flockGroupId === undefined) {
    return records;
  }

  return records.filter((r) => {
    const matchRear = rearingBatchId !== undefined && r.rearingBatchId === rearingBatchId;
    const matchFlock = flockGroupId !== undefined && r.flockGroupId === flockGroupId;
    return matchRear || matchFlock;
  });
}

/**
 * استرجاع خريطة الأسابيع الملقحة فعلياً للدفعة أو المجموعة (أسبوع -> أحدث سجل مكتمل)
 */
export function getCompletedScheduleMap(
  records: VaccinationRecord[],
  target?: number | { rearingBatchId?: number; flockGroupId?: number }
): Map<number, VaccinationRecord> {
  const filtered = target !== undefined ? filterMatchingVaccinationRecords(records, target) : records;
  const map = new Map<number, VaccinationRecord>();
  for (const r of filtered) {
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
 * استرجاع خريطة حالة كل أسبوع في الجدول (completed أو skipped) للدفعة أو المجموعة
 */
export function getScheduleRecordMap(
  records: VaccinationRecord[],
  target?: number | { rearingBatchId?: number; flockGroupId?: number }
): Map<number, VaccinationRecord> {
  const filtered = target !== undefined ? filterMatchingVaccinationRecords(records, target) : records;
  const map = new Map<number, VaccinationRecord>();
  for (const r of filtered) {
    if (r.recordType !== 'vaccination') continue;
    if (r.status !== 'completed' && r.status !== 'skipped') continue;
    if (typeof r.weekNumber !== 'number') continue;

    const existing = map.get(r.weekNumber);
    if (!existing || r.date >= existing.date) {
      map.set(r.weekNumber, r);
    }
  }
  return map;
}

/**
 * مفتاح فريد لتمييز كل مرحلة في جدول التحصينات (حتى لو تقاسمت جرعتان نفس الأسبوع مثل اليوم 10 و15)
 */
export function getMilestoneKey(item: VaccinationSchedule): string {
  return `${item.weekNumber}:${item.dayOffset ?? item.weekNumber * 7}`;
}

/**
 * مطابقة سجل التنفيذ (مكتمل أو متخطّى) مع بند محدد في الجدول دون تداخل بين الجرعات المتقاربة
 */
export function findScheduleMilestoneRecord(
  filteredRecords: VaccinationRecord[],
  item: VaccinationSchedule,
  schedule: VaccinationSchedule[]
): VaccinationRecord | undefined {
  const candidates = filteredRecords.filter(
    (r) =>
      r.recordType === 'vaccination' &&
      (r.status === 'completed' || r.status === 'skipped')
  );

  // مطابقة دقيقة باسم اللقاح/الدواء أولاً (تميّز بين اليوم 10 واليوم 15 في نفس الأسبوع)
  let bestByName: VaccinationRecord | undefined;
  for (const r of candidates) {
    if (r.vaccineName === item.vaccineName) {
      if (!bestByName || r.date >= bestByName.date) {
        bestByName = r;
      }
    }
  }
  if (bestByName) return bestByName;

  // بديل متوافق للخلف عند وجود بند واحد فقط في ذلك الأسبوع (مثل السجلات القديمة)
  const sameWeekItemsCount = schedule.filter((s) => s.weekNumber === item.weekNumber).length;
  if (sameWeekItemsCount !== 1) return undefined;

  let bestByWeek: VaccinationRecord | undefined;
  for (const r of candidates) {
    if (r.weekNumber === item.weekNumber) {
      if (!bestByWeek || r.date >= bestByWeek.date) {
        bestByWeek = r;
      }
    }
  }
  return bestByWeek;
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const fromMs = new Date(`${fromIso.slice(0, 10)}T00:00:00Z`).getTime();
  const toMs = new Date(`${toIso.slice(0, 10)}T00:00:00Z`).getTime();
  if (isNaN(fromMs) || isNaN(toMs)) return 0;
  return Math.round((toMs - fromMs) / 86_400_000);
}

/**
 * بناء جدول التحصينات الكامل بالتاريخ المجدول وحالة الإنجاز والربط المشترك
 */
export function buildVaccinationScheduleView(
  records: VaccinationRecord[],
  options: {
    rearingBatchId?: number;
    flockGroupId?: number;
    anchorDate: string;
    liveAgeWeeks: number;
    today?: string;
    schedule?: VaccinationSchedule[];
  }
): ScheduleProgressSummary {
  const schedule = options.schedule || DEFAULT_VACCINATION_SCHEDULE;
  const today = options.today || todayISO();
  const matchingRecords = filterMatchingVaccinationRecords(records, {
    rearingBatchId: options.rearingBatchId,
    flockGroupId: options.flockGroupId,
  });

  let completedCount = 0;
  let skippedCount = 0;
  let dueCount = 0;

  const rows: ScheduleMilestoneRow[] = schedule.map((item) => {
    const dayOffset = item.dayOffset ?? item.weekNumber * 7;
    const scheduledDate = addDays(options.anchorDate.slice(0, 10), dayOffset);
    const daysDeltaFromToday = diffDaysIso(today, scheduledDate);
    const rec = findScheduleMilestoneRecord(matchingRecords, item, schedule);

    const hasExactDayOffset = typeof item.dayOffset === 'number';
    const isDueNow = hasExactDayOffset
      ? daysDeltaFromToday <= 0
      : daysDeltaFromToday <= 0 || item.weekNumber <= options.liveAgeWeeks;
    const isUpcomingSoon = hasExactDayOffset
      ? daysDeltaFromToday > 0 && daysDeltaFromToday <= 7
      : daysDeltaFromToday <= 7 || item.weekNumber === options.liveAgeWeeks + 1;

    let state: ScheduleMilestoneRow['state'] = 'scheduled';
    if (rec?.status === 'completed') {
      state = 'completed';
      completedCount += 1;
    } else if (rec?.status === 'skipped') {
      state = 'skipped';
      skippedCount += 1;
    } else if (isDueNow) {
      state = 'due';
      dueCount += 1;
    } else if (isUpcomingSoon) {
      state = 'upcoming';
    }

    return {
      item,
      scheduledDate,
      daysDeltaFromToday,
      record: rec,
      state,
    };
  });

  const total = schedule.length;
  const completionPercent = total > 0 ? Math.round((completedCount / total) * 100) : 0;

  return {
    total,
    completedCount,
    skippedCount,
    dueCount,
    completionPercent,
    rows,
  };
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
 * تأكيد أو تخطي جرعة في الجدول بنقرة واحدة مع ربطها بالتربية والقطيع العام معاً
 */
export async function markScheduleMilestoneStatus(params: {
  item: VaccinationSchedule;
  status: VaccinationStatus;
  date?: string;
  rearingBatchId?: number;
  flockGroupId?: number;
  targetName: string;
  cost?: number;
  notes?: string;
  alsoLogExpense?: boolean;
}): Promise<number> {
  return recordVaccinationOrTreatment(
    {
      date: params.date || todayISO(),
      recordType: 'vaccination',
      rearingBatchId: params.rearingBatchId,
      flockGroupId: params.flockGroupId,
      targetName: params.targetName,
      weekNumber: params.item.weekNumber,
      vaccineName: params.item.vaccineName,
      vaccineType: params.item.vaccineType,
      method: params.item.method,
      cost: Math.max(0, Number(params.cost) || 0),
      status: params.status,
      notes: params.notes,
    },
    Boolean(params.alsoLogExpense && params.status === 'completed' && (params.cost || 0) > 0)
  );
}

/**
 * تحديث بيانات سجل تلقيح أو علاج موجود (بما فيها التكلفة والحالة والتاريخ والجرعة والملاحظات)
 */
export async function updateVaccinationRecordEntry(
  id: number,
  updates: Partial<
    Pick<
      VaccinationRecord,
      | 'date'
      | 'recordType'
      | 'flockGroupId'
      | 'targetName'
      | 'vaccineName'
      | 'vaccineType'
      | 'method'
      | 'status'
      | 'cost'
      | 'dose'
      | 'nextDueDate'
      | 'notes'
    >
  >
): Promise<void> {
  await db.vaccinationRecords.update(id, updates);
}

/**
 * حذف سجل تلقيح أو علاج
 */
export async function deleteVaccinationRecord(id: number): Promise<void> {
  await db.vaccinationRecords.delete(id);
}
