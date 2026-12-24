'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Card, Badge, ConfirmDialog } from '@/components/ui';
import VaccinationModal, { type VaccinationPreset } from '@/components/VaccinationModal';
import {
  buildVaccinationScheduleView,
  deleteVaccinationRecord,
  filterMatchingVaccinationRecords,
  getMilestoneKey,
  markScheduleMilestoneStatus,
  updateVaccinationRecordEntry,
} from '@/lib/vaccination-helpers';
import type { VaccinationRecord, VaccinationSchedule } from '@/lib/types';
import { VACCINATION_RECORD_TYPE_LABELS } from '@/lib/types';
import { cn, formatCurrency, formatDate, todayISO } from '@/lib/utils';
import {
  Calendar,
  Check,
  CheckCircle2,
  Edit3,
  Plus,
  SkipForward,
  Syringe,
  Trash2,
  X,
} from 'lucide-react';

interface VaccinationScheduleCardProps {
  title?: string;
  subtitle?: string;
  targetName: string;
  anchorDate: string;
  liveAgeWeeks: number;
  rearingBatchId?: number;
  flockGroupId?: number;
  rearingBatchCode?: string;
  flockGroupName?: string;
  incubatorBatchCode?: string;
  records: VaccinationRecord[];
  currencySymbol?: string;
  onChanged: () => Promise<void> | void;
}

export default function VaccinationScheduleCard({
  title = 'جدول التحصينات والتتبع الموحد',
  subtitle,
  targetName,
  anchorDate,
  liveAgeWeeks,
  rearingBatchId,
  flockGroupId,
  rearingBatchCode,
  flockGroupName,
  incubatorBatchCode,
  records,
  currencySymbol = 'د.م',
  onChanged,
}: VaccinationScheduleCardProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [editingDateId, setEditingDateId] = useState<number | null>(null);
  const [editingDateValue, setEditingDateValue] = useState('');
  const [savingDate, setSavingDate] = useState(false);
  const [editingCostId, setEditingCostId] = useState<number | null>(null);
  const [editingCostValue, setEditingCostValue] = useState('');
  const [savingCost, setSavingCost] = useState(false);
  const [vaxPreset, setVaxPreset] = useState<VaccinationPreset | null>(null);
  const [editingVax, setEditingVax] = useState<VaccinationRecord | null>(null);
  const [deleteVaxId, setDeleteVaxId] = useState<number | null>(null);

  const summary = buildVaccinationScheduleView(records, {
    rearingBatchId,
    flockGroupId,
    anchorDate,
    liveAgeWeeks,
  });

  const matchedRecords = filterMatchingVaccinationRecords(records, {
    rearingBatchId,
    flockGroupId,
  });
  const extraHealthRecords = matchedRecords.filter(
    (r) => r.recordType === 'treatment' || typeof r.weekNumber !== 'number'
  );

  async function handleQuickMark(item: VaccinationSchedule, status: 'completed' | 'skipped') {
    const key = getMilestoneKey(item);
    setBusyKey(key);
    try {
      await markScheduleMilestoneStatus({
        item,
        status,
        date: todayISO(),
        rearingBatchId,
        flockGroupId,
        targetName,
      });
      await onChanged();
    } finally {
      setBusyKey(null);
    }
  }

  function startDateEdit(rec: VaccinationRecord) {
    if (!rec.id) return;
    setEditingDateId(rec.id);
    setEditingDateValue(rec.date);
  }

  async function saveEditedDate(id: number) {
    if (!editingDateValue) return;
    setSavingDate(true);
    try {
      await updateVaccinationRecordEntry(id, { date: editingDateValue });
      setEditingDateId(null);
      await onChanged();
    } finally {
      setSavingDate(false);
    }
  }

  function startCostEdit(rec: VaccinationRecord) {
    if (!rec.id) return;
    setEditingCostId(rec.id);
    setEditingCostValue(String(rec.cost ?? 0));
  }

  async function saveEditedCost(id: number) {
    const parsed = Math.max(0, Number(editingCostValue) || 0);
    setSavingCost(true);
    try {
      await updateVaccinationRecordEntry(id, { cost: parsed });
      setEditingCostId(null);
      await onChanged();
    } finally {
      setSavingCost(false);
    }
  }

  async function confirmDelete() {
    if (deleteVaxId === null) return;
    await deleteVaccinationRecord(deleteVaxId);
    setDeleteVaxId(null);
    await onChanged();
  }

  function renderDeltaHint(deltaDays: number): string {
    if (deltaDays === 0) return 'الموعد اليوم';
    if (deltaDays < 0) {
      const d = Math.abs(deltaDays);
      return `متأخر بـ ${d} ${d === 1 ? 'يوم' : 'أيام'}`;
    }
    return `بعد ${deltaDays} ${deltaDays === 1 ? 'يوم' : 'أيام'}`;
  }

  return (
    <>
      <Card className="mb-6 overflow-hidden border-slate-200">
        {/* Card Header & Links */}
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-gradient-to-l from-blue-50/60 to-white space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-800 flex items-center gap-2 text-base sm:text-lg">
                <Syringe className="w-5 h-5 text-blue-600 shrink-0" />
                <span>{title}</span>
                <Badge color={summary.completedCount === summary.total ? 'green' : 'blue'}>
                  {summary.completedCount} / {summary.total} تم ({summary.completionPercent}%)
                </Badge>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {subtitle ||
                  'تتبع موحد بالتاريخ المجدول والتنفيذ الفعلي — كل تحديث يظهر تلقائياً في الفقاسة والتربية والقطيع العام'}
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                setVaxPreset({
                  recordType: 'treatment',
                  rearingBatchId,
                  flockGroupId,
                  targetName,
                })
              }
              className="flex items-center gap-1.5 px-3.5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition shadow-sm"
            >
              <Plus className="w-4 h-4" />
              تسجيل علاج / دواء أو لقاح إضافي
            </button>
          </div>

          {/* Progress Bar */}
          <div className="w-full bg-slate-200/80 rounded-full h-2">
            <div
              className="bg-emerald-500 h-2 rounded-full transition-all"
              style={{ width: `${summary.completionPercent}%` }}
            />
          </div>

          {/* Linked Entities Badges */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 font-medium">مرتبط بـ:</span>
            {incubatorBatchCode && (
              <Badge color="purple">🥚 فقاسة {incubatorBatchCode}</Badge>
            )}
            {rearingBatchId && rearingBatchCode && (
              <Link
                href={`/rearing/${rearingBatchId}`}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-semibold bg-amber-100 text-amber-800 hover:bg-amber-200 transition"
              >
                🐥 تربية {rearingBatchCode} ←
              </Link>
            )}
            {flockGroupId && flockGroupName && (
              <Link
                href="/flock"
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-semibold bg-emerald-100 text-emerald-800 hover:bg-emerald-200 transition"
              >
                🐓 القطيع العام: {flockGroupName} ←
              </Link>
            )}
            <span className="text-slate-400">
              • تاريخ الأساس: {formatDate(anchorDate)} (العمر الحالي: {liveAgeWeeks} أسبوع)
            </span>
          </div>
        </div>

        {/* Schedule Table */}
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>المرحلة / العمر</th>
                <th>اللقاح والإجراء</th>
                <th>التاريخ المجدول</th>
                <th>الحالة وتاريخ التنفيذ</th>
                <th>التكلفة</th>
                <th className="text-center">الإجراء</th>
              </tr>
            </thead>
            <tbody>
              {summary.rows.map((row) => {
                const { item, record, scheduledDate, daysDeltaFromToday, state } = row;
                const milestoneKey = getMilestoneKey(item);
                const isBusy = busyKey === milestoneKey;
                const isEditingDate = record?.id != null && editingDateId === record.id;

                return (
                  <tr
                    key={milestoneKey}
                    className={cn(
                      state === 'completed'
                        ? 'bg-emerald-50/40'
                        : state === 'skipped'
                          ? 'bg-slate-50/70 opacity-80'
                          : state === 'due'
                            ? 'bg-amber-50/70'
                            : state === 'upcoming'
                              ? 'bg-blue-50/50'
                              : ''
                    )}
                  >
                    <td className="font-bold whitespace-nowrap">
                      {item.stageLabel || `أسبوع ${item.weekNumber}`}
                    </td>

                    <td>
                      <p className="font-bold text-slate-800 text-sm">{item.vaccineName}</p>
                      <p className="text-[11px] text-slate-500">
                        {item.vaccineType} — {item.method}
                      </p>
                      {item.notes && (
                        <p className="text-[11px] text-slate-400 mt-0.5">{item.notes}</p>
                      )}
                    </td>

                    <td className="whitespace-nowrap">
                      <div className="flex items-center gap-1 text-xs font-medium text-slate-700">
                        <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{formatDate(scheduledDate)}</span>
                      </div>
                      {!record && (
                        <span
                          className={cn(
                            'text-[11px] font-semibold block mt-0.5',
                            daysDeltaFromToday <= 0 ? 'text-amber-700' : 'text-slate-400'
                          )}
                        >
                          {renderDeltaHint(daysDeltaFromToday)}
                        </span>
                      )}
                    </td>

                    <td>
                      {state === 'completed' && record ? (
                        <div className="space-y-1">
                          {isEditingDate ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="date"
                                value={editingDateValue}
                                onChange={(e) => setEditingDateValue(e.target.value)}
                                className="px-2 py-1 border border-blue-300 rounded text-xs bg-white"
                              />
                              <button
                                type="button"
                                disabled={savingDate}
                                onClick={() => saveEditedDate(record.id!)}
                                className="p-1 bg-emerald-600 text-white rounded hover:bg-emerald-700"
                                title="حفظ التاريخ"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingDateId(null)}
                                className="p-1 bg-slate-200 text-slate-600 rounded hover:bg-slate-300"
                                title="إلغاء"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                تم بتاريخ {formatDate(record.date)}
                              </span>
                              <button
                                type="button"
                                onClick={() => startDateEdit(record)}
                                title="تعديل تاريخ التنفيذ"
                                className="p-1 text-slate-400 hover:text-blue-600 rounded"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                          {(record.dose || record.notes) && (
                            <span className="text-[11px] text-slate-500 block">
                              {[record.dose, record.notes].filter(Boolean).join(' • ')}
                            </span>
                          )}
                        </div>
                      ) : state === 'skipped' && record ? (
                        <div className="space-y-0.5">
                          <Badge color="slate">متخطّى ({formatDate(record.date)})</Badge>
                        </div>
                      ) : state === 'due' ? (
                        <Badge color="amber">مستحق الآن</Badge>
                      ) : state === 'upcoming' ? (
                        <Badge color="blue">الموعد القادم</Badge>
                      ) : (
                        <Badge color="slate">مجدول</Badge>
                      )}
                    </td>

                    <td className="text-sm font-medium whitespace-nowrap">
                      {record ? (
                        editingCostId === record.id ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min="0"
                              step="0.5"
                              value={editingCostValue}
                              onChange={(e) => setEditingCostValue(e.target.value)}
                              className="w-20 px-2 py-1 border border-blue-300 rounded text-xs bg-white font-bold"
                              autoFocus
                            />
                            <button
                              type="button"
                              disabled={savingCost}
                              onClick={() => saveEditedCost(record.id!)}
                              className="p-1 bg-emerald-600 text-white rounded hover:bg-emerald-700"
                              title="حفظ المبلغ"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCostId(null)}
                              className="p-1 bg-slate-200 text-slate-600 rounded hover:bg-slate-300"
                              title="إلغاء"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <span>
                              {record.cost > 0 ? formatCurrency(record.cost, currencySymbol) : '—'}
                            </span>
                            <button
                              type="button"
                              onClick={() => startCostEdit(record)}
                              title="تعديل التكلفة"
                              className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )
                      ) : (
                        '—'
                      )}
                    </td>

                    <td className="text-center">
                      {record ? (
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingVax(record)}
                            title="تعديل السجل / المبلغ"
                            className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteVaxId(record.id!)}
                            title="إلغاء / حذف السجل"
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleQuickMark(item, 'completed')}
                            className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition"
                            title="تأكيد التلقيح بتاريخ اليوم"
                          >
                            {isBusy ? '...' : 'تم ✓'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setVaxPreset({
                                recordType: 'vaccination',
                                rearingBatchId,
                                flockGroupId,
                                targetName,
                                weekNumber: item.weekNumber,
                                vaccineName: item.vaccineName,
                                vaccineType: item.vaccineType,
                                method: item.method,
                                defaultDate: todayISO(),
                              })
                            }
                            className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-bold transition"
                            title="تحديد التاريخ والجرعة والتكلفة"
                          >
                            بتاريخ / تكلفة
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleQuickMark(item, 'skipped')}
                            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition"
                            title="تخطي هذه الجرعة"
                          >
                            <SkipForward className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Extra Treatments & Unscheduled Records */}
        {extraHealthRecords.length > 0 && (
          <div className="p-4 border-t border-slate-200 bg-slate-50/70">
            <h4 className="text-xs font-bold text-slate-700 mb-2">
              💊 علاجات ولقاحات إضافية مرتبطة ({extraHealthRecords.length})
            </h4>
            <div className="space-y-2">
              {extraHealthRecords.map((rec) => (
                <div
                  key={rec.id}
                  className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge color={rec.recordType === 'vaccination' ? 'blue' : 'purple'}>
                      {VACCINATION_RECORD_TYPE_LABELS[rec.recordType]}
                    </Badge>
                    <span className="font-bold text-slate-800">{rec.vaccineName}</span>
                    <span className="text-slate-500">({formatDate(rec.date)})</span>
                    {rec.dose && <span className="text-slate-600">• {rec.dose}</span>}
                    {rec.notes && <span className="text-slate-500">• {rec.notes}</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-700">
                      {rec.cost > 0 ? formatCurrency(rec.cost, currencySymbol) : '—'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingVax(rec)}
                      title="تعديل السجل / المبلغ"
                      className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteVaxId(rec.id!)}
                      title="حذف السجل"
                      className="p-1 text-slate-400 hover:text-red-600 rounded transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      <VaccinationModal
        isOpen={vaxPreset !== null || editingVax !== null}
        onClose={() => {
          setVaxPreset(null);
          setEditingVax(null);
        }}
        onSaved={onChanged}
        preset={vaxPreset}
        editingRecord={editingVax}
        currencySymbol={currencySymbol}
      />

      <ConfirmDialog
        isOpen={deleteVaxId !== null}
        onClose={() => setDeleteVaxId(null)}
        onConfirm={confirmDelete}
        title="حذف سجل التلقيح / العلاج"
        message="هل أنت متأكد من حذف هذا السجل؟"
        confirmLabel="حذف"
        confirmColor="red"
      />
    </>
  );
}
