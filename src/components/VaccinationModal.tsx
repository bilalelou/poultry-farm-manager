'use client';

import { useState } from 'react';
import { Modal } from '@/components/ui';
import {
  recordVaccinationOrTreatment,
  updateVaccinationRecordEntry,
} from '@/lib/vaccination-helpers';
import type {
  FlockGroup,
  VaccinationRecord,
  VaccinationRecordType,
  VaccinationStatus,
} from '@/lib/types';
import { todayISO } from '@/lib/utils';

export interface VaccinationPreset {
  recordType?: VaccinationRecordType;
  rearingBatchId?: number;
  flockGroupId?: number;
  targetName: string;
  weekNumber?: number;
  vaccineName?: string;
  vaccineType?: string;
  method?: string;
  defaultDate?: string;
}

interface VaccinationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  preset: VaccinationPreset | null;
  editingRecord?: VaccinationRecord | null;
  flockGroups?: FlockGroup[];
  currencySymbol?: string;
}

function VaccinationFormBody({
  onClose,
  onSaved,
  preset,
  editingRecord,
  flockGroups = [],
  currencySymbol = 'د.م',
}: Omit<VaccinationModalProps, 'isOpen'>) {
  const isEditing = Boolean(editingRecord?.id);
  const [recordType, setRecordType] = useState<VaccinationRecordType>(
    editingRecord?.recordType || preset?.recordType || 'vaccination'
  );
  const [selectedGroupId, setSelectedGroupId] = useState<string>(
    editingRecord?.flockGroupId
      ? String(editingRecord.flockGroupId)
      : preset?.flockGroupId
        ? String(preset.flockGroupId)
        : ''
  );
  const [targetName, setTargetName] = useState(
    editingRecord?.targetName || preset?.targetName || flockGroups[0]?.name || 'كامل القطيع'
  );
  const [date, setDate] = useState(editingRecord?.date || preset?.defaultDate || todayISO());
  const [vaccineName, setVaccineName] = useState(
    editingRecord?.vaccineName || preset?.vaccineName || ''
  );
  const [vaccineType, setVaccineType] = useState(
    editingRecord?.vaccineType || preset?.vaccineType || ''
  );
  const [method, setMethod] = useState(editingRecord?.method || preset?.method || 'ماء الشرب');
  const [dose, setDose] = useState(editingRecord?.dose || '');
  const [cost, setCost] = useState(editingRecord?.cost ?? 0);
  const [status, setStatus] = useState<VaccinationStatus>(editingRecord?.status || 'completed');
  const [nextDueDate, setNextDueDate] = useState(editingRecord?.nextDueDate || '');
  const [notes, setNotes] = useState(editingRecord?.notes || '');
  const [logExpense, setLogExpense] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSave() {
    if (!vaccineName.trim() || !targetName.trim()) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const groupObj = selectedGroupId ? flockGroups.find(g => g.id === Number(selectedGroupId)) : undefined;
      const payload = {
        date,
        recordType,
        flockGroupId: groupObj?.id ?? editingRecord?.flockGroupId ?? preset?.flockGroupId,
        targetName: groupObj ? groupObj.name : targetName.trim(),
        vaccineName: vaccineName.trim(),
        vaccineType: vaccineType.trim() || undefined,
        method: method.trim() || undefined,
        dose: dose.trim() || undefined,
        cost: Math.max(0, Number(cost) || 0),
        status,
        nextDueDate: nextDueDate.trim() || undefined,
        notes: notes.trim() || undefined,
      };
      if (isEditing && editingRecord?.id) {
        await updateVaccinationRecordEntry(editingRecord.id, payload);
      } else {
        await recordVaccinationOrTreatment(
          {
            ...payload,
            rearingBatchId: preset?.rearingBatchId,
            weekNumber: preset?.weekNumber,
          },
          logExpense
        );
      }
      await onSaved();
      onClose();
    } catch (err) {
      console.error(err);
      setErrorMsg('تعذر حفظ التعديل، يرجى المحاولة مرة أخرى.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">نوع الإجراء</label>
          <select
            value={recordType}
            onChange={e => setRecordType(e.target.value as VaccinationRecordType)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          >
            <option value="vaccination">تلقيح / تحصين</option>
            <option value="treatment">علاج مرض / فيتامينات</option>
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">المستهدف (دفعة أو مجموعة)</label>
          {flockGroups.length > 0 && !preset?.rearingBatchId ? (
            <select
              value={selectedGroupId}
              onChange={e => {
                const val = e.target.value;
                setSelectedGroupId(val);
                const found = flockGroups.find(g => g.id === Number(val));
                setTargetName(found ? found.name : 'كامل القطيع');
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              <option value="">كامل القطيع العام</option>
              {flockGroups.map(g => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.headCount} طير)
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              value={targetName}
              onChange={e => setTargetName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-slate-50"
            />
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">اسم اللقاح أو الدواء *</label>
          <input
            type="text"
            value={vaccineName}
            onChange={e => setVaccineName(e.target.value)}
            placeholder="مثال: التهاب الشعب الهوائية / نيوكاسل / مضاد حيوي..."
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">النوع / الصنف</label>
          <input
            type="text"
            value={vaccineType}
            onChange={e => setVaccineType(e.target.value)}
            placeholder="حي مضعف / ميت / فيتامين..."
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">التاريخ</label>
          <input
            type="date"
            value={date}
            onChange={e => setDate(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">طريقة الإعطاء</label>
          <input
            type="text"
            value={method}
            onChange={e => setMethod(e.target.value)}
            placeholder="ماء الشرب / حقن / رش..."
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">الجرعة / المدة</label>
          <input
            type="text"
            value={dose}
            onChange={e => setDose(e.target.value)}
            placeholder="مثال: 1مل/لتر - 3 أيام"
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">التكلفة ({currencySymbol})</label>
          <input
            type="number"
            min="0"
            step="0.5"
            value={cost}
            onChange={e => setCost(+e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">الحالة</label>
          <select
            value={status}
            onChange={e => setStatus(e.target.value as VaccinationStatus)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          >
            <option value="completed">تم التنفيذ ✓</option>
            <option value="scheduled">مجدول مستقبلاً (تنبيه في الموعد)</option>
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">موعد التذكير القادم (اختياري)</label>
          <input
            type="date"
            value={nextDueDate}
            onChange={e => setNextDueDate(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1">ملاحظات الأعراض أو التلقيح</label>
        <input
          type="text"
          value={notes}
          onChange={e => setNotes(e.target.value)}
          placeholder="مثال: حالة القطيع ممتازة بعد الجرعة..."
          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
        />
      </div>

      {errorMsg && (
        <p className="text-xs font-bold text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {errorMsg}
        </p>
      )}

      {!isEditing && cost > 0 && status === 'completed' && (
        <label className="flex items-center gap-2 text-sm text-slate-700 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 cursor-pointer">
          <input
            type="checkbox"
            checked={logExpense}
            onChange={e => setLogExpense(e.target.checked)}
            className="rounded border-slate-300 text-blue-600"
          />
          <span>
            إضافة التكلفة ({cost} {currencySymbol}) تلقائياً إلى سجل المصاريف ({recordType === 'vaccination' ? 'تحصينات' : 'أدوية'})
          </span>
        </label>
      )}

      <div className="flex gap-3 pt-2">
        <button
          type="button"
          onClick={onClose}
          className="flex-1 py-2.5 border border-slate-300 text-slate-700 rounded-xl font-bold hover:bg-slate-50 transition"
        >
          إلغاء
        </button>
        <button
          type="button"
          disabled={saving || !vaccineName.trim()}
          onClick={handleSave}
          className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-bold transition shadow-sm"
        >
          {saving ? 'جاري الحفظ...' : isEditing ? 'حفظ التعديلات ✓' : 'حفظ السجل ✓'}
        </button>
      </div>
    </div>
  );
}

export default function VaccinationModal({
  isOpen,
  onClose,
  onSaved,
  preset,
  editingRecord,
  flockGroups = [],
  currencySymbol = 'د.م',
}: VaccinationModalProps) {
  const title = editingRecord?.id
    ? `تعديل سجل ${editingRecord.recordType === 'treatment' ? 'العلاج / الدواء' : 'التلقيح'} وتحديث التكلفة`
    : preset?.weekNumber !== undefined
      ? `تأكيد لقاح الأسبوع ${preset.weekNumber} — ${preset.targetName}`
      : preset?.recordType === 'treatment'
        ? 'تسجيل علاج / دواء أو فيتامينات'
        : 'تسجيل تلقيح / تحصين';

  const formKey = editingRecord?.id
    ? `edit-${editingRecord.id}-${editingRecord.cost}`
    : `${preset?.rearingBatchId ?? 'g'}-${preset?.flockGroupId ?? 'all'}-${preset?.weekNumber ?? 'c'}-${preset?.recordType ?? 'v'}`;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} size="lg">
      {isOpen && (
        <VaccinationFormBody
          key={formKey}
          onClose={onClose}
          onSaved={onSaved}
          preset={preset}
          editingRecord={editingRecord}
          flockGroups={flockGroups}
          currencySymbol={currencySymbol}
        />
      )}
    </Modal>
  );
}
