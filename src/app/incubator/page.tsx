'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { Card, Badge, Modal, EmptyState, LoadingSpinner, ConfirmDialog } from '@/components/ui';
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
import {
  getCompletedScheduleMap,
  resolveLinkedVaccinationTargets,
} from '@/lib/vaccination-helpers';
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
import { BATCH_STATUS_LABELS, DEFAULT_VACCINATION_SCHEDULE } from '@/lib/types';
import {
  formatCurrency,
  formatDate,
  formatPercent,
  generateBatchCode,
  todayISO,
  cn,
} from '@/lib/utils';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  DollarSign,
  Edit2,
  Egg,
  Plus,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';

const statusColors: Record<BatchStatus, 'amber' | 'green' | 'blue'> = {
  incubating: 'amber',
  hatched: 'green',
  transferred: 'blue',
};

export default function IncubatorPage() {
  const [batches, setBatches] = useState<IncubatorBatch[]>([]);
  const [flockGroups, setFlockGroups] = useState<FlockGroup[]>([]);
  const [flockMovements, setFlockMovements] = useState<FlockMovement[]>([]);
  const [rearingBatches, setRearingBatches] = useState<RearingBatch[]>([]);
  const [vaccinations, setVaccinations] = useState<VaccinationRecord[]>([]);
  const [productions, setProductions] = useState<DailyProduction[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [deductionStrategy, setDeductionStrategy] = useState<'oldest' | 'newest'>('oldest');
  const [editingPreviousSources, setEditingPreviousSources] = useState<IncubatorEggSourceEntry[] | undefined>(undefined);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<BatchStatus | 'all'>('all');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [syncingBatchId, setSyncingBatchId] = useState<number | null>(null);

  // Create / Edit modal state
  const [showForm, setShowForm] = useState(false);
  const [editingBatchId, setEditingBatchId] = useState<number | null>(null);
  const [form, setForm] = useState({
    batchCode: generateBatchCode('F'),
    startDate: todayISO(),
    eggCount: 71,
    eggSource: 'external' as 'internal' | 'external' | 'mixed',
    eggSources: [
      { sourceType: 'external', sourceName: 'شراء خارجي', eggCount: 71, eggCost: 0 },
    ] as IncubatorEggSourceEntry[],
    eggCost: 0,
    electricityCost: 60,
    cleaningCost: 20,
    status: 'incubating' as BatchStatus,
    fertilizedCount: undefined as number | undefined,
    hatchedChicks: undefined as number | undefined,
    spoiledEggs: undefined as number | undefined,
    notes: '',
  });

  // Quick Hatch Modal right on /incubator
  const [hatchTarget, setHatchTarget] = useState<IncubatorBatch | null>(null);
  const [hatchForm, setHatchForm] = useState({
    hatchedChicks: 0,
    spoiledEggs: 0,
    spoiledTouched: false,
    syncToFlockAndRearing: true,
  });
  const [savingHatch, setSavingHatch] = useState(false);

  // Delete modal state
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null);

  const fetchSnapshot = useCallback(async () => {
    const [s, b, fg, fm, rb, vax, prods, sl] = await Promise.all([
      getSettings(),
      db.incubatorBatches.orderBy('startDate').reverse().toArray(),
      db.flockGroups.toArray(),
      db.flockMovements.toArray(),
      db.rearingBatches.toArray(),
      db.vaccinationRecords.toArray(),
      db.dailyProduction.toArray(),
      db.sales.toArray(),
    ]);
    return { s, b, fg, fm, rb, vax, prods, sl };
  }, []);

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
      b: IncubatorBatch[];
      fg: FlockGroup[];
      fm: FlockMovement[];
      rb: RearingBatch[];
      vax: VaccinationRecord[];
      prods: DailyProduction[];
      sl: Sale[];
    }) => {
      setSettings(s);
      setBatches(b);
      setFlockGroups(fg);
      setFlockMovements(fm);
      setRearingBatches(rb);
      setVaccinations(vax);
      setProductions(prods);
      setSales(sl);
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

  function openCreateModal() {
    setEditingBatchId(null);
    setEditingPreviousSources(undefined);
    const defaultCount = settings?.incubatorCapacity || 71;
    setForm({
      batchCode: generateBatchCode('F'),
      startDate: todayISO(),
      eggCount: defaultCount,
      eggSource: 'external',
      eggSources: [
        { sourceType: 'external', sourceName: 'شراء خارجي', eggCount: defaultCount, eggCost: 0 },
      ],
      eggCost: 0,
      electricityCost: settings?.incubatorElectricityCost || 60,
      cleaningCost: settings?.incubatorCleaningCost || 20,
      status: 'incubating',
      fertilizedCount: undefined,
      hatchedChicks: undefined,
      spoiledEggs: undefined,
      notes: '',
    });
    setShowForm(true);
  }

  function openEditModal(batch: IncubatorBatch, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setEditingBatchId(batch.id || null);
    const normalized = normalizeEggSourcesForForm(batch);
    setEditingPreviousSources(normalized);
    setForm({
      batchCode: batch.batchCode,
      startDate: batch.startDate,
      eggCount: batch.eggCount,
      eggSource: batch.eggSource,
      eggSources: normalized,
      eggCost: batch.eggCost,
      electricityCost: batch.electricityCost,
      cleaningCost: batch.cleaningCost,
      status: batch.status,
      fertilizedCount: batch.fertilizedCount ?? undefined,
      hatchedChicks: batch.hatchedChicks ?? undefined,
      spoiledEggs: batch.spoiledEggs ?? undefined,
      notes: batch.notes || '',
    });
    setShowForm(true);
  }

  function openHatchModal(batch: IncubatorBatch, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const initialChicks = batch.hatchedChicks ?? 0;
    const initialSpoiled =
      batch.spoiledEggs ?? (batch.hatchedChicks != null ? Math.max(0, batch.eggCount - batch.hatchedChicks) : 0);
    setHatchTarget(batch);
    setHatchForm({
      hatchedChicks: initialChicks,
      spoiledEggs: initialSpoiled,
      spoiledTouched: batch.spoiledEggs != null,
      syncToFlockAndRearing: true,
    });
  }

  const formInternalStockCheck = useMemo(
    () =>
      verifyInternalEggStockAvailability(
        form.eggSources,
        productions,
        sales,
        editingBatchId ? editingPreviousSources : undefined
      ),
    [form.eggSources, productions, sales, editingBatchId, editingPreviousSources]
  );

  async function saveBatch() {
    if (formInternalStockCheck.exceedsStock) {
      showToast(
        'error',
        `لا يمكن الحفظ: عدد البيض المطلوب من الإنتاج الداخلي (${formInternalStockCheck.pendingNeeded}) يتجاوز البيض غير المباع حالياً (${formInternalStockCheck.effectiveAvailableUnsold} بيضة).`
      );
      return;
    }

    const sourceSummary = summarizeEggSources(form.eggSources);
    const eggCount = sourceSummary.eggCount > 0 ? sourceSummary.eggCount : Math.max(0, Number(form.eggCount) || 0);
    const eggCost = sourceSummary.normalizedSources.length > 0 ? sourceSummary.eggCost : Number(form.eggCost);
    const eggSource = sourceSummary.normalizedSources.length > 0 ? sourceSummary.eggSource : form.eggSource;
    const fertilized =
      form.fertilizedCount !== undefined ? Math.max(0, Number(form.fertilizedCount)) : undefined;
    const hatched =
      form.hatchedChicks !== undefined ? Math.max(0, Number(form.hatchedChicks)) : undefined;
    const spoiled =
      form.spoiledEggs !== undefined
        ? Math.max(0, Number(form.spoiledEggs))
        : hatched !== undefined
          ? Math.max(0, eggCount - hatched)
          : undefined;

    const fertilityRate =
      fertilized !== undefined && eggCount > 0
        ? clampPercent((fertilized / eggCount) * 100)
        : undefined;
    const baseForHatch = fertilized && fertilized > 0 ? fertilized : eggCount;
    const hatchRate =
      hatched !== undefined && baseForHatch > 0
        ? clampPercent((hatched / baseForHatch) * 100)
        : undefined;
    const totalCost = eggCost + Number(form.electricityCost) + Number(form.cleaningCost);
    const costPerChick =
      hatched !== undefined && hatched > 0 ? Math.round((totalCost / hatched) * 100) / 100 : undefined;

    try {
      const deductionRes = await applyInternalEggDeductionsForBatch(
        sourceSummary.normalizedSources,
        form.batchCode,
        deductionStrategy,
        undefined,
        editingBatchId ? editingPreviousSources : undefined
      );
      const finalSources = deductionRes.updatedEntries;

      if (editingBatchId) {
        await db.incubatorBatches.update(editingBatchId, {
          batchCode: form.batchCode,
          startDate: form.startDate,
          eggCount,
          eggSource,
          eggSources: finalSources,
          eggCost,
          electricityCost: Number(form.electricityCost),
          cleaningCost: Number(form.cleaningCost),
          status: form.status,
          fertilizedCount: fertilized,
          fertilityRate,
          hatchedChicks: hatched,
          spoiledEggs: spoiled,
          hatchRate,
          totalCost,
          costPerChick,
          notes: form.notes,
        });
      } else {
        await db.incubatorBatches.add({
          batchCode: form.batchCode,
          startDate: form.startDate,
          eggCount,
          eggSource,
          eggSources: finalSources,
          eggCost,
          electricityCost: Number(form.electricityCost),
          cleaningCost: Number(form.cleaningCost),
          status: form.status,
          fertilizedCount: fertilized,
          fertilityRate,
          hatchedChicks: hatched,
          spoiledEggs: spoiled,
          hatchRate,
          totalCost,
          costPerChick,
          notes: form.notes,
          createdAt: todayISO(),
        });
      }

      setShowForm(false);
      await loadData();
      const deductNote =
        deductionRes.totalDeducted > 0
          ? ` وتم اقتطاع ${deductionRes.totalDeducted} بيضة من مخزون الإنتاج اليومي.`
          : '';
      showToast(
        'success',
        (editingBatchId ? 'تم تحديث معطيات الدفعة بنجاح' : 'تم إنشاء دفعة الفقاسة بنجاح') + deductNote
      );
    } catch (err) {
      console.error(err);
      showToast('error', extractUserErrorMessage(err, 'تعذر حفظ بيانات دفعة الفقاسة'));
    }
  }

  async function submitHatchModal() {
    if (!hatchTarget?.id) return;
    setSavingHatch(true);
    try {
      const res = await saveIncubatorHatchResult(hatchTarget, {
        hatchedChicks: hatchForm.hatchedChicks,
        spoiledEggs: hatchForm.spoiledEggs,
        syncToFlockAndRearing: hatchForm.syncToFlockAndRearing,
      });
      setHatchTarget(null);
      await loadData();
      if (res.syncResult && res.syncResult.addedChicks > 0) {
        showToast(
          'success',
          `تم تسجيل خروج ${res.syncResult.addedChicks} كتكوت (${res.overallHatchRate}% من البيض) وإضافتها للقطيع العام والتربية.`
        );
      } else {
        showToast(
          'success',
          `تم تسجيل نتائج الفقس: نسبة الخروج ${res.overallHatchRate}% من إجمالي البيض.`
        );
      }
    } catch (err) {
      console.error(err);
      showToast('error', 'حدث خطأ أثناء حفظ نتائج الفقس');
    } finally {
      setSavingHatch(false);
    }
  }

  async function handleQuickSyncToFlock(batch: IncubatorBatch, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!batch.id) return;
    setSyncingBatchId(batch.id);
    try {
      const res = await syncIncubatorBatchToFlockAndRearing(batch, {
        createRearing: true,
      });
      await loadData();
      if (res.addedChicks > 0) {
        showToast(
          'success',
          `تمت إضافة ${res.addedChicks} كتكوت من الدفعة ${batch.batchCode} إلى القطيع العام والتربية بنجاح.`
        );
      } else if (res.alreadyInFlock) {
        showToast('success', `دفعة ${batch.batchCode} مضافة مسبقاً للقطيع العام.`);
      }
    } catch (err) {
      console.error(err);
      showToast('error', 'تعذر مزامنة الكتاكيت مع القطيع العام');
    } finally {
      setSyncingBatchId(null);
    }
  }

  function promptDelete(batchId: number, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setDeleteTargetId(batchId);
  }

  async function confirmDelete() {
    if (!deleteTargetId) return;
    try {
      const targetBatch = batches.find((b) => b.id === deleteTargetId);
      const restored = targetBatch ? await restoreInternalEggDeductionsForBatch(targetBatch) : 0;
      await db.incubatorBatches.delete(deleteTargetId);
      setDeleteTargetId(null);
      await loadData();
      showToast(
        'success',
        restored > 0
          ? `تم حذف دفعة الفقاسة وإرجاع ${restored} بيضة إلى مخزون الإنتاج اليومي`
          : 'تم حذف دفعة الفقاسة'
      );
    } catch (err) {
      console.error(err);
      setDeleteTargetId(null);
      showToast('error', extractUserErrorMessage(err, 'تعذر حذف دفعة الفقاسة'));
    }
  }

  const summary = useMemo(() => {
    let totalEggs = 0;
    let totalHatched = 0;
    let eggsForHatchedBatches = 0;
    let overdueOrDueCount = 0;
    let unsyncedToFlockCount = 0;
    let totalCost = 0;
    let incubatingCount = 0;

    for (const b of batches) {
      const m = getIncubatorBatchMetrics(b);
      const sync = getBatchFlockSyncStatus(b, flockGroups, flockMovements, rearingBatches);
      totalEggs += b.eggCount || 0;
      totalCost += m.totalCost;
      if (b.status === 'incubating') incubatingCount += 1;
      if (m.isReadyToHatch) overdueOrDueCount += 1;
      if (sync.needsFlockSync) unsyncedToFlockCount += 1;
      if (m.hasHatch) {
        totalHatched += b.hatchedChicks || 0;
        eggsForHatchedBatches += b.eggCount || 0;
      }
    }

    const avgOverallHatchRate =
      eggsForHatchedBatches > 0
        ? clampPercent((totalHatched / eggsForHatchedBatches) * 100)
        : 0;
    const avgCostPerChick =
      totalHatched > 0 ? Math.round((totalCost / totalHatched) * 100) / 100 : 0;

    return {
      totalEggs,
      totalHatched,
      incubatingCount,
      overdueOrDueCount,
      unsyncedToFlockCount,
      totalCost,
      avgOverallHatchRate,
      avgCostPerChick,
    };
  }, [batches, flockGroups, flockMovements, rearingBatches]);

  const filtered = filter === 'all' ? batches : batches.filter(b => b.status === filter);
  const sym = settings?.currencySymbol || 'د.م';

  if (loading) return <AppShell><LoadingSpinner /></AppShell>;

  const hatchModalOverallRate =
    hatchTarget && hatchTarget.eggCount > 0
      ? clampPercent((hatchForm.hatchedChicks / hatchTarget.eggCount) * 100)
      : 0;
  const hatchModalFertileBase =
    hatchTarget?.fertilizedCount != null && hatchTarget.fertilizedCount > 0
      ? hatchTarget.fertilizedCount
      : null;
  const hatchModalFertileRate = hatchModalFertileBase
    ? clampPercent((hatchForm.hatchedChicks / hatchModalFertileBase) * 100)
    : null;
  const hatchModalCostPerChick =
    hatchTarget && hatchForm.hatchedChicks > 0
      ? ((hatchTarget.eggCost || 0) + hatchTarget.electricityCost + hatchTarget.cleaningCost) /
        hatchForm.hatchedChicks
      : 0;

  return (
    <AppShell>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-black text-slate-800 flex items-center gap-2">
            <span>تسيير الفقاسة والتفقيس</span>
            <span className="text-2xl">🥚</span>
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            متابعة أيام التحضين (حتى بعد اليوم 21)، نسبة خروج الكتاكيت، والربط المباشر مع القطيع العام والتربية
          </p>
        </div>
        <button
          onClick={openCreateModal}
          className="flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 shadow-sm transition"
        >
          <Plus className="w-5 h-5" />
          دفعة فقاسة جديدة
        </button>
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

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Card className="p-4 bg-gradient-to-br from-blue-50 to-white border-blue-200">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold text-blue-700">الدفعات والبيض</span>
            <span className="p-1.5 bg-blue-100 rounded-lg text-blue-600">
              <Egg className="w-4 h-4" />
            </span>
          </div>
          <p className="text-2xl font-black text-blue-950">{summary.totalEggs} <span className="text-xs font-semibold text-slate-500">بيضة</span></p>
          <p className="text-xs text-slate-500 mt-1">
            {batches.length} دفعة ({summary.incubatingCount} قيد التحضين)
          </p>
        </Card>

        <Card className="p-4 bg-gradient-to-br from-emerald-50 to-white border-emerald-200">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold text-emerald-700">الكتاكيت ونسبة الخروج</span>
            <span className="p-1.5 bg-emerald-100 rounded-lg text-emerald-600">
              <Sparkles className="w-4 h-4" />
            </span>
          </div>
          <p className="text-2xl font-black text-emerald-950">
            {summary.totalHatched}{' '}
            <span className="text-sm font-bold text-emerald-700">
              ({formatPercent(summary.avgOverallHatchRate)})
            </span>
          </p>
          <p className="text-xs text-slate-500 mt-1">متوسط نسبة الخروج من إجمالي البيض</p>
        </Card>

        <Card
          className={cn(
            'p-4 bg-gradient-to-br to-white',
            summary.overdueOrDueCount > 0 || summary.unsyncedToFlockCount > 0
              ? 'from-amber-50 border-amber-300'
              : 'from-slate-50 border-slate-200'
          )}
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold text-amber-800">جاهزة / غير مضافة للقطيع</span>
            <span className="p-1.5 bg-amber-100 rounded-lg text-amber-700">
              <Users className="w-4 h-4" />
            </span>
          </div>
          <p className="text-2xl font-black text-amber-950">
            {summary.overdueOrDueCount + summary.unsyncedToFlockCount}
          </p>
          <p className="text-xs text-slate-600 mt-1">
            {summary.overdueOrDueCount} أتمت 21 يوماً • {summary.unsyncedToFlockCount} غير مضافة للقطيع
          </p>
        </Card>

        <Card className="p-4 bg-gradient-to-br from-slate-50 to-white border-slate-200">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold text-slate-700">تكلفة الفقاسة الكلية</span>
            <span className="p-1.5 bg-slate-200/70 rounded-lg text-slate-700">
              <DollarSign className="w-4 h-4" />
            </span>
          </div>
          <p className="text-2xl font-black text-slate-900">{formatCurrency(summary.totalCost, sym)}</p>
          <p className="text-xs text-slate-500 mt-1">
            {summary.totalHatched > 0
              ? `متوسط التكلفة: ${formatCurrency(summary.avgCostPerChick, sym)} / كتكوت`
              : 'بانتظار تسجيل الكتاكيت الخارجة'}
          </p>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2 mb-6">
        {(['all', 'incubating', 'hatched', 'transferred'] as const).map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={cn(
              'px-4 py-2 rounded-xl text-sm font-bold transition',
              filter === f
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            )}
          >
            {f === 'all' ? `الكل (${batches.length})` : BATCH_STATUS_LABELS[f]}
          </button>
        ))}
      </div>

      {/* Batches Grid */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Egg className="w-16 h-16" />}
          title="لا توجد دفعات"
          description="أنشئ أول دفعة فقاسة لبدء التتبع"
          action={{ label: 'إنشاء دفعة', onClick: openCreateModal }}
        />
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map(batch => {
            const m = getIncubatorBatchMetrics(batch);
            const sync = getBatchFlockSyncStatus(batch, flockGroups, flockMovements, rearingBatches);

            return (
              <div key={batch.id} className="relative group">
                <Link href={`/incubator/${batch.id}`} className="block h-full">
                  <Card className="p-5 hover:shadow-md transition-shadow h-full flex flex-col justify-between border-slate-200">
                    <div>
                      {/* Card Title & Badges */}
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-2">
                          <span className="text-lg font-black text-slate-800">{batch.batchCode}</span>
                          {m.isOverdue && (
                            <Badge color="red">+{m.overdueDays} يوم عن الموعد</Badge>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge color={statusColors[batch.status]}>
                            {BATCH_STATUS_LABELS[batch.status]}
                          </Badge>
                          {m.hasHatch && (batch.hatchedChicks ?? 0) > 0 && (
                            <Badge color={sync.syncedToFlock ? 'green' : 'amber'}>
                              {sync.syncedToFlock ? '✓ بالقطيع العام' : '⚠ غير مضاف للقطيع'}
                            </Badge>
                          )}
                        </div>
                      </div>

                      {/* Timeline & Status Box (ALWAYS shown, including when day > 21!) */}
                      {batch.status === 'incubating' ? (
                        <div
                          className={cn(
                            'rounded-xl p-3.5 mb-4 border',
                            m.isOverdue
                              ? 'bg-red-50 border-red-200'
                              : m.day >= 19
                                ? 'bg-emerald-50 border-emerald-200'
                                : 'bg-amber-50 border-amber-200'
                          )}
                        >
                          <div className="flex items-center justify-between mb-1.5">
                            <span
                              className={cn(
                                'text-sm font-black flex items-center gap-1.5',
                                m.isOverdue
                                  ? 'text-red-800'
                                  : m.day >= 19
                                    ? 'text-emerald-800'
                                    : 'text-amber-900'
                              )}
                            >
                              <Clock className="w-4 h-4 shrink-0" />
                              {m.isOverdue
                                ? `اليوم ${m.day} (متجاوز لـ 21 يوماً بـ ${m.overdueDays} ${m.overdueDays === 1 ? 'يوم' : 'أيام'})`
                                : `اليوم ${m.day} من 21`}
                            </span>
                            <span
                              className={cn(
                                'text-xs font-bold',
                                m.isOverdue
                                  ? 'text-red-700'
                                  : m.day >= 19
                                    ? 'text-emerald-700'
                                    : 'text-amber-700'
                              )}
                            >
                              {m.isOverdue
                                ? 'حان وقت الفقس!'
                                : m.daysRemaining === 0
                                  ? 'يوم الفقس (21)'
                                  : `باقي ${m.daysRemaining} يوم`}
                            </span>
                          </div>
                          <div
                            className={cn(
                              'w-full rounded-full h-2.5 mb-2',
                              m.isOverdue
                                ? 'bg-red-200'
                                : m.day >= 19
                                  ? 'bg-emerald-200'
                                  : 'bg-amber-200'
                            )}
                          >
                            <div
                              className={cn(
                                'h-2.5 rounded-full transition-all',
                                m.isOverdue
                                  ? 'bg-red-600'
                                  : m.day >= 19
                                    ? 'bg-emerald-600'
                                    : 'bg-amber-500'
                              )}
                              style={{ width: `${m.progressPercent}%` }}
                            />
                          </div>
                          <p
                            className={cn(
                              'text-xs font-medium',
                              m.isOverdue
                                ? 'text-red-700'
                                : m.day >= 19
                                  ? 'text-emerald-700'
                                  : 'text-amber-800'
                            )}
                          >
                            {m.isOverdue
                              ? 'اكتملت فترة التحضين — سجّل عدد الكتاكيت التي خرجت ونسبة الفقس لإضافتها للقطيع العام.'
                              : m.phaseLabel}
                          </p>
                        </div>
                      ) : (
                        <div className="rounded-xl p-3.5 mb-4 bg-emerald-50 border border-emerald-200">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs font-bold text-emerald-800">
                              🐥 الكتاكيت التي خرجت
                            </span>
                            <span className="text-sm font-black text-emerald-900">
                              {batch.hatchedChicks ?? 0} / {batch.eggCount} بيضة
                            </span>
                          </div>
                          <div className="w-full bg-emerald-200 rounded-full h-2.5 mb-1.5">
                            <div
                              className="bg-emerald-600 h-2.5 rounded-full"
                              style={{ width: `${Math.min(100, m.overallHatchRate ?? 0)}%` }}
                            />
                          </div>
                          <div className="flex justify-between text-xs font-bold text-emerald-800">
                            <span>نسبة الخروج الكلية: {formatPercent(m.overallHatchRate)}</span>
                            {m.fertileHatchRate !== null && m.hasCandling && (
                              <span>من المخصب: {formatPercent(m.fertileHatchRate)}</span>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Full Metrics Grid */}
                      <div className="grid grid-cols-2 gap-2.5 text-xs mb-3">
                        <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                          <span className="text-slate-400 block">📅 تاريخ الوضع</span>
                          <span className="font-bold text-slate-800">{formatDate(batch.startDate)}</span>
                        </div>
                        <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                          <span className="text-slate-400 block">🐣 موعد الفقس (اليوم 21)</span>
                          <span className="font-bold text-slate-800">{formatDate(m.expectedDay21)}</span>
                        </div>
                        <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                          <span className="text-slate-400 block">🥚 البيض ومصادره</span>
                          <span className="font-bold text-slate-800 block">
                            {batch.eggCount} بيضة ({formatEggSourcesDisplay(batch)})
                          </span>
                          {Array.isArray(batch.eggSources) &&
                            batch.eggSources.some((s) => Array.isArray(s.allocatedRows) && s.allocatedRows.length > 0) && (
                              <span className="text-[10px] text-purple-700 font-medium block mt-1">
                                ✓ مقتطع من الإنتاج:{' '}
                                {batch.eggSources
                                  .flatMap((s) => s.allocatedRows || [])
                                  .map((r) => `${formatDate(r.date)} (${r.count})`)
                                  .join(' • ')}
                              </span>
                            )}
                        </div>
                        <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                          <span className="text-slate-400 block">💰 التكلفة الإجمالية</span>
                          <span className="font-bold text-slate-800">{formatCurrency(m.totalCost, sym)}</span>
                        </div>
                      </div>

                      {/* Additional Details List */}
                      <div className="space-y-1.5 text-xs text-slate-600">
                        <div className="flex justify-between">
                          <span>🔬 الفحص الضوئي (اليوم 7):</span>
                          {m.hasCandling ? (
                            <span className="font-bold text-blue-700">
                              {batch.fertilizedCount} / {batch.eggCount} ({formatPercent(m.fertilityRate)})
                            </span>
                          ) : (
                            <span className="text-slate-400">غير مسجل بعد</span>
                          )}
                        </div>
                        <div className="flex justify-between">
                          <span>🐥 نسبة التي خرجت:</span>
                          {m.hasHatch ? (
                            <span className="font-black text-emerald-700">
                              {batch.hatchedChicks} كتكوت ({formatPercent(m.overallHatchRate)})
                            </span>
                          ) : (
                            <span className="text-amber-700 font-semibold">بانتظار تسجيل الفقس</span>
                          )}
                        </div>
                        {m.hasHatch && m.unhatchedEggs !== null && (
                          <div className="flex justify-between">
                            <span>❌ بيض تالف / غير فاقس:</span>
                            <span className="font-bold text-red-600">
                              {m.unhatchedEggs} بيضة ({formatPercent(m.unhatchedRate)})
                            </span>
                          </div>
                        )}
                        {m.costPerChick !== null && (
                          <div className="flex justify-between">
                            <span>🏷️ تكلفة الكتكوت الواحد:</span>
                            <span className="font-bold text-slate-800">{formatCurrency(m.costPerChick, sym)}</span>
                          </div>
                        )}
                        {m.hasHatch && (batch.hatchedChicks ?? 0) > 0 && (() => {
                          const linked = resolveLinkedVaccinationTargets(
                            { incubatorBatch: batch },
                            { incubatorBatches: batches, rearingBatches, flockGroups }
                          );
                          const doneMap = getCompletedScheduleMap(vaccinations, {
                            rearingBatchId: linked.rearingBatchId,
                            flockGroupId: linked.flockGroupId,
                          });
                          const doneCount = DEFAULT_VACCINATION_SCHEDULE.filter((s) =>
                            doneMap.has(s.weekNumber)
                          ).length;
                          return (
                            <div className="flex justify-between pt-1 border-t border-slate-100">
                              <span>💉 تلقيحات التفقيسة:</span>
                              <span className="font-bold text-blue-700">
                                {doneCount} / {DEFAULT_VACCINATION_SCHEDULE.length} تم
                              </span>
                            </div>
                          );
                        })()}
                      </div>

                      {batch.notes && (
                        <p className="mt-3 text-xs text-slate-500 bg-slate-50 p-2 rounded-lg border border-slate-100 line-clamp-2">
                          {batch.notes}
                        </p>
                      )}
                    </div>

                    {/* Quick Action Buttons */}
                    <div className="mt-4 pt-3 border-t border-slate-100 space-y-2">
                      {batch.status === 'incubating' && (
                        <button
                          onClick={(e) => openHatchModal(batch, e)}
                          className={cn(
                            'w-full py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5',
                            m.isReadyToHatch
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm'
                              : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200'
                          )}
                        >
                          🐣 تسجيل نتائج الفقس والكتاكيت الخارجة
                        </button>
                      )}

                      {sync.needsFlockSync && (
                        <button
                          onClick={(e) => handleQuickSyncToFlock(batch, e)}
                          disabled={syncingBatchId === batch.id}
                          className="w-full py-2 px-3 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 transition flex items-center justify-center gap-1.5 shadow-sm"
                        >
                          <Users className="w-3.5 h-3.5" />
                          {syncingBatchId === batch.id
                            ? 'جاري الإضافة...'
                            : `إضافة ${batch.hatchedChicks} كتكوت للقطيع العام والتربية`}
                        </button>
                      )}

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs text-blue-600 font-bold">عرض التفاصيل ←</span>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={(e) => openEditModal(batch, e)}
                            title="تعديل الدفعة"
                            className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={(e) => promptDelete(batch.id!, e)}
                            title="حذف الدفعة"
                            className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </Card>
                </Link>
              </div>
            );
          })}
        </div>
      )}

      {/* Quick Hatch Recording Modal */}
      <Modal
        isOpen={hatchTarget !== null}
        onClose={() => setHatchTarget(null)}
        title={`تسجيل نتائج الفقس — ${hatchTarget?.batchCode || ''}`}
        size="sm"
      >
        {hatchTarget && (
          <div className="space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-600 flex justify-between">
              <span>إجمالي البيض الموضوع:</span>
              <span className="font-bold text-slate-800">{hatchTarget.eggCount} بيضة</span>
            </div>

            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">
                عدد الكتاكيت التي خرجت سليمة
              </label>
              <input
                type="number"
                min={0}
                max={hatchTarget.eggCount}
                value={hatchForm.hatchedChicks}
                onChange={(e) => {
                  const chicks = Math.max(0, Math.min(hatchTarget.eggCount, +e.target.value || 0));
                  setHatchForm((p) => ({
                    ...p,
                    hatchedChicks: chicks,
                    spoiledEggs: p.spoiledTouched
                      ? p.spoiledEggs
                      : Math.max(0, hatchTarget.eggCount - chicks),
                  }));
                }}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl font-bold text-slate-800"
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">
                البيض التالف / غير الفاقس
              </label>
              <input
                type="number"
                min={0}
                max={hatchTarget.eggCount}
                value={hatchForm.spoiledEggs}
                onChange={(e) =>
                  setHatchForm((p) => ({
                    ...p,
                    spoiledEggs: Math.max(0, +e.target.value || 0),
                    spoiledTouched: true,
                  }))
                }
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl"
              />
            </div>

            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 space-y-1.5 text-sm">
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
                onChange={(e) =>
                  setHatchForm((p) => ({ ...p, syncToFlockAndRearing: e.target.checked }))
                }
                className="mt-1 rounded text-blue-600"
              />
              <span className="text-xs font-medium text-blue-900 leading-relaxed">
                إضافة الكتاكيت تلقائياً إلى <strong>القطيع العام</strong> (مجموعة كتاكيت) وإنشاء{' '}
                <strong>دفعة تربية جديدة</strong> وتحديث تقييم الأصول.
              </span>
            </label>

            <button
              onClick={submitHatchModal}
              disabled={savingHatch}
              className="w-full py-3 bg-emerald-600 text-white rounded-xl font-bold hover:bg-emerald-700 disabled:opacity-60 transition"
            >
              {savingHatch ? 'جاري الحفظ والمزامنة...' : 'حفظ نتائج الفقس وإضافتها للقطيع'}
            </button>
          </div>
        )}
      </Modal>

      {/* New / Edit Batch Modal */}
      <Modal
        isOpen={showForm}
        onClose={() => setShowForm(false)}
        title={editingBatchId ? 'تعديل معطيات الدفعة' : 'إنشاء دفعة فقاسة جديدة'}
        size="md"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">رمز الدفعة</label>
              <input
                type="text"
                value={form.batchCode}
                onChange={e => setForm(p => ({ ...p, batchCode: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">تاريخ الوضع</label>
              <input
                type="date"
                value={form.startDate}
                onChange={e => setForm(p => ({ ...p, startDate: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <EggSourcesEditor
            entries={form.eggSources}
            currencySymbol={sym}
            productions={productions}
            sales={sales}
            batchCode={form.batchCode}
            deductionStrategy={deductionStrategy}
            onStrategyChange={setDeductionStrategy}
            previousEntries={editingBatchId ? editingPreviousSources : undefined}
            onChange={(entries) => {
              const s = summarizeEggSources(entries);
              setForm((p) => ({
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
              <label className="block text-sm font-medium text-slate-700 mb-1">
                تكلفة الكهرباء ({sym})
              </label>
              <input
                type="number"
                value={form.electricityCost}
                onChange={e => setForm(p => ({ ...p, electricityCost: +e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                تكلفة التنظيف ({sym})
              </label>
              <input
                type="number"
                value={form.cleaningCost}
                onChange={e => setForm(p => ({ ...p, cleaningCost: +e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">حالة الدفعة</label>
              <select
                value={form.status}
                onChange={e => setForm(p => ({ ...p, status: e.target.value as BatchStatus }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              >
                <option value="incubating">في الفقاسة</option>
                <option value="hatched">تم الفقس</option>
                <option value="transferred">تم النقل للتربية</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                البيض المخصب (اختياري)
              </label>
              <input
                type="number"
                placeholder="عدد البيض المخصب"
                value={form.fertilizedCount ?? ''}
                onChange={e =>
                  setForm(p => ({
                    ...p,
                    fertilizedCount: e.target.value === '' ? undefined : +e.target.value,
                  }))
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                الكتاكيت الخارجة (اختياري)
              </label>
              <input
                type="number"
                placeholder="عدد الكتاكيت السليمة"
                value={form.hatchedChicks ?? ''}
                onChange={e =>
                  setForm(p => ({
                    ...p,
                    hatchedChicks: e.target.value === '' ? undefined : +e.target.value,
                  }))
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                البيض التالف / غير الفاقس
              </label>
              <input
                type="number"
                placeholder="تلقائي إذا تُرك فارغاً"
                value={form.spoiledEggs ?? ''}
                onChange={e =>
                  setForm(p => ({
                    ...p,
                    spoiledEggs: e.target.value === '' ? undefined : +e.target.value,
                  }))
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">ملاحظات</label>
            <textarea
              value={form.notes}
              onChange={e => setForm(p => ({ ...p, notes: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              rows={2}
            />
          </div>
          <div className="flex gap-3 pt-2">
            <button
              onClick={() => setShowForm(false)}
              className="flex-1 py-3 border border-slate-300 text-slate-700 rounded-xl font-bold hover:bg-slate-50 transition"
            >
              إلغاء
            </button>
            <button
              onClick={saveBatch}
              disabled={formInternalStockCheck.exceedsStock}
              className="flex-1 py-3 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              {editingBatchId ? 'حفظ التعديلات' : 'إنشاء الدفعة'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={deleteTargetId !== null}
        onClose={() => setDeleteTargetId(null)}
        onConfirm={confirmDelete}
        title="حذف دفعة الفقاسة"
        message="هل أنت متأكد من رغبتك في حذف هذه الدفعة نهائياً؟ لا يمكن التراجع عن هذا الإجراء."
        confirmLabel="حذف نهائي"
        confirmColor="red"
      />
    </AppShell>
  );
}
