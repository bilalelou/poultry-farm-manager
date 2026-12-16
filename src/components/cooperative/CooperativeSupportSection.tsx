'use client';

import { useState } from 'react';
import { Card, Badge, Modal } from '@/components/ui';
import type { CoopSupportProgram, CoopSupportStatus } from '@/lib/types';
import { COOP_SUPPORT_STATUS_LABELS } from '@/lib/coop-support';
import { formatDate, cn } from '@/lib/utils';
import {
  Landmark,
  CheckCircle2,
  Circle,
  Plus,
  Save,
  Trash2,
  Calendar,
  ListChecks,
} from 'lucide-react';

interface CooperativeSupportSectionProps {
  programs: CoopSupportProgram[];
  saving: boolean;
  onSave: (programs: CoopSupportProgram[]) => Promise<void>;
}

const STATUS_BADGE_COLORS: Record<CoopSupportStatus, 'slate' | 'amber' | 'blue' | 'green' | 'red'> = {
  not_started: 'slate',
  preparing: 'amber',
  submitted: 'blue',
  approved: 'green',
  rejected: 'red',
};

export default function CooperativeSupportSection({
  programs,
  saving,
  onSave,
}: CooperativeSupportSectionProps) {
  const [newStepText, setNewStepText] = useState<Record<string, string>>({});
  const [showAddModal, setShowAddModal] = useState(false);
  const [newProg, setNewProg] = useState({
    title: '',
    agency: '',
    supportType: '',
    maxAmountOrRate: '',
    targetDate: '',
    notes: '',
    initialStep: '',
  });

  async function persist(nextPrograms: CoopSupportProgram[]) {
    await onSave(nextPrograms);
  }

  async function toggleStep(progId: string, stepId: string) {
    const next = programs.map((p) =>
      p.id === progId
        ? { ...p, steps: p.steps.map((s) => (s.id === stepId ? { ...s, done: !s.done } : s)) }
        : p
    );
    await persist(next);
  }

  async function updateProgramField(
    progId: string,
    patch: Partial<Pick<CoopSupportProgram, 'status' | 'targetDate' | 'notes'>>
  ) {
    const next = programs.map((p) => (p.id === progId ? { ...p, ...patch } : p));
    await persist(next);
  }

  async function addStep(progId: string) {
    const title = (newStepText[progId] || '').trim();
    if (!title) return;
    const next = programs.map((p) =>
      p.id === progId
        ? {
            ...p,
            steps: [...p.steps, { id: `step_${Date.now()}`, title, done: false }],
          }
        : p
    );
    setNewStepText((prev) => ({ ...prev, [progId]: '' }));
    await persist(next);
  }

  async function removeProgram(progId: string) {
    const next = programs.filter((p) => p.id !== progId);
    await persist(next);
  }

  async function addProgram() {
    if (!newProg.title.trim() || !newProg.agency.trim()) return;
    const created: CoopSupportProgram = {
      id: `custom_${Date.now()}`,
      title: newProg.title.trim(),
      agency: newProg.agency.trim(),
      supportType: newProg.supportType.trim() || 'دعم مالي / مواكبة',
      maxAmountOrRate: newProg.maxAmountOrRate.trim() || 'حسب الملف',
      status: 'preparing',
      targetDate: newProg.targetDate || undefined,
      notes: newProg.notes.trim() || undefined,
      steps: [
        {
          id: `st_${Date.now()}`,
          title: newProg.initialStep.trim() || 'تجهيز ملف الطلب والوثائق القانونية للتعاونية',
          done: false,
        },
      ],
    };
    setShowAddModal(false);
    setNewProg({
      title: '',
      agency: '',
      supportType: '',
      maxAmountOrRate: '',
      targetDate: '',
      notes: '',
      initialStep: '',
    });
    await persist([...programs, created]);
  }

  const totalSteps = programs.reduce((s, p) => s + p.steps.length, 0);
  const doneSteps = programs.reduce((s, p) => s + p.steps.filter((st) => st.done).length, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
            <Landmark className="w-5 h-5 text-emerald-600" />
            برامج الدعم الحكومي وخطط التقديم للتعاونية
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            تتبع الجهات المانحة المتاحة للتعاونيات الفلاحية في المغرب وخطوات إعداد وإيداع كل ملف ({doneSteps} / {totalSteps} خطوة منجزة)
          </p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 transition"
        >
          <Plus className="w-4 h-4" />
          إضافة برنامج دعم جديد
        </button>
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        {programs.map((prog) => {
          const progTotal = prog.steps.length;
          const progDone = prog.steps.filter((s) => s.done).length;
          const pct = progTotal > 0 ? Math.round((progDone / progTotal) * 100) : 0;

          return (
            <Card key={prog.id} className="p-5 flex flex-col justify-between border-emerald-100">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-base text-slate-800">{prog.title}</h3>
                    <p className="text-xs font-medium text-emerald-700 mt-0.5">{prog.agency}</p>
                  </div>
                  <Badge color={STATUS_BADGE_COLORS[prog.status]}>
                    {COOP_SUPPORT_STATUS_LABELS[prog.status]}
                  </Badge>
                </div>

                <div className="bg-slate-50 rounded-xl p-3 border border-slate-100 text-xs space-y-1">
                  <p>
                    <span className="font-bold text-slate-700">نوع الدعم: </span>
                    <span className="text-slate-600">{prog.supportType}</span>
                  </p>
                  <p>
                    <span className="font-bold text-slate-700">السقف / النسبة: </span>
                    <span className="font-bold text-emerald-700">{prog.maxAmountOrRate}</span>
                  </p>
                  {prog.targetDate && (
                    <p className="flex items-center gap-1 text-slate-600">
                      <Calendar className="w-3.5 h-3.5 text-blue-600" />
                      <span>الموعد المستهدف: {formatDate(prog.targetDate)}</span>
                    </p>
                  )}
                </div>

                {/* Progress Bar */}
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-bold text-slate-700 flex items-center gap-1">
                      <ListChecks className="w-3.5 h-3.5 text-blue-600" />
                      خطة وخطوات التقديم ({progDone} / {progTotal})
                    </span>
                    <span className="font-bold text-emerald-700">{pct}%</span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-2">
                    <div
                      className="bg-emerald-500 h-2 rounded-full transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {/* Interactive Checklist */}
                <div className="space-y-1.5">
                  {prog.steps.map((step) => (
                    <button
                      key={step.id}
                      type="button"
                      disabled={saving}
                      onClick={() => toggleStep(prog.id, step.id)}
                      className={cn(
                        'w-full text-right flex items-start gap-2 p-2 rounded-lg border text-xs transition',
                        step.done
                          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      )}
                    >
                      {step.done ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <span className={step.done ? 'line-through opacity-80' : 'font-medium'}>
                        {step.title}
                      </span>
                    </button>
                  ))}
                </div>

                {/* Add Step */}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newStepText[prog.id] || ''}
                    onChange={(e) =>
                      setNewStepText((prev) => ({ ...prev, [prog.id]: e.target.value }))
                    }
                    placeholder="إضافة خطوة جديدة في خطة التقديم..."
                    className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                  />
                  <button
                    type="button"
                    disabled={saving || !(newStepText[prog.id] || '').trim()}
                    onClick={() => addStep(prog.id)}
                    className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-bold hover:bg-blue-700 disabled:opacity-40 transition"
                  >
                    إضافة
                  </button>
                </div>
              </div>

              {/* Status & Notes Footer */}
              <div className="mt-4 pt-3 border-t border-slate-100 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">حالة التقديم</label>
                    <select
                      value={prog.status}
                      disabled={saving}
                      onChange={(e) =>
                        updateProgramField(prog.id, { status: e.target.value as CoopSupportStatus })
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                    >
                      {(Object.keys(COOP_SUPPORT_STATUS_LABELS) as CoopSupportStatus[]).map((k) => (
                        <option key={k} value={k}>
                          {COOP_SUPPORT_STATUS_LABELS[k]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">تاريخ مستهدف</label>
                    <input
                      type="date"
                      value={prog.targetDate || ''}
                      onChange={(e) => updateProgramField(prog.id, { targetDate: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                    />
                  </div>
                </div>
                {prog.notes && (
                  <p className="text-[11px] text-slate-500 bg-slate-50 p-2 rounded-lg">
                    {prog.notes}
                  </p>
                )}
                {prog.id.startsWith('custom_') && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => removeProgram(prog.id)}
                      className="flex items-center gap-1 text-xs text-red-600 hover:underline"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      حذف البرنامج
                    </button>
                  </div>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      {/* Add Support Program Modal */}
      <Modal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        title="إضافة برنامج دعم حكومي / مؤسساتي جديد"
        size="md"
      >
        <div className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">اسم البرنامج / الدعم *</label>
            <input
              type="text"
              value={newProg.title}
              onChange={(e) => setNewProg((p) => ({ ...p, title: e.target.value }))}
              placeholder="مثال: دعم مجلس جهة فاس مكناس للتعاونيات"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">الجهة المانحة *</label>
            <input
              type="text"
              value={newProg.agency}
              onChange={(e) => setNewProg((p) => ({ ...p, agency: e.target.value }))}
              placeholder="مثال: مجلس الجهة / المديرية الفلاحية"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">نوع الدعم</label>
              <input
                type="text"
                value={newProg.supportType}
                onChange={(e) => setNewProg((p) => ({ ...p, supportType: e.target.value }))}
                placeholder="معدات / تمويل / تكوين"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">قيمة أو نسبة الدعم</label>
              <input
                type="text"
                value={newProg.maxAmountOrRate}
                onChange={(e) => setNewProg((p) => ({ ...p, maxAmountOrRate: e.target.value }))}
                placeholder="مثلاً: حتى 50,000 د.م"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">أول خطوة في خطة التقديم</label>
            <input
              type="text"
              value={newProg.initialStep}
              onChange={(e) => setNewProg((p) => ({ ...p, initialStep: e.target.value }))}
              placeholder="مثال: سحب دفتر التحملات وتجهيز الوثائق"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <button
            onClick={addProgram}
            className="w-full py-2.5 bg-emerald-600 text-white rounded-xl font-bold hover:bg-emerald-700 transition flex items-center justify-center gap-2"
          >
            <Save className="w-4 h-4" />
            حفظ وإضافة للخطط
          </button>
        </div>
      </Modal>
    </div>
  );
}
