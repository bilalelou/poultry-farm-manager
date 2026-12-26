'use client';

import { useState, useEffect, useMemo } from 'react';
import AppShell from '@/components/AppShell';
import { Card, Badge, Modal, LoadingSpinner, ConfirmDialog, ToastBanner } from '@/components/ui';
import { db, getSettings } from '@/lib/db';
import { useActionToast } from '@/lib/use-action-toast';
import type { Expense, Settings, ExpenseCategory, FeedMovement, FeedStockType, FeedMovementType, FlockGroup } from '@/lib/types';
import { EXPENSE_CATEGORY_LABELS, EXPENSE_SCOPE_LABELS, EXPENSE_TYPE_LABELS, FEED_TYPE_LABELS, FEED_MOVEMENT_LABELS } from '@/lib/types';
import {
  calculateStockAdjustmentDelta,
  computeFeedInventory,
  computeRunningFeedBalanceMap,
} from '@/lib/feed-inventory';
import {
  classifyFeedExpense,
  extractFeedKgForExpense,
  inferFeedStockType,
  summarizeExpenses,
  summarizeFeedExpensesByTarget,
  FEED_TARGET_LABELS,
  type FeedTargetGroup,
} from '@/lib/expense-helpers';
import { formatCurrency, formatDate, formatNumber, todayISO, getMonthKey, ARABIC_MONTHS, cn } from '@/lib/utils';
import { Plus, Wallet, TrendingUp, Edit2, Trash2, Wheat, AlertTriangle, CheckCircle2 } from 'lucide-react';

export default function ExpensesPage() {
  const [tab, setTab] = useState<'expenses' | 'cashflow' | 'feedStock'>('expenses');
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [feedMovements, setFeedMovements] = useState<FeedMovement[]>([]);
  const [flockGroups, setFlockGroups] = useState<FlockGroup[]>([]);

  // Modal states
  const [showForm, setShowForm] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<number | null>(null);
  const [deleteExpenseId, setDeleteExpenseId] = useState<number | null>(null);

  // Filters
  const [filterScope, setFilterScope] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterFeedTarget, setFilterFeedTarget] = useState<'' | FeedTargetGroup>('');
  const [filterMonth, setFilterMonth] = useState('');

  // Form
  const [form, setForm] = useState({
    date: todayISO(),
    scope: 'general' as 'general' | 'batch' | 'foundation',
    type: 'operational' as 'operational' | 'capital',
    category: 'feed' as ExpenseCategory,
    description: '',
    quantity: 1,
    unitPrice: 0,
    notes: '',
    feedType: 'layer' as FeedStockType,
    feedKg: 50,
  });

  // Feed Movement & Stock Adjustment Modals
  const [showFeedModal, setShowFeedModal] = useState(false);
  const [editingFeedId, setEditingFeedId] = useState<number | null>(null);
  const [feedFormError, setFeedFormError] = useState('');
  const [deleteFeedId, setDeleteFeedId] = useState<number | null>(null);
  const [feedForm, setFeedForm] = useState({
    date: todayISO(),
    movementType: 'consumption' as FeedMovementType,
    feedType: 'layer' as FeedStockType,
    quantityKg: 0,
    cost: 0,
    notes: '',
  });

  const [showAdjustStockModal, setShowAdjustStockModal] = useState(false);
  const [adjustForm, setAdjustForm] = useState({
    date: todayISO(),
    feedType: 'layer' as FeedStockType,
    targetKg: 0,
    notes: '',
  });

  // Cash flow
  const [cashFlowData, setCashFlowData] = useState<Array<{ month: string; revenue: number; opExpenses: number; capExpenses: number; netFlow: number; cumBalance: number }>>([]);
  const { toast, dismissToast, runAction } = useActionToast();

  useEffect(() => { loadData(); }, []);

  async function loadData() {
    try {
      const [s, exp, sales, allExpenses, fm, fg] = await Promise.all([
        getSettings(),
        db.expenses.orderBy('date').reverse().toArray(),
        db.sales.toArray(),
        db.expenses.toArray(),
        db.feedMovements.toArray(),
        db.flockGroups.toArray(),
      ]);
      setSettings(s);
      setExpenses(exp);
      setFeedMovements(
        [...fm].sort((a, b) => b.date.localeCompare(a.date) || (b.id ?? 0) - (a.id ?? 0))
      );
      setFlockGroups(fg);

      // Build cash flow
      const monthMap = new Map<string, { revenue: number; opExp: number; capExp: number }>();

      sales.forEach(s => {
        const mk = getMonthKey(s.date);
        const existing = monthMap.get(mk) || { revenue: 0, opExp: 0, capExp: 0 };
        existing.revenue += s.total;
        monthMap.set(mk, existing);
      });
      allExpenses.forEach(e => {
        const mk = getMonthKey(e.date);
        const existing = monthMap.get(mk) || { revenue: 0, opExp: 0, capExp: 0 };
        if (e.type === 'capital' || e.scope === 'foundation') existing.capExp += e.total;
        else existing.opExp += e.total;
        monthMap.set(mk, existing);
      });

      const sortedMonths = Array.from(monthMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
      let cumBalance = 0;
      const cfData = sortedMonths.map(([m, d]) => {
        const net = d.revenue - d.opExp - d.capExp;
        cumBalance += net;
        const [y, mo] = m.split('-');
        return { month: `${ARABIC_MONTHS[parseInt(mo) - 1]} ${y}`, revenue: d.revenue, opExpenses: d.opExp, capExpenses: d.capExp, netFlow: net, cumBalance };
      });
      setCashFlowData(cfData);
    } catch (err) {
      console.error('Error loading expenses data:', err);
    } finally {
      setLoading(false);
    }
  }

  function openCreateModal() {
    setEditingExpenseId(null);
    setForm({
      date: todayISO(),
      scope: 'general',
      type: 'operational',
      category: 'feed',
      description: '',
      quantity: 1,
      unitPrice: 0,
      notes: '',
      feedType: 'layer',
      feedKg: 50,
    });
    setShowForm(true);
  }

  function openEditModal(exp: Expense) {
    setEditingExpenseId(exp.id || null);
    const hasLinkedMove = feedMovements.some(m => m.expenseId === exp.id && m.movementType === 'purchase');
    const inferredType = exp.category === 'feed' ? inferFeedStockType(exp, feedMovements) : 'layer';
    const linkedKg =
      exp.category === 'feed' && hasLinkedMove ? extractFeedKgForExpense(exp, feedMovements) : 0;
    setForm({
      date: exp.date,
      scope: exp.scope,
      type: exp.type,
      category: exp.category,
      description: exp.description,
      quantity: exp.quantity,
      unitPrice: exp.unitPrice,
      notes: exp.notes || '',
      feedType: inferredType,
      feedKg: linkedKg,
    });
    setShowForm(true);
  }

  function applyFeedTargetTagToNotes(notes: string, feedType: FeedStockType): string {
    const cleaned = (notes || '').replace(/\s*\|\s*\[تصنيف العلف:[^\]]*\]|\[تصنيف العلف:[^\]]*\]\s*/g, '').trim();
    const tagLabel =
      feedType === 'layer' || feedType === 'preLayer' ? 'دجاج / بياض' : 'كتاكيت / ديمارج';
    const tag = `[تصنيف العلف: ${tagLabel}]`;
    return cleaned ? `${cleaned} | ${tag}` : tag;
  }

  async function saveExpense() {
    const total = form.quantity * form.unitPrice;
    const { feedType, feedKg, ...expenseData } = form;
    const ok = await runAction(
      async () => {
        if (editingExpenseId) {
          const linkedMoves = feedMovements.filter(m => m.expenseId === editingExpenseId);
          const nextNotes =
            form.category === 'feed' && linkedMoves.length === 0
              ? applyFeedTargetTagToNotes(expenseData.notes, feedType)
              : expenseData.notes;

          await db.expenses.update(editingExpenseId, {
            ...expenseData,
            notes: nextNotes,
            total,
          });
          // مزامنة حركة العلف المرتبطة إن وُجدت حتى يبقى المخزون مطابقاً للمصاريف
          if (linkedMoves.length > 0) {
            for (const mv of linkedMoves) {
              if (!mv.id) continue;
              await db.feedMovements.update(mv.id, {
                date: form.date,
                cost: form.category === 'feed' ? total : 0,
                notes: form.description || mv.notes,
                ...(form.category === 'feed'
                  ? {
                      feedType,
                      ...(feedKg > 0 ? { quantityKg: Number(feedKg) } : {}),
                    }
                  : {}),
              });
            }
          } else if (form.category === 'feed' && feedKg > 0) {
            await db.feedMovements.add({
              date: form.date,
              movementType: 'purchase',
              feedType,
              quantityKg: Number(feedKg),
              cost: total,
              expenseId: editingExpenseId,
              notes: form.description || 'شراء علف من المصاريف',
            });
          }
        } else {
          const createdId = await db.expenses.add({
            ...expenseData,
            total,
          });
          if (form.category === 'feed' && feedKg > 0) {
            await db.feedMovements.add({
              date: form.date,
              movementType: 'purchase',
              feedType,
              quantityKg: Number(feedKg),
              cost: total,
              expenseId: typeof createdId === 'number' ? createdId : undefined,
              notes: form.description || 'شراء علف من المصاريف',
            });
          }
        }
      },
      {
        successMessage: editingExpenseId ? 'تم تحديث بيانات المصروف' : 'تم حفظ المصروف بنجاح',
        errorMessage: 'تعذر حفظ المصروف',
      }
    );
    if (ok) {
      setShowForm(false);
      setEditingExpenseId(null);
      await loadData();
    }
  }

  async function logDailyFeedConsumption() {
    if (!feedInventory || feedInventory.dailyFlockConsumptionKg <= 0) return;
    const today = todayISO();
    const ok = await runAction(
      async () => {
        for (const fType of ['starter', 'grower', 'preLayer', 'layer'] as FeedStockType[]) {
          const kg = feedInventory.dailyByTypeKg[fType];
          if (kg > 0) {
            await db.feedMovements.add({
              date: today,
              movementType: 'consumption',
              feedType: fType,
              quantityKg: kg,
              cost: 0,
              notes: `استهلاك يومي تلقائي للقطيع (${today})`,
            });
          }
        }
      },
      { successMessage: 'تم خصم الاستهلاك اليومي للعلف', errorMessage: 'تعذر تسجيل استهلاك العلف' }
    );
    if (ok) await loadData();
  }

  function openCreateFeedModal() {
    setEditingFeedId(null);
    setFeedFormError('');
    setFeedForm({
      date: todayISO(),
      movementType: 'consumption',
      feedType: 'layer',
      quantityKg: feedInventory?.dailyFlockConsumptionKg || 5,
      cost: 0,
      notes: '',
    });
    setShowFeedModal(true);
  }

  function openEditFeedModal(m: FeedMovement) {
    setEditingFeedId(m.id ?? null);
    setFeedFormError('');
    setFeedForm({
      date: m.date,
      movementType: m.movementType,
      feedType: m.feedType,
      quantityKg: m.quantityKg,
      cost: m.cost || 0,
      notes: m.notes || '',
    });
    setShowFeedModal(true);
  }

  function openAdjustStockModal(feedType: FeedStockType) {
    const currentKg = feedInventory?.stockByType[feedType] ?? 0;
    setAdjustForm({
      date: todayISO(),
      feedType,
      targetKg: currentKg,
      notes: '',
    });
    setShowAdjustStockModal(true);
  }

  async function saveFeedMovement() {
    const qty = Number(feedForm.quantityKg);
    if (!Number.isFinite(qty) || qty === 0) {
      setFeedFormError('يرجى إدخال كمية صحيحة غير صفرية');
      return;
    }
    if ((feedForm.movementType === 'purchase' || feedForm.movementType === 'consumption') && qty < 0) {
      setFeedFormError('الكمية في حركة الشراء أو الاستهلاك يجب أن تكون قيمة موجبة');
      return;
    }

    setFeedFormError('');
    const payload = {
      date: feedForm.date,
      movementType: feedForm.movementType,
      feedType: feedForm.feedType,
      quantityKg: qty,
      cost: feedForm.movementType === 'purchase' ? Math.max(0, Number(feedForm.cost) || 0) : 0,
      notes: feedForm.notes.trim() || null,
    };

    const ok = await runAction(
      async () => {
        if (editingFeedId) {
          await db.feedMovements.update(editingFeedId, payload);
        } else {
          await db.feedMovements.add({
            ...payload,
            notes: feedForm.notes.trim() || undefined,
          });
        }
      },
      {
        successMessage: editingFeedId ? 'تم تحديث حركة العلف' : 'تم تسجيل حركة العلف بنجاح',
        errorMessage: 'تعذر حفظ حركة العلف',
      }
    );

    if (ok) {
      setShowFeedModal(false);
      setEditingFeedId(null);
      await loadData();
    }
  }

  async function saveStockAdjustment() {
    const targetKg = Math.max(0, Number(adjustForm.targetKg) || 0);
    const delta = calculateStockAdjustmentDelta(feedMovements, adjustForm.feedType, targetKg);
    if (delta === 0) {
      setShowAdjustStockModal(false);
      return;
    }
    const prevKg = feedInventory?.stockByType[adjustForm.feedType] ?? 0;
    const ok = await runAction(
      () =>
        db.feedMovements.add({
          date: adjustForm.date,
          movementType: 'adjustment',
          feedType: adjustForm.feedType,
          quantityKg: delta,
          cost: 0,
          notes: adjustForm.notes.trim() || `تعديل الرصيد الفعلي: من ${prevKg} كغ إلى ${targetKg} كغ`,
        }),
      { successMessage: 'تم تعديل رصيد مخزون العلف', errorMessage: 'تعذر تعديل رصيد العلف' }
    );
    if (ok) {
      setShowAdjustStockModal(false);
      await loadData();
    }
  }

  async function confirmDeleteFeedMovement() {
    if (!deleteFeedId) return;
    const idToDelete = deleteFeedId;
    const ok = await runAction(
      () => db.feedMovements.delete(idToDelete),
      { successMessage: 'تم حذف حركة العلف', errorMessage: 'تعذر حذف حركة العلف' }
    );
    if (ok) {
      setDeleteFeedId(null);
      await loadData();
    }
  }

  async function confirmDeleteExpense() {
    if (!deleteExpenseId) return;
    const idToDelete = deleteExpenseId;
    const linkedFeedMoves = feedMovements.filter(m => m.expenseId === idToDelete && m.id);
    const ok = await runAction(
      async () => {
        for (const mv of linkedFeedMoves) {
          await db.feedMovements.delete(mv.id!);
        }
        await db.expenses.delete(idToDelete);
      },
      {
        successMessage: linkedFeedMoves.length > 0 ? 'تم حذف المصروف وحركة العلف المرتبطة به' : 'تم حذف المصروف',
        errorMessage: 'تعذر حذف المصروف',
      }
    );
    if (ok) {
      setDeleteExpenseId(null);
      await loadData();
    }
  }

  const feedInventory = useMemo(() => {
    if (!settings) return null;
    return computeFeedInventory(feedMovements, flockGroups, settings);
  }, [feedMovements, flockGroups, settings]);

  const runningBalanceMap = useMemo(
    () => computeRunningFeedBalanceMap(feedMovements),
    [feedMovements]
  );

  const feedBreakdown = useMemo(
    () => summarizeFeedExpensesByTarget(expenses, feedMovements),
    [expenses, feedMovements]
  );

  if (loading) return <AppShell><LoadingSpinner /></AppShell>;

  const sym = settings?.currencySymbol || 'د.م';
  const months = [...new Set(expenses.map(e => getMonthKey(e.date)))].sort().reverse();

  let filtered = expenses;
  if (filterScope) filtered = filtered.filter(e => e.scope === filterScope);
  if (filterType) filtered = filtered.filter(e => e.type === filterType);
  if (filterCategory) filtered = filtered.filter(e => e.category === filterCategory);
  if (filterFeedTarget) {
    filtered = filtered.filter(e => classifyFeedExpense(e, feedMovements) === filterFeedTarget);
  }
  if (filterMonth) filtered = filtered.filter(e => getMonthKey(e.date) === filterMonth);

  const expenseSummary = summarizeExpenses(expenses);
  const filteredSummary = summarizeExpenses(filtered);
  const totalOp = expenseSummary.totalOperational;
  const totalCap = expenseSummary.totalCapital;
  const totalAll = expenseSummary.totalAll;
  const hasActiveFilter = Boolean(filterScope || filterType || filterCategory || filterFeedTarget || filterMonth);
  const topCategory = Object.entries(
    expenses.reduce((acc, e) => { acc[e.category] = (acc[e.category] || 0) + e.total; return acc; }, {} as Record<string, number>)
  ).sort((a, b) => b[1] - a[1])[0];

  const feedDenom = Math.max(feedBreakdown.totalFeedCost, 1);
  const layersFeedPct = Math.round((feedBreakdown.layers.totalCost / feedDenom) * 100);
  const chicksFeedPct = Math.round((feedBreakdown.chicks.totalCost / feedDenom) * 100);
  const unassignedFeedPct = Math.max(0, 100 - layersFeedPct - chicksFeedPct);

  return (
    <AppShell>
      {/* Tabs */}
      <div className="flex flex-wrap gap-1 bg-slate-100 p-1 rounded-xl mb-6 w-fit">
        <button onClick={() => setTab('expenses')} className={cn('px-5 py-2 rounded-lg text-sm font-medium transition', tab === 'expenses' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500')}>
          <span className="flex items-center gap-2"><Wallet className="w-4 h-4" />المصاريف</span>
        </button>
        <button onClick={() => setTab('feedStock')} className={cn('px-5 py-2 rounded-lg text-sm font-medium transition', tab === 'feedStock' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500')}>
          <span className="flex items-center gap-2">
            <Wheat className="w-4 h-4" />
            مخزون العلف
            {feedInventory && (
              <span className={cn(
                'px-2 py-0.5 text-[11px] font-bold rounded-full',
                feedInventory.daysRemaining !== null && feedInventory.daysRemaining <= 5
                  ? 'bg-red-100 text-red-700'
                  : 'bg-emerald-100 text-emerald-700'
              )}>
                {formatNumber(feedInventory.currentStockKg)} كغ
              </span>
            )}
          </span>
        </button>
        <button onClick={() => setTab('cashflow')} className={cn('px-5 py-2 rounded-lg text-sm font-medium transition', tab === 'cashflow' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500')}>
          <span className="flex items-center gap-2"><TrendingUp className="w-4 h-4" />التدفق النقدي</span>
        </button>
      </div>

      {tab === 'expenses' && (
        <>
          {/* Add button */}
          <div className="mb-6">
            <button onClick={openCreateModal} className="flex items-center gap-2 px-5 py-2.5 bg-red-500 text-white rounded-xl font-medium hover:bg-red-600 transition">
              <Plus className="w-5 h-5" />
              إضافة مصروف جديد
            </button>
          </div>

          {/* Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <Card className="p-4 text-center"><p className="text-xs text-slate-500">المصاريف التشغيلية</p><p className="text-lg font-bold text-amber-600">{formatCurrency(totalOp, sym)}</p></Card>
            <Card className="p-4 text-center"><p className="text-xs text-slate-500">المصاريف التأسيسية</p><p className="text-lg font-bold text-red-600">{formatCurrency(totalCap, sym)}</p></Card>
            <Card className="p-4 text-center"><p className="text-xs text-slate-500">الإجمالي العام ({expenseSummary.count} بند)</p><p className="text-lg font-bold text-slate-800">{formatCurrency(totalAll, sym)}</p></Card>
            <Card className="p-4 text-center"><p className="text-xs text-slate-500">أعلى فئة مصاريف</p><p className="text-lg font-bold text-purple-600">{topCategory ? (EXPENSE_CATEGORY_LABELS[topCategory[0] as ExpenseCategory] || topCategory[0]) : '—'}</p></Card>
          </div>

          {/* Feed Expenses Separation Panel (Layers vs Chicks) */}
          {feedBreakdown.totalFeedCount > 0 && (
            <Card className="p-5 mb-6 border-slate-200 bg-gradient-to-br from-slate-50/70 to-white">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <Wheat className="w-5 h-5 text-amber-600" />
                  <h3 className="font-bold text-slate-800">عزل مصاريف الأعلاف (دجاج / بياض مقابل كتاكيت)</h3>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-bold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-full">
                    إجمالي الأعلاف: {formatCurrency(feedBreakdown.totalFeedCost, sym)} ({formatNumber(feedBreakdown.totalFeedKg)} كغ)
                  </span>
                  {filterFeedTarget && (
                    <button
                      type="button"
                      onClick={() => setFilterFeedTarget('')}
                      className="text-blue-600 hover:text-blue-800 font-bold underline"
                    >
                      إلغاء عزل الجدول
                    </button>
                  )}
                </div>
              </div>

              {/* Stacked Percentage Bar */}
              <div className="w-full h-3 rounded-full overflow-hidden bg-slate-100 flex mb-4">
                {feedBreakdown.layers.totalCost > 0 && (
                  <div
                    className="bg-emerald-500 h-full transition-all"
                    style={{ width: `${layersFeedPct}%` }}
                    title={`علف الدجاج / البياض: ${layersFeedPct}%`}
                  />
                )}
                {feedBreakdown.chicks.totalCost > 0 && (
                  <div
                    className="bg-amber-500 h-full transition-all"
                    style={{ width: `${chicksFeedPct}%` }}
                    title={`علف الكتاكيت / الديمارج: ${chicksFeedPct}%`}
                  />
                )}
                {feedBreakdown.unassigned.totalCost > 0 && (
                  <div
                    className="bg-slate-400 h-full transition-all"
                    style={{ width: `${unassignedFeedPct}%` }}
                    title={`علف عام / غير مصنّف: ${unassignedFeedPct}%`}
                  />
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setFilterCategory('');
                    setFilterFeedTarget(prev => (prev === 'layers' ? '' : 'layers'));
                  }}
                  className={cn(
                    'text-right p-4 rounded-xl border transition cursor-pointer',
                    filterFeedTarget === 'layers'
                      ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-200'
                      : 'bg-emerald-50/40 border-emerald-200 hover:bg-emerald-50'
                  )}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-bold text-emerald-800">🥚 علف الدجاج / البياض</span>
                    <Badge color="green">{layersFeedPct}%</Badge>
                  </div>
                  <p className="text-xl font-black text-emerald-900">{formatCurrency(feedBreakdown.layers.totalCost, sym)}</p>
                  <p className="text-[11px] text-emerald-700 mt-1">
                    {formatNumber(feedBreakdown.layers.totalKg)} كغ • {feedBreakdown.layers.count} بنود (يُحسب مع مصاريف البيض)
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFilterCategory('');
                    setFilterFeedTarget(prev => (prev === 'chicks' ? '' : 'chicks'));
                  }}
                  className={cn(
                    'text-right p-4 rounded-xl border transition cursor-pointer',
                    filterFeedTarget === 'chicks'
                      ? 'bg-amber-50 border-amber-500 ring-2 ring-amber-200'
                      : 'bg-amber-50/40 border-amber-200 hover:bg-amber-50'
                  )}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-bold text-amber-800">🐥 علف الكتاكيت / الديمارج</span>
                    <Badge color="amber">{chicksFeedPct}%</Badge>
                  </div>
                  <p className="text-xl font-black text-amber-900">{formatCurrency(feedBreakdown.chicks.totalCost, sym)}</p>
                  <p className="text-[11px] text-amber-700 mt-1">
                    {formatNumber(feedBreakdown.chicks.totalKg)} كغ • {feedBreakdown.chicks.count} بنود (معزول عن ربح البيض)
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFilterCategory('');
                    setFilterFeedTarget(prev => (prev === 'unassigned' ? '' : 'unassigned'));
                  }}
                  className={cn(
                    'text-right p-4 rounded-xl border transition cursor-pointer',
                    filterFeedTarget === 'unassigned'
                      ? 'bg-slate-100 border-slate-500 ring-2 ring-slate-300'
                      : feedBreakdown.unassigned.totalCost > 0
                        ? 'bg-slate-50 border-slate-300 hover:bg-slate-100'
                        : 'bg-slate-50/40 border-slate-200 opacity-75'
                  )}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-bold text-slate-700">📦 علف عام / غير مصنّف</span>
                    <Badge color="slate">{unassignedFeedPct}%</Badge>
                  </div>
                  <p className="text-xl font-black text-slate-800">{formatCurrency(feedBreakdown.unassigned.totalCost, sym)}</p>
                  <p className="text-[11px] text-slate-600 mt-1">
                    {feedBreakdown.unassigned.count > 0
                      ? `${feedBreakdown.unassigned.count} بنود — اضغط للتصفية وتحديد لمن العلف`
                      : 'كل مصاريف الأعلاف مصنّفة بالكامل ✓'}
                  </p>
                </button>
              </div>
            </Card>
          )}

          {/* Filters */}
          <div className="flex flex-wrap gap-3 mb-4">
            <select value={filterScope} onChange={e => setFilterScope(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg text-sm">
              <option value="">كل النطاقات</option>
              {Object.entries(EXPENSE_SCOPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select value={filterType} onChange={e => setFilterType(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg text-sm">
              <option value="">كل الأنواع</option>
              {Object.entries(EXPENSE_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select
              value={filterCategory}
              onChange={e => {
                setFilterCategory(e.target.value);
                if (e.target.value && e.target.value !== 'feed') setFilterFeedTarget('');
              }}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              <option value="">كل الفئات</option>
              {Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select
              value={filterFeedTarget}
              onChange={e => {
                setFilterFeedTarget(e.target.value as '' | FeedTargetGroup);
                if (e.target.value) setFilterCategory('');
              }}
              className="px-3 py-2 border border-emerald-300 bg-emerald-50/40 rounded-lg text-sm font-medium text-emerald-900"
            >
              <option value="">كل الأعلاف (تصنيف الدجاج/الكتاكيت)</option>
              <option value="layers">🥚 {FEED_TARGET_LABELS.layers}</option>
              <option value="chicks">🐥 {FEED_TARGET_LABELS.chicks}</option>
              <option value="unassigned">📦 {FEED_TARGET_LABELS.unassigned}</option>
            </select>
            <select value={filterMonth} onChange={e => setFilterMonth(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg text-sm">
              <option value="">كل الأشهر</option>
              {months.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
            {hasActiveFilter && (
              <div className="flex items-center px-3 py-2 bg-slate-100 rounded-lg text-xs font-bold text-slate-700">
                مجموع النتائج المصفّاة ({filteredSummary.count}): {formatCurrency(filteredSummary.totalAll, sym)}
              </div>
            )}
          </div>

          {/* Expenses Table with Edit & Delete Actions */}
          <Card className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>النطاق</th>
                  <th>النوع</th>
                  <th>الفئة</th>
                  <th>الوصف</th>
                  <th>الكمية</th>
                  <th>السعر</th>
                  <th>المجموع</th>
                  <th className="text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="text-center py-6 text-slate-400">لا توجد مصاريف مسجلة</td>
                  </tr>
                ) : (
                  filtered.map(e => (
                    <tr key={e.id}>
                      <td className="font-medium">{formatDate(e.date)}</td>
                      <td><Badge color={e.scope === 'foundation' ? 'red' : e.scope === 'batch' ? 'purple' : 'slate'}>{EXPENSE_SCOPE_LABELS[e.scope] || e.scope}</Badge></td>
                      <td><Badge color={e.type === 'capital' ? 'red' : 'amber'}>{EXPENSE_TYPE_LABELS[e.type] || e.type}</Badge></td>
                      <td>
                        <div>{EXPENSE_CATEGORY_LABELS[e.category] || e.category}</div>
                        {e.category === 'feed' && (() => {
                          const target = classifyFeedExpense(e, feedMovements);
                          const kg = extractFeedKgForExpense(e, feedMovements);
                          if (!target) return null;
                          return (
                            <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                              <Badge color={target === 'layers' ? 'green' : target === 'chicks' ? 'amber' : 'slate'}>
                                {FEED_TARGET_LABELS[target]}
                              </Badge>
                              {kg > 0 && <span className="text-[10px] font-bold text-slate-500">{kg} كغ</span>}
                            </div>
                          );
                        })()}
                      </td>
                      <td>{e.description}</td>
                      <td>{e.quantity}</td>
                      <td>{formatCurrency(e.unitPrice, sym)}</td>
                      <td className="font-bold text-red-600">{formatCurrency(e.total, sym)}</td>
                      <td className="text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => openEditModal(e)}
                            title="تعديل المصروف"
                            className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setDeleteExpenseId(e.id!)}
                            title="حذف المصروف"
                            className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Card>

          {/* Add / Edit Expense Modal */}
          <Modal isOpen={showForm} onClose={() => setShowForm(false)} title={editingExpenseId ? "تعديل المصروف" : "إضافة مصروف جديد"} size="md">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">التاريخ</label>
                <input type="date" value={form.date} onChange={e => setForm(p => ({ ...p, date: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">النطاق</label>
                <select value={form.scope} onChange={e => setForm(p => ({ ...p, scope: e.target.value as typeof form.scope }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                  {Object.entries(EXPENSE_SCOPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">النوع</label>
                <select value={form.type} onChange={e => setForm(p => ({ ...p, type: e.target.value as typeof form.type }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                  {Object.entries(EXPENSE_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">الفئة</label>
                <select value={form.category} onChange={e => setForm(p => ({ ...p, category: e.target.value as ExpenseCategory }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                  {Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-sm font-medium text-slate-700 mb-1">الوصف</label>
                <input type="text" value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">الكمية</label>
                <input type="number" value={form.quantity} onChange={e => setForm(p => ({ ...p, quantity: +e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">سعر الوحدة ({sym})</label>
                <input type="number" step="0.1" value={form.unitPrice} onChange={e => setForm(p => ({ ...p, unitPrice: +e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              {form.category === 'feed' && (
                <>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      لمن هذا العلف؟ (نوع العلف)
                    </label>
                    <select value={form.feedType} onChange={e => setForm(p => ({ ...p, feedType: e.target.value as FeedStockType }))} className="w-full px-3 py-2 border border-emerald-300 rounded-lg bg-emerald-50/40">
                      {Object.entries(FEED_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      {editingExpenseId ? 'الكمية بالمخزون (كغ - اختياري)' : 'الكمية المضافة للمخزون (كغ)'}
                    </label>
                    <input type="number" min="0" step="0.5" value={form.feedKg} onChange={e => setForm(p => ({ ...p, feedKg: +e.target.value }))} className="w-full px-3 py-2 border border-emerald-300 rounded-lg bg-emerald-50/40 font-bold text-emerald-800" />
                  </div>
                </>
              )}
              <div className="col-span-2 bg-red-50 rounded-lg p-3 text-center">
                <span className="text-lg font-bold text-red-700">المجموع: {formatCurrency(form.quantity * form.unitPrice, sym)}</span>
              </div>
            </div>
            <div className="flex gap-3 pt-4">
              <button onClick={() => setShowForm(false)} className="flex-1 py-3 border border-slate-300 text-slate-700 rounded-xl font-bold hover:bg-slate-50 transition">
                إلغاء
              </button>
              <button onClick={saveExpense} className="flex-1 py-3 bg-red-500 text-white rounded-xl font-bold hover:bg-red-600 transition">
                {editingExpenseId ? 'حفظ التعديلات' : 'حفظ المصروف'}
              </button>
            </div>
          </Modal>

          {/* Delete Expense Confirm Dialog */}
          <ConfirmDialog
            isOpen={deleteExpenseId !== null}
            onClose={() => setDeleteExpenseId(null)}
            onConfirm={confirmDeleteExpense}
            title="حذف المصروف"
            message="هل أنت متأكد من رغبتك في حذف هذا المصروف؟ سيتم إعادة احتساب إجمالي المصاريف والتدفق النقدي وصافي الأرباح."
            confirmLabel="حذف"
            confirmColor="red"
          />
        </>
      )}

      {tab === 'feedStock' && feedInventory && (
        <>
          {/* Low stock alert banner */}
          {(feedInventory.estimatedRemainingKg <= 20 ||
            (feedInventory.estimatedDaysRemainingFromLive !== null && feedInventory.estimatedDaysRemainingFromLive <= 5)) && (
            <div className="mb-6 p-4 bg-amber-50 border border-amber-300 rounded-xl flex items-center gap-3 text-amber-800">
              <AlertTriangle className="w-5 h-5 shrink-0 text-amber-600" />
              <div className="text-sm font-medium">
                <strong>تنبيه مخزون العلف:</strong> العلف المتبقي التقديري ({formatNumber(feedInventory.estimatedRemainingKg)} كغ)
                {feedInventory.estimatedDaysRemainingFromLive !== null ? ` يكفي لـ ${feedInventory.estimatedDaysRemainingFromLive} أيام فقط` : ''} — ينصح بالتزود بالعلف قريباً.
              </div>
            </div>
          )}

          {/* KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4 mb-6">
            <Card className="p-4 bg-gradient-to-br from-emerald-50 to-white border-emerald-200">
              <p className="text-xs font-bold text-emerald-700 mb-1">المخزون المسجل للعلف</p>
              <p className="text-2xl font-black text-emerald-900">{formatNumber(feedInventory.currentStockKg)} <span className="text-sm font-normal">كغ</span></p>
            </Card>
            <Card className="p-4 bg-gradient-to-br from-teal-50 to-white border-teal-200">
              <p className="text-xs font-bold text-teal-700 mb-1">العلف المتبقي (تقديري)</p>
              <p className="text-2xl font-black text-teal-900">{formatNumber(feedInventory.estimatedRemainingKg)} <span className="text-sm font-normal">كغ</span></p>
              <p className="text-[11px] text-teal-700/80 mt-1">
                {feedInventory.estimatedRemainingKg < feedInventory.currentStockKg
                  ? `بعد خصم ${formatNumber(Math.round((feedInventory.currentStockKg - feedInventory.estimatedRemainingKg) * 100) / 100)} كغ استهلاك غير مسجل`
                  : 'مطابق للمسجل حتى اليوم'}
              </p>
            </Card>
            <Card className="p-4 bg-gradient-to-br from-blue-50 to-white border-blue-200">
              <p className="text-xs font-bold text-blue-700 mb-1">الاستهلاك اليومي المقدر للقطيع</p>
              <p className="text-2xl font-black text-blue-900">{formatNumber(feedInventory.dailyFlockConsumptionKg)} <span className="text-sm font-normal">كغ/يوم</span></p>
            </Card>
            <Card className="p-4 bg-gradient-to-br from-amber-50 to-white border-amber-200">
              <p className="text-xs font-bold text-amber-700 mb-1">يكفي لمدة (تقديري)</p>
              <p className="text-2xl font-black text-amber-900">
                {feedInventory.estimatedDaysRemainingFromLive !== null ? `${feedInventory.estimatedDaysRemainingFromLive} يوم` : '—'}
              </p>
            </Card>
            <Card className="p-4 bg-gradient-to-br from-purple-50 to-white border-purple-200 col-span-2 md:col-span-1">
              <p className="text-xs font-bold text-purple-700 mb-1">القيمة التقديرية للمخزون</p>
              <p className="text-2xl font-black text-purple-900">{formatCurrency(feedInventory.estimatedStockValue, sym)}</p>
            </Card>
          </div>

          {/* Stock Breakdown by Feed Type */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            {(['starter', 'grower', 'preLayer', 'layer'] as FeedStockType[]).map(fType => (
              <Card key={fType} className="p-4 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <p className="text-xs font-bold text-slate-500">{FEED_TYPE_LABELS[fType]}</p>
                    <button
                      type="button"
                      onClick={() => openAdjustStockModal(fType)}
                      title={`تعديل الرصيد الفعلي — ${FEED_TYPE_LABELS[fType]}`}
                      className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition shrink-0"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-xl font-black text-slate-800">{formatNumber(feedInventory.stockByType[fType])} كغ</p>
                  <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-teal-50 border border-teal-100 flex items-center justify-between text-xs">
                    <span className="font-bold text-teal-800">المتبقي تقديرياً:</span>
                    <span className="font-black text-teal-900">{formatNumber(feedInventory.estimatedRemainingByType[fType])} كغ</span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-400 mt-2">
                  الاستهلاك اليومي: {formatNumber(feedInventory.dailyByTypeKg[fType])} كغ
                  {feedInventory.estimatedRemainingDaysByType[fType] !== null
                    ? ` • يكفي ~${feedInventory.estimatedRemainingDaysByType[fType]} يوم`
                    : ''}
                  {feedInventory.unloggedDaysByType[fType] > 0
                    ? ` (منذ ${feedInventory.unloggedDaysByType[fType]} يوم)`
                    : ''}
                </p>
              </Card>
            ))}
          </div>

          {/* Actions */}
          <div className="flex flex-wrap gap-3 mb-6">
            {feedInventory.dailyFlockConsumptionKg > 0 && (
              <button
                onClick={logDailyFeedConsumption}
                className="flex items-center gap-2 px-5 py-2.5 bg-emerald-600 text-white rounded-xl font-bold hover:bg-emerald-700 transition shadow-sm"
              >
                <CheckCircle2 className="w-5 h-5" />
                تسجيل استهلاك اليوم ({feedInventory.dailyFlockConsumptionKg} كغ)
              </button>
            )}
            <button
              onClick={openCreateFeedModal}
              className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 transition shadow-sm"
            >
              <Plus className="w-5 h-5" />
              إضافة حركة علف (شراء / استهلاك / جرد)
            </button>
            <button
              onClick={() => openAdjustStockModal('layer')}
              className="flex items-center gap-2 px-5 py-2.5 bg-slate-800 text-white rounded-xl font-bold hover:bg-slate-900 transition shadow-sm"
            >
              <Edit2 className="w-4 h-4" />
              تعديل / تسوية الرصيد الفعلي
            </button>
          </div>

          {/* Feed Movements Table */}
          <Card className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>نوع الحركة</th>
                  <th>نوع العلف</th>
                  <th>الكمية (كغ)</th>
                  <th>المتبقي بعد الحركة</th>
                  <th>التكلفة</th>
                  <th>ملاحظات</th>
                  <th className="text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {feedMovements.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-6 text-slate-400">لا توجد حركات علف مسجلة بعد</td>
                  </tr>
                ) : (
                  feedMovements.map(m => (
                    <tr key={m.id}>
                      <td className="font-medium">{formatDate(m.date)}</td>
                      <td>
                        <Badge color={m.movementType === 'purchase' ? 'green' : m.movementType === 'consumption' ? 'amber' : 'blue'}>
                          {FEED_MOVEMENT_LABELS[m.movementType] || m.movementType}
                        </Badge>
                      </td>
                      <td>{FEED_TYPE_LABELS[m.feedType] || m.feedType}</td>
                      <td
                        className={cn(
                          'font-bold',
                          m.movementType === 'purchase'
                            ? 'text-emerald-600'
                            : m.movementType === 'consumption'
                              ? 'text-red-600'
                              : m.quantityKg >= 0
                                ? 'text-blue-600'
                                : 'text-amber-600'
                        )}
                      >
                        {m.movementType === 'purchase'
                          ? '+'
                          : m.movementType === 'consumption'
                            ? '-'
                            : m.quantityKg > 0
                              ? '+'
                              : ''}
                        {m.quantityKg} كغ
                      </td>
                      <td className="font-bold text-teal-700">{formatNumber(runningBalanceMap.get(m) ?? 0)} كغ</td>
                      <td>{m.cost > 0 ? formatCurrency(m.cost, sym) : '—'}</td>
                      <td className="text-xs text-slate-500">{m.notes || '—'}</td>
                      <td className="text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => openEditFeedModal(m)}
                            title="تعديل الحركة"
                            className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setDeleteFeedId(m.id!)}
                            title="حذف الحركة"
                            className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Card>

          {/* Add / Edit Feed Movement Modal */}
          <Modal
            isOpen={showFeedModal}
            onClose={() => {
              setShowFeedModal(false);
              setEditingFeedId(null);
              setFeedFormError('');
            }}
            title={editingFeedId ? 'تعديل حركة العلف' : 'إضافة حركة علف'}
            size="md"
          >
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">التاريخ</label>
                <input type="date" value={feedForm.date} onChange={e => setFeedForm(p => ({ ...p, date: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">نوع الحركة</label>
                <select value={feedForm.movementType} onChange={e => setFeedForm(p => ({ ...p, movementType: e.target.value as FeedMovementType }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                  {Object.entries(FEED_MOVEMENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">نوع العلف</label>
                <select value={feedForm.feedType} onChange={e => setFeedForm(p => ({ ...p, feedType: e.target.value as FeedStockType }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                  {Object.entries(FEED_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">الكمية (كغ)</label>
                <input
                  type="number"
                  step="0.5"
                  min={feedForm.movementType === 'adjustment' ? undefined : 0}
                  value={feedForm.quantityKg}
                  onChange={e => setFeedForm(p => ({ ...p, quantityKg: +e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-bold"
                />
                {feedForm.movementType === 'adjustment' && (
                  <p className="text-[11px] text-slate-500 mt-1">أدخل (+) للزيادة أو (-) للنقصان</p>
                )}
              </div>
              {feedForm.movementType === 'purchase' && (
                <div className="col-span-2">
                  <label className="block text-sm font-medium text-slate-700 mb-1">التكلفة ({sym}) — اختياري</label>
                  <input type="number" step="0.5" min={0} value={feedForm.cost} onChange={e => setFeedForm(p => ({ ...p, cost: +e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                </div>
              )}
              <div className="col-span-2">
                <label className="block text-sm font-medium text-slate-700 mb-1">ملاحظات</label>
                <input type="text" value={feedForm.notes} onChange={e => setFeedForm(p => ({ ...p, notes: e.target.value }))} placeholder="اختياري..." className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              </div>
              {feedFormError && (
                <div className="col-span-2 p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs font-medium">
                  {feedFormError}
                </div>
              )}
            </div>
            <div className="flex gap-3 pt-4">
              <button
                onClick={() => {
                  setShowFeedModal(false);
                  setEditingFeedId(null);
                  setFeedFormError('');
                }}
                className="flex-1 py-2.5 border border-slate-300 text-slate-700 rounded-xl font-bold hover:bg-slate-50 transition"
              >
                إلغاء
              </button>
              <button onClick={saveFeedMovement} className="flex-1 py-2.5 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 transition">
                {editingFeedId ? 'حفظ التعديلات' : 'حفظ الحركة'}
              </button>
            </div>
          </Modal>

          {/* Direct Stock Balance Adjustment Modal */}
          <Modal
            isOpen={showAdjustStockModal}
            onClose={() => setShowAdjustStockModal(false)}
            title="تعديل الرصيد الفعلي لمخزون العلف"
            size="md"
          >
            {(() => {
              const currentRegistered = feedInventory.stockByType[adjustForm.feedType] ?? 0;
              const liveEstimated = feedInventory.estimatedRemainingByType[adjustForm.feedType] ?? 0;
              const desiredTarget = Math.max(0, Number(adjustForm.targetKg) || 0);
              const delta = calculateStockAdjustmentDelta(feedMovements, adjustForm.feedType, desiredTarget);
              return (
                <>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">نوع العلف</label>
                      <select
                        value={adjustForm.feedType}
                        onChange={e => {
                          const nextType = e.target.value as FeedStockType;
                          const nextCurrent = feedInventory.stockByType[nextType] ?? 0;
                          setAdjustForm(p => ({ ...p, feedType: nextType, targetKg: nextCurrent }));
                        }}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                      >
                        {Object.entries(FEED_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">تاريخ الجرد / التعديل</label>
                      <input
                        type="date"
                        value={adjustForm.date}
                        onChange={e => setAdjustForm(p => ({ ...p, date: e.target.value }))}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                      />
                    </div>
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-col justify-between text-xs">
                      <span className="text-slate-500 font-medium">الرصيد المسجل حالياً</span>
                      <span className="text-base font-black text-slate-900 mt-0.5">{formatNumber(currentRegistered)} كغ</span>
                    </div>
                    <div className="p-3 bg-teal-50 border border-teal-200 rounded-xl flex flex-col justify-between text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-teal-700 font-medium">المتبقي التقديري</span>
                        {liveEstimated !== currentRegistered && (
                          <button
                            type="button"
                            onClick={() => setAdjustForm(p => ({ ...p, targetKg: liveEstimated }))}
                            className="text-[11px] font-bold text-teal-700 underline hover:text-teal-900"
                          >
                            اعتماده
                          </button>
                        )}
                      </div>
                      <span className="text-base font-black text-teal-900 mt-0.5">{formatNumber(liveEstimated)} كغ</span>
                    </div>
                    <div className="col-span-2">
                      <label className="block text-sm font-medium text-slate-700 mb-1">الرصيد الفعلي الجديد (كغ)</label>
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        value={adjustForm.targetKg}
                        onChange={e => setAdjustForm(p => ({ ...p, targetKg: +e.target.value }))}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-base font-black text-blue-700"
                      />
                    </div>
                    <div className="col-span-2 p-3 rounded-xl border text-xs font-bold flex items-center justify-between bg-blue-50/70 border-blue-200 text-blue-900">
                      <span>التعديل التلقائي الذي سيُسجل في السجل:</span>
                      <span className={delta > 0 ? 'text-emerald-700' : delta < 0 ? 'text-red-700' : 'text-slate-500'}>
                        {delta > 0 ? `+${delta} كغ (زيادة)` : delta < 0 ? `${delta} كغ (نقصان)` : 'لا يوجد فرق (0 كغ)'}
                      </span>
                    </div>
                    <div className="col-span-2">
                      <label className="block text-sm font-medium text-slate-700 mb-1">سبب التعديل / ملاحظات</label>
                      <input
                        type="text"
                        value={adjustForm.notes}
                        onChange={e => setAdjustForm(p => ({ ...p, notes: e.target.value }))}
                        placeholder="مثال: جرد فعلي للأكياس المتبقية بالمخزن"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                      />
                    </div>
                  </div>
                  <div className="flex gap-3 pt-4">
                    <button
                      onClick={() => setShowAdjustStockModal(false)}
                      className="flex-1 py-2.5 border border-slate-300 text-slate-700 rounded-xl font-bold hover:bg-slate-50 transition"
                    >
                      إلغاء
                    </button>
                    <button
                      onClick={saveStockAdjustment}
                      disabled={delta === 0}
                      className="flex-1 py-2.5 bg-slate-900 disabled:opacity-50 text-white rounded-xl font-bold hover:bg-slate-800 transition"
                    >
                      اعتماد الرصيد الجديد
                    </button>
                  </div>
                </>
              );
            })()}
          </Modal>

          <ConfirmDialog
            isOpen={deleteFeedId !== null}
            onClose={() => setDeleteFeedId(null)}
            onConfirm={confirmDeleteFeedMovement}
            title="حذف حركة العلف"
            message="هل أنت متأكد من حذف هذه الحركة من سجل مخزون العلف؟"
            confirmLabel="حذف"
            confirmColor="red"
          />
        </>
      )}

      {tab === 'cashflow' && (
        <>
          <h2 className="text-lg font-bold text-slate-800 mb-4">📊 كشف التدفق النقدي الشهري</h2>
          <Card className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>الشهر</th>
                  <th>المداخيل</th>
                  <th>مصاريف تشغيلية</th>
                  <th>مصاريف تأسيسية</th>
                  <th>صافي التدفق</th>
                  <th>الرصيد التراكمي</th>
                </tr>
              </thead>
              <tbody>
                {cashFlowData.map((row, i) => (
                  <tr key={i}>
                    <td className="font-bold">{row.month}</td>
                    <td className="text-emerald-600 font-medium">{formatCurrency(row.revenue, sym)}</td>
                    <td className="text-amber-600">{formatCurrency(row.opExpenses, sym)}</td>
                    <td className="text-red-600">{formatCurrency(row.capExpenses, sym)}</td>
                    <td className={cn('font-bold', row.netFlow >= 0 ? 'text-emerald-600' : 'text-red-600')}>
                      {row.netFlow >= 0 ? '+' : ''}{formatCurrency(row.netFlow, sym)}
                    </td>
                    <td className={cn('font-bold', row.cumBalance >= 0 ? 'text-blue-600' : 'text-red-600')}>
                      {formatCurrency(row.cumBalance, sym)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}
      <ToastBanner toast={toast} onClose={dismissToast} />
    </AppShell>
  );
}
