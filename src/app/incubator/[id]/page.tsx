'use client';

import { useState, useEffect, useCallback, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import AppShell from '@/components/AppShell';
import { Card, Badge, Modal, LoadingSpinner, ConfirmDialog } from '@/components/ui';
import VaccinationScheduleCard from '@/components/VaccinationScheduleCard';
import { db, getSettings, extractUserErrorMessage } from '@/lib/db';
import {
  applyInternalEggDeductionsForBatch,
  clampPercent,
  formatEggSourcesDisplay,
  getBatchFlockSyncStatus,
  getIncubatorBatchMetrics,
  normalizeEggSourcesForForm,
  restoreInternalEggDeductionsForBatch,
  saveIncubatorHatchResult,
  summarizeEggSources,
  syncIncubatorBatchToFlockAndRearing,
} from '@/lib/incubator-helpers';
import { verifyInternalEggStockAvailability } from '@/lib/flock-sync';
import EggSourcesEditor from '@/components/incubator/EggSourcesEditor';
import { resolveLinkedVaccinationTargets } from '@/lib/vaccination-helpers';
import type {
  BatchStatus,
  DailyProduction,
  FlockGroup,
  FlockMovement,
  IncubatorBatch,
  IncubatorEggSourceEntry,
  RearingBatch,
  Sale,
  Settings,
  VaccinationRecord,
} from '@/lib/types';
import { BATCH_STATUS_LABELS, INCUBATOR_STANDARDS } from '@/lib/types';
import { formatCurrency, formatDate, formatPercent, cn } from '@/lib/utils';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Droplets,
  Edit2,
  Eye,
  RotateCcw,
  Thermometer,
  Trash2,
  Truck,
  Users,
} from 'lucide-react';

export default function IncubatorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [batch, setBatch] = useState<IncubatorBatch | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [flockGroups, setFlockGroups] = useState<FlockGroup[]>([]);
  const [flockMovements, setFlockMovements] = useState<FlockMovement[]>([]);
  const [rearingBatches, setRearingBatches] = useState<RearingBatch[]>([]);
  const [vaccinations, setVaccinations] = useState<VaccinationRecord[]>([]);
  const [productions, setProductions] = useState<DailyProduction[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [deductionStrategy, setDeductionStrategy] = useState<'oldest' | 'newest'>('oldest');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [savingAction, setSavingAction] = useState(false);

  // Modals
  const [showCandling, setShowCandling] = useState(false);
  const [showHatch, setShowHatch] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showDelete, setShowDelete] = useState(false);

  // Forms
  const [candlingForm, setCandlingForm] = useState({ fertilizedCount: 0 });
  const [hatchForm, setHatchForm] = useState({
    hatchedChicks: 0,
    spoiledEggs: 0,
    spoiledTouched: false,
    syncToFlockAndRearing: true,
  });
  const [editForm, setEditForm] = useState({
    batchCode: '',
    startDate: '',
    eggCount: 0,
    eggSource: 'external' as 'internal' | 'external' | 'mixed',
    eggSources: [
      { sourceType: 'external', sourceName: 'شراء خارجي', eggCount: 0, eggCost: 0 },
    ] as IncubatorEggSourceEntry[],
    eggCost: 0,
    electricityCost: 0,
    cleaningCost: 0,
    status: 'incubating' as BatchStatus,
    fertilizedCount: undefined as number | undefined,
    hatchedChicks: undefined as number | undefined,
    spoiledEggs: undefined as number | undefined,
    notes: '',
  });

  const fetchSnapshot = useCallback(async () => {
    const [s, b, fg, fm, rb, vax, prods, sl] = await Promise.all([
      getSettings(),
      db.incubatorBatches.get(id),
      db.flockGroups.toArray(),
      db.flockMovements.toArray(),
      db.rearingBatches.toArray(),
      db.vaccinationRecords.toArray(),
      db.dailyProduction.toArray(),
      db.sales.toArray(),
    ]);
    return { s, b, fg, fm, rb, vax, prods, sl };
  }, [id]);

  const applySnapshot = useCallback(
    ({
      s,
      b,
      fg,
      fm,
      rb,
      vax,
      prods,
      sl,
    }: {
      s: Settings;
      b?: IncubatorBatch;
      fg: FlockGroup[];
      fm: FlockMovement[];
      rb: RearingBatch[];
      vax: VaccinationRecord[];
      prods: DailyProduction[];
      sl: Sale[];
    }) => {
      setSettings(s);
      setFlockGroups(fg);
      setFlockMovements(fm);
      setRearingBatches(rb);
      setVaccinations(vax);
      setProductions(prods);
      setSales(sl);
      if (b) {
        setBatch(b);
        setCandlingForm({ fertilizedCount: b.fertilizedCount ?? 0 });
        setHatchForm({
          hatchedChicks: b.hatchedChicks ?? 0,
          spoiledEggs:
            b.spoiledEggs ??
            (b.hatchedChicks != null ? Math.max(0, b.eggCount - b.hatchedChicks) : 0),
          spoiledTouched: b.spoiledEggs != null,
          syncToFlockAndRearing: true,
        });
        setEditForm({
          batchCode: b.batchCode,
          startDate: b.startDate,
          eggCount: b.eggCount,
          eggSource: b.eggSource,
          eggSources: normalizeEggSourcesForForm(b),
          eggCost: b.eggCost,
          electricityCost: b.electricityCost,
          cleaningCost: b.cleaningCost,
          status: b.status,
          fertilizedCount: b.fertilizedCount ?? undefined,
          hatchedChicks: b.hatchedChicks ?? undefined,
          spoiledEggs: b.spoiledEggs ?? undefined,
          notes: b.notes || '',
        });
      }
      setLoading(false);
    },
    []
  );

  const loadData = useCallback(async () => {
    applySnapshot(await fetchSnapshot());
  }, [applySnapshot, fetchSnapshot]);

  useEffect(() => {
    let active = true;
    fetchSnapshot().then((snap) => {
      if (active) applySnapshot(snap);
    });
    return () => {
      active = false;
    };
  }, [fetchSnapshot, applySnapshot]);

  function showToast(type: 'success' | 'error', text: string) {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  }

  async function saveCandling() {
    if (!batch?.id) return;
    setSavingAction(true);
    try {
      const fertilityRate =
        batch.eggCount > 0 ? clampPercent((candlingForm.fertilizedCount / batch.eggCount) * 100) : 0;
      await db.incubatorBatches.update(batch.id, {
        fertilizedCount: Math.max(0, Math.round(candlingForm.fertilizedCount)),
        fertilityRate,
      });
      setShowCandling(false);
      await loadData();
      showToast('success', 'تم حفظ نتائج الفحص الضوئي بنجاح');
    } catch (err) {
      console.error(err);
      showToast('error', extractUserErrorMessage(err, 'تعذر حفظ الفحص الضوئي'));
    } finally {
      setSavingAction(false);
    }
  }

  async function saveHatch() {
    if (!batch?.id) return;
    setSavingAction(true);
    try {
      const res = await saveIncubatorHatchResult(batch, {
        hatchedChicks: hatchForm.hatchedChicks,
        spoiledEggs: hatchForm.spoiledEggs,
        syncToFlockAndRearing: hatchForm.syncToFlockAndRearing,
      });
      setShowHatch(false);
      await loadData();
      if (res.syncResult && res.syncResult.addedChicks > 0) {
        showToast(
          'success',
          `تم تسجيل خروج ${res.syncResult.addedChicks} كتكوت (${res.overallHatchRate}% من الإجمالي) وإضافتها للقطيع العام والتربية.`
        );
      } else {
        showToast(
          'success',
          `تم حفظ نتائج الفقس: نسبة الخروج ${res.overallHatchRate}% من إجمالي البيض.`
        );
      }
    } catch (err) {
      console.error(err);
      showToast('error', 'تعذر حفظ نتائج الفقس');
    } finally {
      setSavingAction(false);
    }
  }

  const editInternalStockCheck = verifyInternalEggStockAvailability(
    editForm.eggSources,
    productions,
    sales,
    batch?.eggSources
  );

  async function saveEdit() {
    if (!batch?.id) return;
    if (editInternalStockCheck.exceedsStock) {
      showToast(
        'error',
        `لا يمكن الحفظ: عدد البيض المطلوب من الإنتاج الداخلي (${editInternalStockCheck.pendingNeeded}) يتجاوز البيض غير المباع حالياً (${editInternalStockCheck.effectiveAvailableUnsold} بيضة).`
      );
      return;
    }
    const sourceSummary = summarizeEggSources(editForm.eggSources);
    const eggCount =
      sourceSummary.eggCount > 0 ? sourceSummary.eggCount : Math.max(0, Number(editForm.eggCount) || 0);
    const eggCost =
      sourceSummary.normalizedSources.length > 0 ? sourceSummary.eggCost : Number(editForm.eggCost);
    const eggSource =
      sourceSummary.normalizedSources.length > 0 ? sourceSummary.eggSource : editForm.eggSource;
    const fertilized =
      editForm.fertilizedCount !== undefined ? Math.max(0, Number(editForm.fertilizedCount)) : undefined;
    const fertilityRate =
      fertilized !== undefined && eggCount > 0
        ? clampPercent((fertilized / eggCount) * 100)
        : undefined;
    const hatched =
      editForm.hatchedChicks !== undefined ? Math.max(0, Number(editForm.hatchedChicks)) : undefined;
    const baseForHatch = fertilized && fertilized > 0 ? fertilized : eggCount;
    const hatchRate =
      hatched !== undefined && baseForHatch > 0
        ? clampPercent((hatched / baseForHatch) * 100)
        : undefined;
    const spoiled =
      editForm.spoiledEggs !== undefined
        ? Math.max(0, Number(editForm.spoiledEggs))
        : hatched !== undefined
          ? Math.max(0, eggCount - hatched)
          : undefined;
    const totalCost = eggCost + Number(editForm.electricityCost) + Number(editForm.cleaningCost);
    const costPerChick =
      hatched !== undefined && hatched > 0 ? Math.round((totalCost / hatched) * 100) / 100 : undefined;

    setSavingAction(true);
    try {
      const deductionRes = await applyInternalEggDeductionsForBatch(
        sourceSummary.normalizedSources,
        editForm.batchCode,
        deductionStrategy,
        undefined,
        batch.eggSources
      );
      await db.incubatorBatches.update(batch.id, {
        batchCode: editForm.batchCode,
        startDate: editForm.startDate,
        eggCount,
        eggSource,
        eggSources: deductionRes.updatedEntries,
        eggCost,
        electricityCost: Number(editForm.electricityCost),
        cleaningCost: Number(editForm.cleaningCost),
        status: editForm.status,
        fertilizedCount: fertilized,
        fertilityRate,
        hatchedChicks: hatched,
        spoiledEggs: spoiled,
        hatchRate,
        totalCost,
        costPerChick,
        notes: editForm.notes,
      });

      setShowEdit(false);
      await loadData();
      showToast('success', 'تم تحديث بيانات الدفعة بنجاح');
    } catch (err) {
      console.error(err);
      showToast('error', extractUserErrorMessage(err, 'تعذر تحديث بيانات الدفعة'));
    } finally {
      setSavingAction(false);
    }
  }

  async function deleteBatch() {
    if (!batch?.id) return;
    setSavingAction(true);
    try {
      await restoreInternalEggDeductionsForBatch(batch);
      await db.incubatorBatches.delete(batch.id);
      router.push('/incubator');
    } catch (err) {
      console.error(err);
      setShowDelete(false);
      showToast('error', extractUserErrorMessage(err, 'تعذر حذف دفعة الفقاسة'));
    } finally {
      setSavingAction(false);
    }
  }

  async function transferToRearingAndFlock() {
    if (!batch?.id || !batch.hatchedChicks) return;
    setSavingAction(true);
    try {
      const res = await syncIncubatorBatchToFlockAndRearing(batch, {
        createRearing: true,
      });
      setShowTransfer(false);
      await loadData();
      showToast(
        'success',
        `تمت إضافة ${res.addedChicks || batch.hatchedChicks} كتكوت إلى القطيع العام ودفعات التربية.`
      );
    } catch (err) {
      console.error(err);
      showToast('error', 'تعذر ترحيل الدفعة إلى القطيع العام والتربية');
    } finally {
      setSavingAction(false);
    }
  }

  if (loading) return <AppShell><LoadingSpinner /></AppShell>;

  if (!batch) {
    return (
      <AppShell>
        <div className="text-center py-16 bg-white rounded-2xl border border-slate-200 p-8 max-w-md mx-auto my-12">
          <p className="text-lg font-bold text-slate-700 mb-2">دفعة الفقاسة غير موجودة</p>
          <p className="text-sm text-slate-500 mb-6">لم يتم العثور على دفعة الفقاسة المطلوبة: {id}</p>
          <Link
            href="/incubator"
            className="inline-block px-5 py-2.5 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 transition"
          >
            العودة لقائمة دفعات الفقاسة
          </Link>
        </div>
      </AppShell>
    );
  }

  const sym = settings?.currencySymbol || 'د.م';
  const m = getIncubatorBatchMetrics(batch);
  const syncStatus = getBatchFlockSyncStatus(batch, flockGroups, flockMovements, rearingBatches);
  const phaseInfo = m.day <= 18 ? INCUBATOR_STANDARDS.phase1 : INCUBATOR_STANDARDS.phase2;

  const hatchModalOverallRate =
    batch.eggCount > 0 ? clampPercent((hatchForm.hatchedChicks / batch.eggCount) * 100) : 0;
  const hatchModalFertileBase =
    m.hasCandling && (batch.fertilizedCount ?? 0) > 0 ? batch.fertilizedCount! : null;
  const hatchModalFertileRate = hatchModalFertileBase
    ? clampPercent((hatchForm.hatchedChicks / hatchModalFertileBase) * 100)
    : null;
  const hatchModalCostPerChick =
    hatchForm.hatchedChicks > 0 ? m.totalCost / hatchForm.hatchedChicks : 0;

  return (
    <AppShell>
      {/* Back button & Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <button
          onClick={() => router.push('/incubator')}
          className="flex items-center gap-1 text-blue-600 hover:text-blue-800 text-sm font-bold"
        >
          <ArrowRight className="w-4 h-4" />
          العودة لقائمة الفقاسة
        </button>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowEdit(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg text-sm font-bold transition"
          >
            <Edit2 className="w-4 h-4" />
            تعديل المعطيات
          </button>
          <button
            onClick={() => setShowDelete(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 text-red-600 hover:bg-red-100 rounded-lg text-sm font-bold transition"
          >
            <Trash2 className="w-4 h-4" />
            حذف الدفعة
          </button>
        </div>
      </div>

      {/* Notice */}
      {notice && (
        <div
          className={cn(
            'mb-5 p-4 rounded-xl border flex items-center gap-3 text-sm font-medium',
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          )}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Title Header & Status Badges */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <h1 className="text-2xl font-black text-slate-800">الدفعة {batch.batchCode}</h1>
        <Badge color={batch.status === 'incubating' ? 'amber' : batch.status === 'hatched' ? 'green' : 'blue'}>
          {BATCH_STATUS_LABELS[batch.status]}
        </Badge>
        {m.isOverdue && (
          <Badge color="red">مرت {m.day} يوماً (+{m.overdueDays} عن موعد الفقس)</Badge>
        )}
        {m.hasHatch && (batch.hatchedChicks ?? 0) > 0 && (
          <Badge color={syncStatus.syncedToFlock ? 'green' : 'amber'}>
            {syncStatus.syncedToFlock ? '✓ مضاف للقطيع العام' : '⚠ لم يُضف للقطيع العام بعد'}
          </Badge>
        )}
      </div>

      {/* Timeline (ALWAYS shown when incubating, even after day 21!) */}
      {batch.status === 'incubating' && (
        <Card className={cn('p-5 mb-6 border-2', m.isOverdue ? 'border-red-300 bg-red-50/40' : 'border-slate-200')}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="font-bold text-slate-800">الشريط الزمني للتحضين</h2>
            <span className={cn('text-lg font-black', m.isOverdue ? 'text-red-700' : 'text-blue-600')}>
              {m.isOverdue
                ? `اليوم ${m.day} (متجاوز بـ ${m.overdueDays} ${m.overdueDays === 1 ? 'يوم' : 'أيام'})`
                : `اليوم ${m.day} / 21`}
            </span>
          </div>
          <div className="relative mb-4">
            <div className="w-full bg-slate-100 rounded-full h-4">
              <div
                className={cn(
                  'h-4 rounded-full transition-all',
                  m.isOverdue ? 'bg-red-600' : m.day <= 18 ? 'bg-amber-500' : 'bg-emerald-500'
                )}
                style={{ width: `${m.progressPercent}%` }}
              />
            </div>
            <div className="flex justify-between mt-2 text-xs text-slate-500">
              <span>اليوم 1 ({formatDate(batch.startDate)})</span>
              <span className={cn(m.day >= 7 ? 'text-blue-600 font-bold' : '')}>فحص (7)</span>
              <span className={cn(m.day >= 18 ? 'text-amber-600 font-bold' : '')}>إيقاف (18)</span>
              <span className={cn(m.day >= 21 ? 'text-emerald-700 font-bold' : '')}>
                فقس 21 ({formatDate(m.expectedDay21)})
              </span>
            </div>
          </div>

          {m.isReadyToHatch ? (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-white rounded-xl p-4 border border-emerald-200">
              <div>
                <p className="font-bold text-slate-800">
                  {m.isOverdue
                    ? `اكتملت مدة الـ 21 يوماً منذ ${m.overdueDays} ${m.overdueDays === 1 ? 'يوم' : 'أيام'} — حان وقت تسجيل خروج الكتاكيت`
                    : 'وصلت الدفعة إلى اليوم 21 المقرر للفقس'}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  سيتم حساب نسبة الخروج من أصل {batch.eggCount} بيضة وإضافتها تلقائياً إلى القطيع العام والتربية.
                </p>
              </div>
              <button
                onClick={() => setShowHatch(true)}
                className="shrink-0 px-5 py-2.5 bg-emerald-600 text-white rounded-xl font-bold hover:bg-emerald-700 transition shadow-sm"
              >
                🐣 تسجيل نتائج الفقس الآن
              </button>
            </div>
          ) : (
            <div className="text-center text-lg font-bold text-slate-700">
              ⏳ {m.daysRemaining} يوم متبقي للفقس
            </div>
          )}
        </Card>
      )}

      {/* Hatch Output Summary & Flock Sync Banner (when hatch results exist) */}
      {m.hasHatch && (
        <Card className="p-5 mb-6 bg-gradient-to-l from-emerald-50 to-white border-2 border-emerald-200">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 flex-1">
              <div className="bg-white rounded-xl p-3 border border-emerald-100 text-center">
                <p className="text-xs text-slate-500">الكتاكيت التي خرجت</p>
                <p className="text-2xl font-black text-emerald-700">{batch.hatchedChicks}</p>
              </div>
              <div className="bg-white rounded-xl p-3 border border-emerald-100 text-center">
                <p className="text-xs text-slate-500">نسبة الخروج (من الإجمالي)</p>
                <p className="text-2xl font-black text-blue-700">{formatPercent(m.overallHatchRate)}</p>
              </div>
              <div className="bg-white rounded-xl p-3 border border-emerald-100 text-center">
                <p className="text-xs text-slate-500">
                  {m.hasCandling ? 'نسبة الفقس من المخصب' : 'نسبة الفقس المعتمدة'}
                </p>
                <p className="text-2xl font-black text-emerald-800">{formatPercent(m.fertileHatchRate ?? m.overallHatchRate)}</p>
              </div>
              <div className="bg-white rounded-xl p-3 border border-red-100 text-center">
                <p className="text-xs text-slate-500">بيض تالف / غير فاقس</p>
                <p className="text-2xl font-black text-red-600">{m.unhatchedEggs ?? 0}</p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row lg:flex-col gap-2 shrink-0">
              {syncStatus.syncedToFlock ? (
                <Link
                  href="/flock"
                  className="flex items-center justify-center gap-2 px-5 py-2.5 bg-emerald-600 text-white rounded-xl font-bold hover:bg-emerald-700 transition text-sm"
                >
                  <Users className="w-4 h-4" />
                  مضاف للقطيع العام — عرض في القطيع ←
                </Link>
              ) : (
                <button
                  onClick={() => setShowTransfer(true)}
                  disabled={savingAction}
                  className="flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 disabled:opacity-60 transition text-sm shadow-sm"
                >
                  <Truck className="w-4 h-4" />
                  إضافة للقطيع العام والتربية ({batch.hatchedChicks} كتكوت)
                </button>
              )}
              {syncStatus.syncedToRearing && (
                <Link
                  href="/rearing"
                  className="text-center text-xs font-bold text-blue-700 hover:underline"
                >
                  متابعة دفعة التربية ←
                </Link>
              )}
            </div>
          </div>
        </Card>
      )}

      {/* Current Phase Info (always visible while incubating) */}
      {batch.status === 'incubating' && (
        <Card className="p-5 mb-6">
          <h2 className="font-bold text-slate-800 mb-3">
            {m.day <= 18
              ? 'المرحلة الأولى (الأيام 1-18)'
              : m.day <= 21
                ? 'مرحلة التفقيس (الأيام 19-21)'
                : `مرحلة التفقيس والخروج (اليوم ${m.day})`}
          </h2>
          <div className="grid grid-cols-3 gap-4">
            <div className="bg-red-50 rounded-xl p-4 text-center">
              <Thermometer className="w-6 h-6 text-red-500 mx-auto mb-1" />
              <p className="text-sm text-slate-600">الحرارة الموصى بها</p>
              <p className="text-lg font-bold text-red-700">
                {`${phaseInfo.temperature.min}°C - ${phaseInfo.temperature.max}°C`}
              </p>
            </div>
            <div className="bg-blue-50 rounded-xl p-4 text-center">
              <Droplets className="w-6 h-6 text-blue-500 mx-auto mb-1" />
              <p className="text-sm text-slate-600">الرطوبة الموصى بها</p>
              <p className="text-lg font-bold text-blue-700">
                {phaseInfo.humidity.min}% - {phaseInfo.humidity.max}%
              </p>
            </div>
            <div className={cn('rounded-xl p-4 text-center', phaseInfo.turning ? 'bg-green-50' : 'bg-orange-50')}>
              <RotateCcw className={cn('w-6 h-6 mx-auto mb-1', phaseInfo.turning ? 'text-green-500' : 'text-orange-500')} />
              <p className="text-sm text-slate-600">التقليب</p>
              <p className={cn('text-lg font-bold', phaseInfo.turning ? 'text-green-700' : 'text-orange-700')}>
                {phaseInfo.turning ? 'مفعل ✓' : 'متوقف ✗'}
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Checkpoints */}
      <div className="grid md:grid-cols-3 gap-4 mb-6">
        {/* Day 7 - Candling */}
        <Card
          className={cn(
            'p-4 border-2',
            m.hasCandling
              ? 'border-green-200 bg-green-50/50'
              : m.day >= 7
                ? 'border-blue-300 bg-blue-50/50'
                : 'border-slate-200'
          )}
        >
          <div className="flex items-center gap-2 mb-2">
            <Eye className={cn('w-5 h-5', m.hasCandling ? 'text-green-600' : 'text-blue-600')} />
            <h3 className="font-bold text-slate-800">الفحص الضوئي (اليوم 7)</h3>
          </div>
          <p className="text-xs text-slate-500 mb-2">📅 {formatDate(m.expectedDay7)}</p>
          {m.hasCandling ? (
            <div>
              <p className="text-sm">
                مخصب: <span className="font-bold text-emerald-700">{batch.fertilizedCount}</span> / {batch.eggCount}
              </p>
              <p className="text-sm">
                نسبة الإخصاب: <span className="font-bold text-blue-700">{formatPercent(m.fertilityRate)}</span>
              </p>
              <button
                onClick={() => setShowCandling(true)}
                className="mt-2 text-xs text-blue-600 hover:underline font-medium"
              >
                تعديل نتيجة الفحص
              </button>
            </div>
          ) : (
            <button
              onClick={() => setShowCandling(true)}
              className="mt-2 w-full py-2 rounded-lg text-sm font-medium transition bg-blue-600 text-white hover:bg-blue-700"
            >
              تسجيل نتائج الفحص
            </button>
          )}
        </Card>

        {/* Day 18 - Stop Turning */}
        <Card
          className={cn(
            'p-4 border-2',
            m.day >= 18 || batch.status !== 'incubating'
              ? 'border-amber-200 bg-amber-50/50'
              : 'border-slate-200'
          )}
        >
          <div className="flex items-center gap-2 mb-2">
            <AlertTriangle className="w-5 h-5 text-amber-600" />
            <h3 className="font-bold text-slate-800">إيقاف التقليب (اليوم 18)</h3>
          </div>
          <p className="text-xs text-slate-500 mb-2">📅 {formatDate(m.expectedDay18)}</p>
          <ul className="text-sm text-slate-600 space-y-1">
            <li>✓ إيقاف التقليب</li>
            <li>✓ رفع الرطوبة إلى 65-75%</li>
            <li>✓ خفض الحرارة إلى 37.2-37.5°C</li>
            <li>✓ نقل البيض لسلال الفقس</li>
          </ul>
        </Card>

        {/* Day 21 - Hatch */}
        <Card
          className={cn(
            'p-4 border-2',
            m.hasHatch
              ? 'border-green-200 bg-green-50/50'
              : m.day >= 21
                ? 'border-emerald-300 bg-emerald-50/50'
                : 'border-slate-200'
          )}
        >
          <div className="flex items-center gap-2 mb-2">
            <CheckCircle2 className={cn('w-5 h-5', m.hasHatch ? 'text-green-600' : 'text-slate-400')} />
            <h3 className="font-bold text-slate-800">الفقس (اليوم 21)</h3>
          </div>
          <p className="text-xs text-slate-500 mb-2">📅 {formatDate(m.expectedDay21)}</p>
          {m.hasHatch ? (
            <div>
              <p className="text-sm">
                🐣 كتاكيت سليمة: <span className="font-bold text-emerald-700">{batch.hatchedChicks}</span> / {batch.eggCount}
              </p>
              <p className="text-sm">
                ❌ بيض تالف: <span className="font-bold text-red-600">{m.unhatchedEggs ?? 0}</span>
              </p>
              <p className="text-sm">
                نسبة الخروج: <span className="font-bold text-blue-700">{formatPercent(m.overallHatchRate)}</span>
              </p>
              {m.hasCandling && (
                <p className="text-xs text-slate-600">
                  من المخصب: <span className="font-bold">{formatPercent(m.fertileHatchRate)}</span>
                </p>
              )}
              <button
                onClick={() => setShowHatch(true)}
                className="mt-2 text-xs text-emerald-600 hover:underline font-medium"
              >
                تعديل نتيجة الفقس
              </button>
            </div>
          ) : (
            <button
              onClick={() => setShowHatch(true)}
              className="mt-2 w-full py-2 rounded-lg text-sm font-medium transition bg-emerald-600 text-white hover:bg-emerald-700"
            >
              تسجيل نتائج الفقس
            </button>
          )}
        </Card>
      </div>

      {/* Financial Summary */}
      <Card className="p-5 mb-6">
        <h2 className="font-bold text-slate-800 mb-4">💰 الحساب المالي للدفعة</h2>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <div className="bg-slate-50 rounded-lg p-3 text-center">
            <p className="text-xs text-slate-500">تكلفة البيض ({batch.eggCount})</p>
            <p className="text-lg font-bold text-slate-800">{formatCurrency(batch.eggCost || 0, sym)}</p>
          </div>
          <div className="bg-slate-50 rounded-lg p-3 text-center">
            <p className="text-xs text-slate-500">الكهرباء</p>
            <p className="text-lg font-bold text-slate-800">{formatCurrency(batch.electricityCost, sym)}</p>
          </div>
          <div className="bg-slate-50 rounded-lg p-3 text-center">
            <p className="text-xs text-slate-500">التنظيف</p>
            <p className="text-lg font-bold text-slate-800">{formatCurrency(batch.cleaningCost, sym)}</p>
          </div>
          <div className="bg-blue-50 rounded-lg p-3 text-center">
            <p className="text-xs text-blue-600 font-medium">إجمالي التكلفة</p>
            <p className="text-lg font-bold text-blue-800">{formatCurrency(m.totalCost, sym)}</p>
          </div>
          <div className="bg-slate-50 rounded-lg p-3 text-center">
            <p className="text-xs text-slate-500">تكلفة البيضة</p>
            <p className="text-lg font-bold text-slate-800">{formatCurrency(m.costPerEgg, sym)}</p>
          </div>
        </div>
        <div className="mb-4 p-3 rounded-lg bg-blue-50/60 border border-blue-100 text-xs text-slate-700">
          <span className="font-bold text-blue-900">🥚 مصادر البيض: </span>
          <span>{formatEggSourcesDisplay(batch)}</span>
        </div>
        {m.costPerChick !== null && (
          <div className="mt-4 bg-emerald-50 rounded-lg p-4 text-center">
            <p className="text-sm text-emerald-700">تكلفة الكتكوت الواحد في اليوم الأول</p>
            <p className="text-2xl font-bold text-emerald-800">{formatCurrency(m.costPerChick, sym)}</p>
          </div>
        )}
        {batch.notes && (
          <div className="mt-4 p-3 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-600">
            <span className="font-bold text-slate-700">ملاحظات: </span>
            {batch.notes}
          </div>
        )}
      </Card>

      {/* Unified Chick Vaccination Schedule for this Hatch */}
      {m.hasHatch && (batch.hatchedChicks ?? 0) > 0 && (() => {
        const linked = resolveLinkedVaccinationTargets(
          { incubatorBatch: batch },
          {
            incubatorBatches: [batch],
            rearingBatches,
            flockGroups,
          }
        );
        return (
          <VaccinationScheduleCard
            title={`جدول تلقيحات كتاكيت التفقيسة ${batch.batchCode}`}
            subtitle="جدول التحصينات من اليوم الأول للفقس إلى الأسبوع 18 بالتاريخ المجدول وحالة التنفيذ، مربوط مباشرة بالتربية والقطيع العام"
            targetName={linked.displayTargetName}
            anchorDate={linked.anchorDate}
            liveAgeWeeks={linked.liveAgeWeeks}
            rearingBatchId={linked.rearingBatchId}
            flockGroupId={linked.flockGroupId}
            rearingBatchCode={linked.rearingBatch?.batchCode}
            flockGroupName={linked.flockGroup?.name}
            incubatorBatchCode={batch.batchCode}
            records={vaccinations}
            currencySymbol={sym}
            onChanged={loadData}
          />
        );
      })()}

      {/* Transfer Button (if hatched or not yet synced to Flock/Rearing) */}
      {(batch.hatchedChicks ?? 0) > 0 && (!syncStatus.syncedToFlock || !syncStatus.syncedToRearing) && (
        <Card className="p-5 bg-gradient-to-l from-blue-50 to-white border-blue-200">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div>
              <h3 className="font-bold text-slate-800">ترحيل الدفعة إلى القطيع العام وقسم التربية</h3>
              <p className="text-sm text-slate-500">
                {batch.hatchedChicks} كتكوت جاهز للإدراج في القطيع العام ({syncStatus.syncedToFlock ? 'مضاف' : 'غير مضاف'}) والتربية ({syncStatus.syncedToRearing ? 'مضاف' : 'غير مضاف'})
              </p>
            </div>
            <button
              onClick={() => setShowTransfer(true)}
              className="flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 transition"
            >
              <Truck className="w-5 h-5" />
              إضافة للقطيع العام والتربية
            </button>
          </div>
        </Card>
      )}

      {/* Full Edit Modal */}
      <Modal isOpen={showEdit} onClose={() => setShowEdit(false)} title="تعديل معطيات الدفعة" size="md">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">رمز الدفعة</label>
              <input type="text" value={editForm.batchCode} onChange={e => setEditForm(p => ({ ...p, batchCode: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">تاريخ الوضع</label>
              <input type="date" value={editForm.startDate} onChange={e => setEditForm(p => ({ ...p, startDate: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
          </div>
          <EggSourcesEditor
            entries={editForm.eggSources}
            currencySymbol={sym}
            productions={productions}
            sales={sales}
            batchCode={editForm.batchCode}
            deductionStrategy={deductionStrategy}
            onStrategyChange={setDeductionStrategy}
            previousEntries={batch.eggSources}
            onChange={(entries) => {
              const s = summarizeEggSources(entries);
              setEditForm((p) => ({
                ...p,
                eggSources: entries,
                eggCount: s.eggCount,
                eggCost: s.eggCost,
                eggSource: s.eggSource,
              }));
            }}
          />
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">تكلفة الكهرباء ({sym})</label>
              <input type="number" value={editForm.electricityCost} onChange={e => setEditForm(p => ({ ...p, electricityCost: +e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">تكلفة التنظيف ({sym})</label>
              <input type="number" value={editForm.cleaningCost} onChange={e => setEditForm(p => ({ ...p, cleaningCost: +e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">الحالة</label>
              <select value={editForm.status} onChange={e => setEditForm(p => ({ ...p, status: e.target.value as BatchStatus }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                <option value="incubating">في الفقاسة</option>
                <option value="hatched">تم الفقس</option>
                <option value="transferred">تم النقل للتربية</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">المخصب</label>
              <input
                type="number"
                value={editForm.fertilizedCount ?? ''}
                onChange={e => setEditForm(p => ({ ...p, fertilizedCount: e.target.value === '' ? undefined : +e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">الكتاكيت الخارجة</label>
              <input
                type="number"
                value={editForm.hatchedChicks ?? ''}
                onChange={e => setEditForm(p => ({ ...p, hatchedChicks: e.target.value === '' ? undefined : +e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">البيض التالف</label>
              <input
                type="number"
                value={editForm.spoiledEggs ?? ''}
                onChange={e => setEditForm(p => ({ ...p, spoiledEggs: e.target.value === '' ? undefined : +e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">ملاحظات</label>
            <textarea value={editForm.notes} onChange={e => setEditForm(p => ({ ...p, notes: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg" rows={2} />
          </div>
          <div className="flex gap-3 pt-2">
            <button onClick={() => setShowEdit(false)} className="flex-1 py-3 border border-slate-300 text-slate-700 rounded-xl font-bold hover:bg-slate-50 transition">
              إلغاء
            </button>
            <button
              onClick={saveEdit}
              disabled={editInternalStockCheck.exceedsStock || savingAction}
              className="flex-1 py-3 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              حفظ التعديلات
            </button>
          </div>
        </div>
      </Modal>

      {/* Candling Modal */}
      <Modal isOpen={showCandling} onClose={() => setShowCandling(false)} title="تسجيل نتائج الفحص الضوئي" size="sm">
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">عدد البيض المخصب</label>
            <input type="number" max={batch.eggCount} value={candlingForm.fertilizedCount} onChange={e => setCandlingForm({ fertilizedCount: +e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            <p className="text-xs text-slate-400 mt-1">من أصل {batch.eggCount} بيضة</p>
          </div>
          <div className="bg-blue-50 rounded-lg p-3 text-center">
            <span className="text-sm text-blue-700 font-bold">
              نسبة الإخصاب: {batch.eggCount > 0 ? formatPercent(clampPercent((candlingForm.fertilizedCount / batch.eggCount) * 100)) : '0%'}
            </span>
          </div>
          <button onClick={saveCandling} className="w-full py-3 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 transition">حفظ</button>
        </div>
      </Modal>

      {/* Hatch Modal */}
      <Modal isOpen={showHatch} onClose={() => setShowHatch(false)} title="تسجيل نتائج الفقس" size="sm">
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">عدد الكتاكيت التي خرجت سليمة</label>
            <input
              type="number"
              min={0}
              max={batch.eggCount}
              value={hatchForm.hatchedChicks}
              onChange={e => {
                const chicks = Math.max(0, Math.min(batch.eggCount, +e.target.value || 0));
                setHatchForm(p => ({
                  ...p,
                  hatchedChicks: chicks,
                  spoiledEggs: p.spoiledTouched ? p.spoiledEggs : Math.max(0, batch.eggCount - chicks),
                }));
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">البيض التالف / الكابس</label>
            <input
              type="number"
              min={0}
              max={batch.eggCount}
              value={hatchForm.spoiledEggs}
              onChange={e =>
                setHatchForm(p => ({
                  ...p,
                  spoiledEggs: Math.max(0, +e.target.value || 0),
                  spoiledTouched: true,
                }))
              }
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="bg-emerald-50 rounded-lg p-3 space-y-1 text-sm">
            <div className="flex justify-between font-bold text-emerald-800">
              <span>نسبة التي خرجت (من الإجمالي):</span>
              <span>{formatPercent(hatchModalOverallRate)}</span>
            </div>
            {hatchModalFertileRate !== null && (
              <div className="flex justify-between text-xs text-emerald-700">
                <span>نسبة الفقس من المخصب ({hatchModalFertileBase}):</span>
                <span className="font-bold">{formatPercent(hatchModalFertileRate)}</span>
              </div>
            )}
            {hatchForm.hatchedChicks > 0 && (
              <div className="flex justify-between text-xs text-emerald-700">
                <span>تكلفة الكتكوت الواحد:</span>
                <span className="font-bold">{formatCurrency(hatchModalCostPerChick, sym)}</span>
              </div>
            )}
          </div>
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-blue-50 border border-blue-200 cursor-pointer">
            <input
              type="checkbox"
              checked={hatchForm.syncToFlockAndRearing}
              onChange={e => setHatchForm(p => ({ ...p, syncToFlockAndRearing: e.target.checked }))}
              className="mt-1 rounded text-blue-600"
            />
            <span className="text-xs font-medium text-blue-900">
              إضافة الكتاكيت تلقائياً إلى القطيع العام وإنشاء دفعة تربية جديدة وتحديث الأصول.
            </span>
          </label>
          <button
            onClick={saveHatch}
            disabled={savingAction}
            className="w-full py-3 bg-emerald-600 text-white rounded-xl font-bold hover:bg-emerald-700 disabled:opacity-60 transition"
          >
            {savingAction ? 'جاري الحفظ...' : 'حفظ وتحديث الحالة'}
          </button>
        </div>
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        isOpen={showDelete}
        onClose={() => setShowDelete(false)}
        onConfirm={deleteBatch}
        title="حذف دفعة الفقاسة"
        message={`هل أنت متأكد من حذف الدفعة "${batch.batchCode}" نهائياً؟ سيتم مسح بياناتها بالكامل.`}
        confirmLabel="تأكيد الحذف"
        confirmColor="red"
      />

      {/* Transfer Confirmation */}
      <ConfirmDialog
        isOpen={showTransfer}
        onClose={() => setShowTransfer(false)}
        onConfirm={transferToRearingAndFlock}
        title="تأكيد الإضافة للقطيع العام والتربية"
        message={`سيتم إدراج ${batch.hatchedChicks} كتكوت في القطيع العام (مجموعة كتاكيت) وإنشاء/ربط دفعة التربية تلقائياً. هل تريد المتابعة؟`}
        confirmLabel="إضافة وترحيل الآن"
      />
    </AppShell>
  );
}
