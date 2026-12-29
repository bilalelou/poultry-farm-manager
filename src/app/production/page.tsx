'use client';

import { useState, useEffect, useMemo, useSyncExternalStore } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { Card, Badge, Modal, LoadingSpinner, ConfirmDialog, ToastBanner } from '@/components/ui';
import { db, getSettings, updateSettings } from '@/lib/db';
import { useActionToast } from '@/lib/use-action-toast';
import type { DailyProduction, Sale, Settings, SaleType, Customer, DebtPayment, PaymentStatus, FlockGroup, Expense, FeedMovement } from '@/lib/types';
import { SALE_TYPE_LABELS, PAYMENT_STATUS_LABELS, COOP_PAYMENT_LABELS } from '@/lib/types';
import {
  computeEggProductionProfitSummary,
  computeEggProfitGoalForecast,
  extractFeedKgForExpense,
  summarizeFeedExpensesByTarget,
} from '@/lib/expense-helpers';
import {
  getActiveLayingHensFromFlock,
  adjustFlockLayerCount,
  computeProductionMetrics,
  mergeDailyProductionRecords,
  computeEggInventorySummary,
  computeProductionEggSaleStatuses,
  previewEggSaleDeduction,
  classifyTemperatureBand,
  computeTemperatureProductionAnalysis,
  parseOptionalTemperature,
  OPTIMAL_TEMP_MIN_C,
  OPTIMAL_TEMP_MAX_C,
  type TemperatureChartPoint,
} from '@/lib/flock-sync';
import { formatCurrency, formatPercent, formatNumber, formatDate, todayISO, getMonthKey, getDynamicAgeDays, getDynamicAgeWeeks, cn } from '@/lib/utils';
import { Egg, ShoppingCart, Plus, Edit2, Trash2, CheckCircle2, PackageCheck, Users, HandCoins, Phone, MapPin, AlertCircle, Thermometer, Wallet, TrendingUp, TrendingDown, ChevronDown, ChevronUp, Target } from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ReferenceLine } from 'recharts';

interface TempChartTooltipProps {
  active?: boolean;
  payload?: readonly { payload?: TemperatureChartPoint }[];
}

function TempChartTooltip({ active, payload }: TempChartTooltipProps) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div className="bg-white/95 border border-slate-200 rounded-xl shadow-lg p-3 text-xs space-y-1 text-right" dir="rtl">
      <p className="font-bold text-slate-800 border-b border-slate-100 pb-1">{formatDate(point.date)}</p>
      <p className="text-blue-700 font-semibold">نسبة الإنتاج: {point.productionRate}%</p>
      <p className="text-red-600 font-semibold">
        الحرارة القصوى: {point.maxTemp !== null ? `${point.maxTemp}°C` : '—'}
      </p>
      <p className="text-sky-600 font-semibold">
        الحرارة الدنيا: {point.minTemp !== null ? `${point.minTemp}°C` : '—'}
      </p>
      <p className="text-amber-600">نسبة الكسور: {point.brokenRate}%</p>
      {point.dailyMortality > 0 && (
        <p className="text-red-700 font-medium">النفوق: {point.dailyMortality} طير</p>
      )}
    </div>
  );
}

function getSalePaidAmount(sale: Sale): number {
  if (sale.paymentStatus === 'unpaid') return sale.paidAmount ?? 0;
  if (sale.paymentStatus === 'partial') return sale.paidAmount ?? 0;
  return sale.paidAmount ?? sale.total;
}

function getSaleRemainingDebt(sale: Sale): number {
  return Math.max(0, Math.round((sale.total - getSalePaidAmount(sale)) * 100) / 100);
}

type BirdSaleType = 'males' | 'chicks' | 'culledHens';

function isBirdSaleType(t: SaleType): t is BirdSaleType {
  return t === 'males' || t === 'chicks' || t === 'culledHens';
}

function getAvailableCountForGroup(group: FlockGroup, t: BirdSaleType): number {
  if (t === 'males') return group.malesCount ?? 0;
  if (t === 'culledHens') return group.femalesCount ?? 0;
  return group.headCount ?? 0;
}

function getBirdUnitLabel(t: BirdSaleType): string {
  if (t === 'males') return 'ديك / فروج';
  if (t === 'chicks') return 'كتكوت';
  return 'دجاجة';
}

function formatDefaultBirdAge(group: FlockGroup): string {
  const ref = group.ageReferenceDate || group.createdAt;
  const days = getDynamicAgeDays(group.ageWeeks, ref);
  const weeks = getDynamicAgeWeeks(group.ageWeeks, ref);
  if (group.category === 'chicks' || weeks < 8) {
    return `${days} يوم (${weeks} أسبوع)`;
  }
  return `${weeks} أسبوع`;
}

export default function ProductionPage() {
  const mounted = useSyncExternalStore(
    () => () => { },
    () => true,
    () => false
  );
  const [tab, setTab] = useState<'production' | 'sales' | 'debts'>('production');
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);

  // Production state
  const [productions, setProductions] = useState<DailyProduction[]>([]);
  const [flockGroups, setFlockGroups] = useState<FlockGroup[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [feedMovements, setFeedMovements] = useState<FeedMovement[]>([]);
  const [showEggExpenseDetails, setShowEggExpenseDetails] = useState(false);
  const [profitGoalMad, setProfitGoalMad] = useState<number>(500);

  function handleProfitGoalChange(nextVal: number) {
    const clean = Number.isFinite(nextVal) && nextVal > 0 ? Math.round(nextVal) : 500;
    setProfitGoalMad(clean);
    try {
      localStorage.setItem('egg_profit_goal_mad', String(clean));
    } catch {
      // Ignore storage access errors
    }
  }
  const [prodMonth, setProdMonth] = useState('');
  const [prodForm, setProdForm] = useState({
    date: todayISO(), activeHenCount: 0, dailyMortality: 0,
    totalEggsCollected: 0, brokenEggs: 0, incubatorEggs: 0, personalUse: 0,
    minTemp: '', maxTemp: '',
  });
  const [editingProdId, setEditingProdId] = useState<number | null>(null);
  const [showProdEditModal, setShowProdEditModal] = useState(false);
  const [deleteProdId, setDeleteProdId] = useState<number | null>(null);
  const [duplicateProdConflict, setDuplicateProdConflict] = useState<DailyProduction | null>(null);
  const [prodDateError, setProdDateError] = useState<string | null>(null);

  // Sales state
  const [sales, setSales] = useState<Sale[]>([]);
  const [salesMonth, setSalesMonth] = useState('');
  const [salesTypeFilter, setSalesTypeFilter] = useState<SaleType | 'all'>('all');
  const [salesPaymentFilter, setSalesPaymentFilter] = useState<PaymentStatus | 'all'>('all');
  const [showSaleForm, setShowSaleForm] = useState(false);
  const [editingSaleId, setEditingSaleId] = useState<number | null>(null);
  const [deleteSaleId, setDeleteSaleId] = useState<number | null>(null);
  const [saleForm, setSaleForm] = useState({
    date: todayISO(), type: 'eggs' as SaleType, quantity: 0,
    unitType: 'tray' as 'unit' | 'tray', unitPrice: 45, buyerName: '',
    customerId: '' as string | number, paymentStatus: 'paid' as PaymentStatus, paidAmount: 0, notes: '',
    flockGroupId: '' as string | number, birdAge: '',
  });

  // "تم البيع" (Sell Inventory) Modal state
  const [showQuickSellModal, setShowQuickSellModal] = useState(false);
  const [quickSellDate, setQuickSellDate] = useState(todayISO());
  const [quickSellQuantity, setQuickSellQuantity] = useState(0);
  const [quickSellUnitType, setQuickSellUnitType] = useState<'unit' | 'tray'>('tray');
  const [quickSellUnitPrice, setQuickSellUnitPrice] = useState(45);
  const [quickSellBuyer, setQuickSellBuyer] = useState('');
  const [quickSellCustomerId, setQuickSellCustomerId] = useState<string | number>('');
  const [quickSellPaymentStatus, setQuickSellPaymentStatus] = useState<PaymentStatus>('paid');
  const [quickSellPaidAmount, setQuickSellPaidAmount] = useState(0);
  const [quickSellAllowOversell, setQuickSellAllowOversell] = useState(false);

  // Customers & Debts state
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [debtPayments, setDebtPayments] = useState<DebtPayment[]>([]);
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<number | null>(null);
  const [deleteCustomerId, setDeleteCustomerId] = useState<number | null>(null);
  const [customerForm, setCustomerForm] = useState({ name: '', phone: '', address: '', notes: '' });
  const [showPayDebtModal, setShowPayDebtModal] = useState(false);
  const [deletePaymentId, setDeletePaymentId] = useState<number | null>(null);
  const [payDebtForm, setPayDebtForm] = useState({
    date: todayISO(),
    customerId: undefined as number | undefined,
    customerName: '',
    saleId: undefined as number | undefined,
    amount: 0,
    maxAmount: 0,
    paymentMethod: 'cash' as 'cash' | 'bank' | 'check',
    notes: '',
  });

  // Edit Selling Prices Modal state
  const [showPriceModal, setShowPriceModal] = useState(false);
  const [editingEggPrice, setEditingEggPrice] = useState(1.5);
  const [editingTrayPrice, setEditingTrayPrice] = useState(45);
  const { toast, busy, showError, dismissToast, runAction } = useActionToast();

  useEffect(() => { loadData(); }, []);

  async function loadData() {
    try {
      const [s, prods, sl, custs, pays, fg, exps, fms] = await Promise.all([
        getSettings(),
        db.dailyProduction.orderBy('date').reverse().toArray(),
        db.sales.orderBy('date').reverse().toArray(),
        db.customers.toArray(),
        db.debtPayments.toArray(),
        db.flockGroups.toArray(),
        db.expenses.toArray(),
        db.feedMovements.toArray(),
      ]);
      setSettings(s);
      setProductions(prods);
      setFlockGroups(fg);
      setExpenses(exps);
      setFeedMovements(fms);
      try {
        const savedGoal = localStorage.getItem('egg_profit_goal_mad');
        if (savedGoal) {
          const parsedGoal = Number(savedGoal);
          if (Number.isFinite(parsedGoal) && parsedGoal > 0) setProfitGoalMad(parsedGoal);
        }
      } catch {
        // Ignore storage access errors
      }

      const flockLayersCount = getActiveLayingHensFromFlock(fg);
      if (flockLayersCount > 0) {
        setProdForm(prev => ({ ...prev, activeHenCount: flockLayersCount }));
      } else if (prods.length > 0) {
        setProdForm(prev => ({ ...prev, activeHenCount: Math.max(0, prods[0].activeHenCount - prods[0].dailyMortality) }));
      }
      setSales(sl);
      setCustomers(custs);
      setDebtPayments(pays);
    } catch (err) {
      console.error('Error loading production data:', err);
    } finally {
      setLoading(false);
    }
  }

  // --- Production Actions ---
  function resetQuickProdForm() {
    setProdForm(prev => ({
      ...prev,
      date: todayISO(),
      dailyMortality: 0,
      totalEggsCollected: 0,
      brokenEggs: 0,
      incubatorEggs: 0,
      personalUse: 0,
      minTemp: '',
      maxTemp: '',
    }));
  }

  function closeEditProdModal() {
    setShowProdEditModal(false);
    setEditingProdId(null);
    setProdDateError(null);
    resetQuickProdForm();
  }

  async function saveProduction() {
    setProdDateError(null);
    const parsedMinTemp = parseOptionalTemperature(prodForm.minTemp);
    const parsedMaxTemp = parseOptionalTemperature(prodForm.maxTemp);
    if (parsedMinTemp !== null && parsedMaxTemp !== null && parsedMinTemp > parsedMaxTemp) {
      setProdDateError('درجة الحرارة الدنيا لا يمكن أن تتجاوز درجة الحرارة القصوى.');
      return;
    }

    const { netSaleableEggs, productionRate } = computeProductionMetrics(
      prodForm.activeHenCount,
      prodForm.totalEggsCollected,
      prodForm.brokenEggs,
      prodForm.incubatorEggs,
      prodForm.personalUse
    );

    const productionPayload = {
      date: prodForm.date,
      activeHenCount: prodForm.activeHenCount,
      dailyMortality: prodForm.dailyMortality,
      totalEggsCollected: prodForm.totalEggsCollected,
      brokenEggs: prodForm.brokenEggs,
      incubatorEggs: prodForm.incubatorEggs,
      personalUse: prodForm.personalUse,
      minTemp: parsedMinTemp,
      maxTemp: parsedMaxTemp,
    };

    if (editingProdId) {
      const dateCollision = productions.find(p => p.date === prodForm.date && p.id !== editingProdId);
      if (dateCollision) {
        setProdDateError(`يوجد بالفعل سجل إنتاج مسجل بتاريخ ${prodForm.date}. اختر تاريخاً مختلفاً أو عدّل ذلك السجل.`);
        return;
      }

      const oldProd = productions.find(p => p.id === editingProdId);
      const ok = await runAction(
        async () => {
          await db.dailyProduction.update(editingProdId, {
            ...productionPayload,
            netSaleableEggs,
            productionRate,
          });

          const mortalityDelta = (prodForm.dailyMortality || 0) - (oldProd?.dailyMortality || 0);
          if (mortalityDelta !== 0) {
            await adjustFlockLayerCount(
              mortalityDelta,
              prodForm.date,
              mortalityDelta > 0
                ? 'زيادة نفوق بعد تعديل سجل الإنتاج اليومي'
                : 'استرجاع وتصحيح عدد الدجاج بعد تعديل النفوق في الإنتاج اليومي'
            );
          }
        },
        { successMessage: 'تم تحديث سجل الإنتاج اليومي', errorMessage: 'تعذر تحديث سجل الإنتاج' }
      );

      if (ok) {
        closeEditProdModal();
        await loadData();
      }
      return;
    }

    // حماية ضد الكتابة فوق سجل موجود لنفس التاريخ دون علم المستخدم
    const existingForDate = productions.find(p => p.date === prodForm.date);
    if (existingForDate) {
      setDuplicateProdConflict(existingForDate);
      return;
    }

    const ok = await runAction(
      async () => {
        await db.dailyProduction.add({
          ...productionPayload,
          netSaleableEggs,
          productionRate,
        });
        if (prodForm.dailyMortality > 0) {
          await adjustFlockLayerCount(prodForm.dailyMortality, prodForm.date, 'نفوق مسجل من صفحة الإنتاج اليومي');
        }
      },
      { successMessage: 'تم تسجيل الإنتاج اليومي بنجاح', errorMessage: 'تعذر حفظ الإنتاج اليومي' }
    );
    if (ok) {
      resetQuickProdForm();
      await loadData();
    }
  }

  async function mergeDuplicateProduction() {
    if (!duplicateProdConflict?.id) return;
    const conflict = duplicateProdConflict;
    const merged = mergeDailyProductionRecords(conflict, {
      activeHenCount: prodForm.activeHenCount,
      dailyMortality: prodForm.dailyMortality,
      totalEggsCollected: prodForm.totalEggsCollected,
      brokenEggs: prodForm.brokenEggs,
      incubatorEggs: prodForm.incubatorEggs,
      personalUse: prodForm.personalUse,
      minTemp: parseOptionalTemperature(prodForm.minTemp),
      maxTemp: parseOptionalTemperature(prodForm.maxTemp),
    });
    const ok = await runAction(
      async () => {
        await db.dailyProduction.update(conflict.id!, merged);
        if (prodForm.dailyMortality > 0) {
          await adjustFlockLayerCount(
            prodForm.dailyMortality,
            conflict.date,
            'نفوق إضافي مدمج مع سجل الإنتاج اليومي'
          );
        }
      },
      { successMessage: 'تم دمج سجل الإنتاج بنجاح', errorMessage: 'تعذر دمج سجل الإنتاج' }
    );

    if (ok) {
      setDuplicateProdConflict(null);
      resetQuickProdForm();
      await loadData();
    }
  }

  function editDuplicateProduction() {
    if (!duplicateProdConflict) return;
    const target = duplicateProdConflict;
    setDuplicateProdConflict(null);
    openEditProdModal(target);
  }

  function openEditProdModal(prod: DailyProduction) {
    setProdDateError(null);
    setEditingProdId(prod.id || null);
    setProdForm({
      date: prod.date,
      activeHenCount: prod.activeHenCount,
      dailyMortality: prod.dailyMortality,
      totalEggsCollected: prod.totalEggsCollected,
      brokenEggs: prod.brokenEggs,
      incubatorEggs: prod.incubatorEggs,
      personalUse: prod.personalUse,
      minTemp: prod.minTemp != null ? String(prod.minTemp) : '',
      maxTemp: prod.maxTemp != null ? String(prod.maxTemp) : '',
    });
    setShowProdEditModal(true);
  }

  async function confirmDeleteProd() {
    if (!deleteProdId) return;
    const idToDelete = deleteProdId;
    const targetProd = productions.find(p => p.id === idToDelete);
    const ok = await runAction(
      async () => {
        await db.dailyProduction.delete(idToDelete);
        if (targetProd && targetProd.dailyMortality > 0) {
          await adjustFlockLayerCount(
            -targetProd.dailyMortality,
            targetProd.date,
            'استرجاع عدد الدجاج بعد حذف سجل الإنتاج اليومي'
          );
        }
      },
      { successMessage: 'تم حذف سجل الإنتاج', errorMessage: 'تعذر حذف سجل الإنتاج' }
    );
    if (ok) {
      setDeleteProdId(null);
      await loadData();
    }
  }

  // --- Sales Actions ---
  function getDefaultPriceForType(type: SaleType, unitType: 'unit' | 'tray'): number {
    const prices = settings?.sellingPrices;
    if (!prices) return 0;
    if (type === 'eggs') return unitType === 'tray' ? prices.tray : prices.egg;
    if (type === 'fertilizedEggs') return prices.fertilizedEgg;
    if (type === 'chicks') return prices.chick;
    if (type === 'culledHens') return prices.culledHen;
    if (type === 'males') return prices.maleBroiler;
    if (type === 'manure') return prices.manure;
    return 0;
  }

  function pickPreferredBirdGroup(type: BirdSaleType): FlockGroup | undefined {
    const candidates = flockGroups.filter(g => g.id && getAvailableCountForGroup(g, type) > 0);
    if (candidates.length === 0) return undefined;
    const preferred =
      type === 'chicks'
        ? candidates.find(g => g.category === 'chicks')
        : type === 'males'
          ? candidates.find(g => g.category === 'roosters' || g.category === 'broilers')
          : candidates.find(g => g.category === 'layers');
    return preferred || candidates[0];
  }

  function openCreateSaleModal() {
    setEditingSaleId(null);
    setSaleForm({
      date: todayISO(),
      type: 'eggs',
      quantity: 1,
      unitType: 'tray',
      unitPrice: settings?.sellingPrices.tray || 45,
      buyerName: '',
      customerId: '',
      paymentStatus: 'paid',
      paidAmount: settings?.sellingPrices.tray || 45,
      notes: '',
      flockGroupId: '',
      birdAge: '',
    });
    setShowSaleForm(true);
  }

  function openBirdSaleModal(defaultType: BirdSaleType) {
    setEditingSaleId(null);
    const defaultGroup = pickPreferredBirdGroup(defaultType);
    const price = getDefaultPriceForType(defaultType, 'unit');
    setSaleForm({
      date: todayISO(),
      type: defaultType,
      quantity: 1,
      unitType: 'unit',
      unitPrice: price,
      buyerName: '',
      customerId: '',
      paymentStatus: 'paid',
      paidAmount: price,
      notes: '',
      flockGroupId: defaultGroup?.id ?? '',
      birdAge: defaultGroup ? formatDefaultBirdAge(defaultGroup) : '',
    });
    setTab('sales');
    setShowSaleForm(true);
  }

  function openEditSaleModal(sale: Sale) {
    setEditingSaleId(sale.id || null);
    setSaleForm({
      date: sale.date,
      type: sale.type,
      quantity: sale.quantity,
      unitType: sale.unitType,
      unitPrice: sale.unitPrice,
      buyerName: sale.buyerName || '',
      customerId: sale.customerId || '',
      paymentStatus: sale.paymentStatus || 'paid',
      paidAmount: getSalePaidAmount(sale),
      notes: sale.notes || '',
      flockGroupId: '',
      birdAge: '',
    });
    setShowSaleForm(true);
  }

  const isNewBirdSale = !editingSaleId && isBirdSaleType(saleForm.type);
  const matchingBirdGroups = isBirdSaleType(saleForm.type)
    ? flockGroups.filter(g => g.id && getAvailableCountForGroup(g, saleForm.type as BirdSaleType) > 0)
    : [];
  const selectedBirdGroup =
    saleForm.flockGroupId !== ''
      ? flockGroups.find(g => g.id === Number(saleForm.flockGroupId))
      : undefined;
  const availableInSelectedGroup =
    selectedBirdGroup && isBirdSaleType(saleForm.type)
      ? getAvailableCountForGroup(selectedBirdGroup, saleForm.type)
      : 0;
  const birdSaleInvalid =
    isNewBirdSale &&
    (!selectedBirdGroup ||
      !Number.isInteger(saleForm.quantity) ||
      saleForm.quantity <= 0 ||
      saleForm.quantity > availableInSelectedGroup);

  async function saveSale() {
    const qty = Number(saleForm.quantity);
    const unitPrice = Number(saleForm.unitPrice);
    if (!Number.isFinite(qty) || qty <= 0) {
      showError('يرجى إدخال كمية صالحة أكبر من صفر');
      return;
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      showError('يرجى إدخال سعر وحدة صالح');
      return;
    }

    const total = Math.round(qty * unitPrice * 100) / 100;
    const paidAmount =
      saleForm.paymentStatus === 'paid'
        ? total
        : saleForm.paymentStatus === 'unpaid'
          ? 0
          : Math.min(total, Math.max(0, Number(saleForm.paidAmount) || 0));
    const paymentStatus: PaymentStatus =
      paidAmount >= total - 0.01 ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid';

    const selectedCust = saleForm.customerId
      ? customers.find(c => c.id === Number(saleForm.customerId))
      : undefined;

    if (!editingSaleId && isBirdSaleType(saleForm.type)) {
      if (!selectedBirdGroup || !selectedBirdGroup.id) {
        showError('يرجى اختيار القطيع الذي تم البيع منه');
        return;
      }
      if (!Number.isInteger(qty) || qty > availableInSelectedGroup) {
        showError(
          `العدد المطلوب (${qty}) يتجاوز المتاح في "${selectedBirdGroup.name}" (${availableInSelectedGroup} ${getBirdUnitLabel(saleForm.type)}).`
        );
        return;
      }

      const groupName = selectedBirdGroup.name;
      const ok = await runAction(
        async () => {
          const res = await fetch('/api/transactions/bird-sale', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              date: saleForm.date,
              type: saleForm.type,
              flockGroupId: selectedBirdGroup.id,
              quantity: qty,
              unitPrice,
              birdAge: saleForm.birdAge.trim() || undefined,
              customerId: selectedCust ? selectedCust.id : null,
              buyerName: (selectedCust ? selectedCust.name : saleForm.buyerName).trim() || undefined,
              paymentStatus,
              paidAmount,
              notes: saleForm.notes.trim() || undefined,
            }),
          });
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(errData?.error || 'تعذر تسجيل بيع الطيور وتحديث القطيع');
          }
        },
        {
          successMessage: `تم تسجيل البيع وخصم ${qty} من "${groupName}" تلقائياً`,
          errorMessage: 'تعذر تسجيل بيع الطيور',
        }
      );
      if (ok) {
        setShowSaleForm(false);
        setEditingSaleId(null);
        await loadData();
      }
      return;
    }

    const payload = {
      date: saleForm.date,
      type: saleForm.type,
      quantity: qty,
      unitType: saleForm.unitType,
      unitPrice,
      total,
      customerId: selectedCust ? selectedCust.id : null,
      buyerName: selectedCust ? selectedCust.name : saleForm.buyerName,
      paidAmount,
      paymentStatus,
      notes: saleForm.notes,
    };

    const ok = await runAction(
      () => (editingSaleId ? db.sales.update(editingSaleId, payload) : db.sales.add(payload)),
      {
        successMessage: editingSaleId ? 'تم تحديث عملية البيع' : 'تم تسجيل عملية البيع بنجاح',
        errorMessage: 'تعذر حفظ عملية البيع',
      }
    );
    if (ok) {
      setShowSaleForm(false);
      setEditingSaleId(null);
      await loadData();
    }
  }

  async function confirmDeleteSale() {
    if (!deleteSaleId) return;
    const idToDelete = deleteSaleId;
    const ok = await runAction(
      () => db.sales.delete(idToDelete),
      { successMessage: 'تم حذف عملية البيع', errorMessage: 'تعذر حذف عملية البيع' }
    );
    if (ok) {
      setDeleteSaleId(null);
      await loadData();
    }
  }

  const sym = settings?.currencySymbol || 'د.م';
  const unitEggPrice = settings?.sellingPrices.egg || 1.5;
  const trayEggPrice = settings?.sellingPrices.tray || 45;
  const eggInventory = computeEggInventorySummary(productions, sales, unitEggPrice);
  const currentEggsStock = eggInventory.currentEggsStock;
  const currentStockEstimatedValue = eggInventory.estimatedValue;
  const eggProfit = computeEggProductionProfitSummary(
    sales,
    expenses,
    feedMovements,
    currentEggsStock,
    unitEggPrice
  );
  const feedBreakdown = summarizeFeedExpensesByTarget(expenses, feedMovements);
  const activeLayersForForecast = getActiveLayingHensFromFlock(flockGroups);
  const eggGoalForecast = computeEggProfitGoalForecast({
    targetProfit: profitGoalMad,
    currentNetProfit: eggProfit.eggNetProfit,
    productions,
    eggSales: sales,
    layerFeedExpenses: eggProfit.layerFeedExpenses,
    activeHenCount: activeLayersForForecast,
    fallbackEggPrice: unitEggPrice,
    layerFeedPricePerKg: settings?.feedPrices.layer,
    dailyLayerFeedGramsPerHen: settings?.dailyFeedConsumption.layer,
    todayIso: todayISO(),
  });
  const directEggExpenseRows = [
    ...eggProfit.layerFeedExpenses,
    ...eggProfit.otherEggDirectExpenses,
  ].sort((a, b) => b.date.localeCompare(a.date) || (b.id ?? 0) - (a.id ?? 0));

  // --- Quick "تم البيع" & Partial Sale (بيع جزئي أو كامل للمخزون) ---
  function openQuickSell(availableEggs: number, mode: 'full' | 'partial' = 'full') {
    const defaultTrayPrice = trayEggPrice;
    const defaultUnitPrice = unitEggPrice;

    if (mode === 'partial') {
      setQuickSellUnitType('unit');
      setQuickSellQuantity(availableEggs >= 20 ? 20 : availableEggs > 0 ? availableEggs : 1);
      setQuickSellUnitPrice(defaultUnitPrice);
    } else if (availableEggs >= 30) {
      const trays = Math.floor(availableEggs / 30);
      setQuickSellUnitType('tray');
      setQuickSellQuantity(trays);
      setQuickSellUnitPrice(defaultTrayPrice);
    } else {
      setQuickSellUnitType('unit');
      setQuickSellQuantity(availableEggs > 0 ? availableEggs : 1);
      setQuickSellUnitPrice(defaultUnitPrice);
    }
    setQuickSellDate(todayISO());
    setQuickSellBuyer('');
    setQuickSellCustomerId('');
    setQuickSellPaymentStatus('paid');
    setQuickSellPaidAmount(0);
    setQuickSellAllowOversell(false);
    setShowQuickSellModal(true);
  }

  async function executeQuickSell() {
    const qty = Math.max(0, Number(quickSellQuantity) || 0);
    if (qty <= 0) return;

    const { eggsToDeduct, remainingStock, exceedsStock } = previewEggSaleDeduction(
      currentEggsStock,
      qty,
      quickSellUnitType
    );
    if (exceedsStock && !quickSellAllowOversell) return;

    const total = qty * quickSellUnitPrice;
    const paidAmount =
      quickSellPaymentStatus === 'paid'
        ? total
        : quickSellPaymentStatus === 'unpaid'
          ? 0
          : Math.min(total, Math.max(0, Number(quickSellPaidAmount) || 0));
    const paymentStatus: PaymentStatus =
      paidAmount >= total ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid';
    const selectedCust = quickSellCustomerId
      ? customers.find(c => c.id === Number(quickSellCustomerId))
      : undefined;

    const isPartial = currentEggsStock > 0 && eggsToDeduct < currentEggsStock;
    const saleNote = isPartial
      ? `بيع جزئي (${eggsToDeduct} بيضة) — المتبقي بالمخزون: ${remainingStock} بيضة`
      : 'تم البيع السريع من المخزون الحالي';

    const ok = await runAction(
      () =>
        db.sales.add({
          date: quickSellDate || todayISO(),
          type: 'eggs',
          quantity: qty,
          unitType: quickSellUnitType,
          unitPrice: Number(quickSellUnitPrice),
          total,
          customerId: selectedCust ? selectedCust.id : null,
          buyerName: selectedCust ? selectedCust.name : (quickSellBuyer || 'بيع مباشر'),
          paidAmount,
          paymentStatus,
          notes: saleNote,
        }),
      { successMessage: 'تم تسجيل البيع وتحديث المخزون', errorMessage: 'تعذر تسجيل عملية البيع' }
    );
    if (ok) {
      setShowQuickSellModal(false);
      await loadData();
    }
  }

  // --- Customers & Debts Actions ---
  function openCreateCustomerModal() {
    setEditingCustomerId(null);
    setCustomerForm({ name: '', phone: '', address: '', notes: '' });
    setShowCustomerModal(true);
  }

  function openEditCustomerModal(c: Customer) {
    setEditingCustomerId(c.id || null);
    setCustomerForm({ name: c.name, phone: c.phone || '', address: c.address || '', notes: c.notes || '' });
    setShowCustomerModal(true);
  }

  async function saveCustomer() {
    if (!customerForm.name.trim()) return;
    const ok = await runAction(
      () =>
        editingCustomerId
          ? db.customers.update(editingCustomerId, customerForm)
          : db.customers.add(customerForm),
      {
        successMessage: editingCustomerId ? 'تم تحديث بيانات الزبون' : 'تمت إضافة الزبون بنجاح',
        errorMessage: 'تعذر حفظ بيانات الزبون',
      }
    );
    if (ok) {
      setShowCustomerModal(false);
      setEditingCustomerId(null);
      await loadData();
    }
  }

  async function confirmDeleteCustomer() {
    if (!deleteCustomerId) return;
    const idToDelete = deleteCustomerId;
    const ok = await runAction(
      () => db.customers.delete(idToDelete),
      { successMessage: 'تم حذف الزبون', errorMessage: 'تعذر حذف الزبون' }
    );
    if (ok) {
      setDeleteCustomerId(null);
      await loadData();
    }
  }

  function openPayDebtModal(opts: { customerId?: number; customerName: string; saleId?: number; remainingDebt: number }) {
    setPayDebtForm({
      date: todayISO(),
      customerId: opts.customerId,
      customerName: opts.customerName,
      saleId: opts.saleId,
      amount: opts.remainingDebt,
      maxAmount: opts.remainingDebt,
      paymentMethod: 'cash',
      notes: '',
    });
    setShowPayDebtModal(true);
  }

  async function executeDebtPayment() {
    const requestedAmt = Math.max(0, Number(payDebtForm.amount) || 0);
    if (requestedAmt <= 0 || !payDebtForm.customerName.trim()) return;

    const targetSales = (
      payDebtForm.saleId
        ? sales.filter(s => s.id === payDebtForm.saleId)
        : sales.filter(s => {
            const matchesCust = payDebtForm.customerId
              ? s.customerId === payDebtForm.customerId
              : (s.buyerName || '').trim() === payDebtForm.customerName.trim();
            return matchesCust && getSaleRemainingDebt(s) > 0;
          })
    ).sort((a, b) => a.date.localeCompare(b.date));

    const maxRemaining = Math.round(
      targetSales.reduce((sum, s) => sum + getSaleRemainingDebt(s), 0) * 100
    ) / 100;
    if (maxRemaining <= 0) return;

    const payAmt = Math.min(requestedAmt, maxRemaining);

    const ok = await runAction(
      async () => {
        await db.debtPayments.add({
          date: payDebtForm.date,
          customerId: payDebtForm.customerId || null,
          customerName: payDebtForm.customerName,
          saleId: payDebtForm.saleId || null,
          amount: payAmt,
          paymentMethod: payDebtForm.paymentMethod,
          notes: payDebtForm.notes || undefined,
        });

        // توزيع الدفعة على الفواتير غير الخالصة (إما فاتورة محددة أو الأقدم أولاً)
        let remainingToApply = payAmt;

        for (const s of targetSales) {
          if (remainingToApply <= 0) break;
          const owed = getSaleRemainingDebt(s);
          if (owed <= 0) continue;
          const applied = Math.min(owed, remainingToApply);
          const newPaid = Math.round((getSalePaidAmount(s) + applied) * 100) / 100;
          const newStatus: PaymentStatus = newPaid >= s.total - 0.01 ? 'paid' : 'partial';
          await db.sales.update(s.id!, {
            paidAmount: newPaid,
            paymentStatus: newStatus,
          });
          remainingToApply = Math.round((remainingToApply - applied) * 100) / 100;
        }
      },
      { successMessage: 'تم تسجيل التسديد وتحديث الفواتير', errorMessage: 'تعذر تسجيل التسديد' }
    );

    if (ok) {
      setShowPayDebtModal(false);
      await loadData();
    }
  }

  async function confirmDeletePayment() {
    if (!deletePaymentId) return;
    const idToDelete = deletePaymentId;
    const payment = debtPayments.find(p => p.id === idToDelete);
    const ok = await runAction(
      async () => {
        if (payment && payment.amount > 0) {
          let remainingToRevert = payment.amount;
          const candidateSales = payment.saleId
            ? sales.filter(s => s.id === payment.saleId)
            : sales
              .filter(s => {
                const matchesCust = payment.customerId
                  ? s.customerId === payment.customerId
                  : (s.buyerName || '').trim() === payment.customerName.trim();
                return matchesCust && getSalePaidAmount(s) > 0;
              })
              // عكس التوزيع: نخصم من الأحدث فالأقدم
              .sort((a, b) => b.date.localeCompare(a.date) || (b.id || 0) - (a.id || 0));

          for (const s of candidateSales) {
            if (remainingToRevert <= 0 || !s.id) break;
            const currentPaid = getSalePaidAmount(s);
            if (currentPaid <= 0) continue;
            const revertAmt = Math.min(currentPaid, remainingToRevert);
            const newPaid = Math.max(0, Math.round((currentPaid - revertAmt) * 100) / 100);
            const newStatus: PaymentStatus =
              newPaid >= s.total - 0.01 ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';
            await db.sales.update(s.id, {
              paidAmount: newPaid,
              paymentStatus: newStatus,
            });
            remainingToRevert = Math.round((remainingToRevert - revertAmt) * 100) / 100;
          }
        }
        await db.debtPayments.delete(idToDelete);
      },
      { successMessage: 'تم حذف التسديد وإرجاع الدين', errorMessage: 'تعذر حذف سجل التسديد' }
    );
    if (ok) {
      setDeletePaymentId(null);
      await loadData();
    }
  }

  // --- Change Selling Prices ---
  function openPriceModal() {
    setEditingEggPrice(settings?.sellingPrices.egg || 1.5);
    setEditingTrayPrice(settings?.sellingPrices.tray || 45);
    setShowPriceModal(true);
  }

  async function saveNewPrices() {
    if (!settings) return;
    const updatedSellingPrices = {
      ...settings.sellingPrices,
      egg: Number(editingEggPrice),
      tray: Number(editingTrayPrice),
    };
    const ok = await runAction(
      () => updateSettings({ sellingPrices: updatedSellingPrices }),
      { successMessage: 'تم تحديث أسعار البيع بنجاح', errorMessage: 'تعذر تحديث أسعار البيع' }
    );
    if (ok) {
      setShowPriceModal(false);
      await loadData();
    }
  }

  // تجميع حسابات الزبائن والديون (دمج جدول الزبائن مع المبيعات الآجلة/الجزئية)
  const customerLedger = useMemo(() => {
    type LedgerRow = {
      key: string;
      customerId?: number;
      name: string;
      phone?: string;
      address?: string;
      notes?: string;
      totalPurchases: number;
      totalPaid: number;
      remainingDebt: number;
      salesCount: number;
      isRegistered: boolean;
    };

    const map = new Map<string, LedgerRow>();

    for (const c of customers) {
      map.set(`id:${c.id}`, {
        key: `id:${c.id}`,
        customerId: c.id,
        name: c.name,
        phone: c.phone,
        address: c.address,
        notes: c.notes,
        totalPurchases: 0,
        totalPaid: 0,
        remainingDebt: 0,
        salesCount: 0,
        isRegistered: true,
      });
    }

    for (const s of sales) {
      const paid = getSalePaidAmount(s);
      const owed = getSaleRemainingDebt(s);
      let key = s.customerId ? `id:${s.customerId}` : '';
      if (!key || !map.has(key)) {
        const bName = (s.buyerName || '').trim();
        // إخفاء مبيعات "بيع مباشر" المدفوعة بالكامل فقط، مع إظهار أي بيع آجل غير مسدد لتسويته
        if (!bName || (bName === 'بيع مباشر' && owed <= 0)) continue;
        // مطابقة بالاسم مع زبون مسجل إن وجد
        const matchedCust = customers.find(c => c.name.trim() === bName);
        if (matchedCust) {
          key = `id:${matchedCust.id}`;
        } else {
          key = `name:${bName}`;
          if (!map.has(key)) {
            map.set(key, {
              key,
              name: bName,
              totalPurchases: 0,
              totalPaid: 0,
              remainingDebt: 0,
              salesCount: 0,
              isRegistered: false,
            });
          }
        }
      }
      const row = map.get(key)!;
      row.totalPurchases += s.total;
      row.totalPaid += paid;
      row.remainingDebt = Math.round((row.remainingDebt + owed) * 100) / 100;
      row.salesCount += 1;
    }

    return Array.from(map.values()).sort((a, b) => b.remainingDebt - a.remainingDebt || b.totalPurchases - a.totalPurchases);
  }, [customers, sales]);

  const totalOutstandingDebt = useMemo(
    () => sales.reduce((sum, s) => sum + getSaleRemainingDebt(s), 0),
    [sales]
  );
  const debtorsCount = useMemo(
    () => customerLedger.filter(c => c.remainingDebt > 0).length,
    [customerLedger]
  );
  const totalDebtPaymentsCollected = useMemo(
    () => debtPayments.reduce((sum, p) => sum + p.amount, 0),
    [debtPayments]
  );

  const prodSaleStatuses = useMemo(
    () => computeProductionEggSaleStatuses(productions, sales),
    [productions, sales]
  );

  const tempAnalysis = useMemo(() => {
    const scope = prodMonth ? productions.filter(p => getMonthKey(p.date) === prodMonth) : productions;
    return computeTemperatureProductionAnalysis(scope);
  }, [productions, prodMonth]);

  if (loading) return <AppShell><LoadingSpinner /></AppShell>;

  // فلترة حسب الشهر للعرض في الجدول
  const filteredProds = prodMonth ? productions.filter(p => getMonthKey(p.date) === prodMonth) : productions;
  const avgRate = filteredProds.length > 0 ? filteredProds.reduce((s, p) => s + p.productionRate, 0) / filteredProds.length : 0;
  const totalEggs = filteredProds.reduce((s, p) => s + p.totalEggsCollected, 0);
  const totalSaleable = filteredProds.reduce((s, p) => s + p.netSaleableEggs, 0);

  let filteredSales = salesTypeFilter === 'all' ? sales : sales.filter(s => s.type === salesTypeFilter);
  if (salesMonth) filteredSales = filteredSales.filter(s => getMonthKey(s.date) === salesMonth);
  if (salesPaymentFilter !== 'all') {
    filteredSales = filteredSales.filter(s => (s.paymentStatus || 'paid') === salesPaymentFilter);
  }
  const totalSalesRevenue = filteredSales.reduce((s, sl) => s + sl.total, 0);

  const prodMonths = [...new Set(productions.map(p => getMonthKey(p.date)))].sort().reverse();
  const saleMonths = [...new Set(sales.map(s => getMonthKey(s.date)))].sort().reverse();

  return (
    <AppShell>
      {/* 🌟 بطاقة المخزون الفوري وسعر البيع وزر "بيع جزئي" / "تم البيع" 🌟 */}
      <Card className="p-5 mb-6 bg-gradient-to-l from-blue-50 via-indigo-50/40 to-white border-blue-200">
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-6">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-blue-600 text-white rounded-2xl shadow-sm">
                <Egg className="w-7 h-7" />
              </div>
              <div>
                <p className="text-xs text-slate-500 font-medium">مجموع البيض الموجود حالياً (المخزون الجاهز)</p>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-extrabold text-blue-900">{formatNumber(currentEggsStock)}</span>
                  <span className="text-sm text-blue-700 font-bold">بيضة</span>
                  {currentEggsStock >= 30 && (
                    <span className="text-xs bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full font-medium">
                      ≈ {eggInventory.availableTrays} صينية و {eggInventory.availableLooseEggs} بيضة
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="h-10 w-[1px] bg-slate-200 hidden md:block" />

            <div>
              <div className="flex items-center gap-1.5">
                <p className="text-xs text-slate-500 font-medium">سعر البيع المعتمد</p>
                <button
                  onClick={openPriceModal}
                  title="تغيير سعر البيع"
                  className="p-1 text-blue-600 hover:text-blue-800 hover:bg-blue-100 rounded-md transition"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-lg font-bold text-slate-800">{formatCurrency(unitEggPrice, sym)}</span>
                <span className="text-xs text-slate-400">للبيضة</span>
                <span className="text-slate-300">|</span>
                <span className="text-lg font-bold text-slate-800">{formatCurrency(trayEggPrice, sym)}</span>
                <span className="text-xs text-slate-400">للصينية (30)</span>
              </div>
            </div>

            <div className="h-10 w-[1px] bg-slate-200 hidden md:block" />

            <div>
              <p className="text-xs text-slate-500 font-medium">القيمة المالية للمخزون الحالي</p>
              <p className="text-lg font-extrabold text-emerald-700 mt-0.5">{formatCurrency(currentStockEstimatedValue, sym)}</p>
            </div>
          </div>

          {/* أزرار البيع السريع والبيع الجزئي */}
          <div className="w-full md:w-auto flex flex-col sm:flex-row gap-2.5">
            <button
              onClick={() => openQuickSell(currentEggsStock, 'partial')}
              className="flex items-center justify-center gap-2 px-5 py-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow-md hover:shadow-lg transition transform active:scale-95 text-sm"
            >
              <ShoppingCart className="w-4 h-4" />
              <span>بيع جزئي (عدد بيض)</span>
            </button>
            <button
              onClick={() => openQuickSell(currentEggsStock, 'full')}
              className="flex items-center justify-center gap-2 px-5 py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold shadow-md hover:shadow-lg transition transform active:scale-95 text-sm"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>تم البيع (الكل / صواني)</span>
            </button>
            <button
              onClick={() => openBirdSaleModal('males')}
              className="flex items-center justify-center gap-2 px-5 py-3.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold shadow-md hover:shadow-lg transition transform active:scale-95 text-sm"
            >
              <ShoppingCart className="w-4 h-4" />
              <span>بيع ديوك / كتاكيت</span>
            </button>
          </div>
        </div>
      </Card>

      {/* مصاريف البيض وصافي الربح */}
      <Card className="p-5 mb-6 border-slate-200 bg-gradient-to-br from-slate-50/60 to-white">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Wallet className="w-5 h-5 text-emerald-600" />
            <h3 className="font-bold text-slate-800">مصاريف البيض وصافي الربح</h3>
            <Badge color={eggProfit.eggNetProfit > 0 ? 'green' : eggProfit.eggNetProfit < 0 ? 'red' : 'slate'}>
              {eggProfit.eggNetProfit > 0 ? 'ربح صافي' : eggProfit.eggNetProfit < 0 ? 'عجز حالياً' : 'نقطة التعادل'}
            </Badge>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => setShowEggExpenseDetails(v => !v)}
              className="flex items-center gap-1 font-bold text-blue-600 hover:text-blue-800"
            >
              {showEggExpenseDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              {showEggExpenseDetails
                ? 'إخفاء تفاصيل المصاريف'
                : `تفاصيل مصاريف البيض (${directEggExpenseRows.length} بنود)`}
            </button>
            <Link
              href="/expenses"
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold transition"
            >
              إدارة المصاريف والأعلاف
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
            <p className="text-xs font-medium text-emerald-700">مداخيل البيض المباع</p>
            <p className="text-lg font-black text-emerald-900 mt-0.5">{formatCurrency(eggProfit.eggSalesRevenue, sym)}</p>
            <p className="text-[11px] text-emerald-700 mt-0.5">
              {eggProfit.eggSalesCount} بيضة مباعة
              {eggProfit.revenuePerEggSold !== null ? ` • ${formatCurrency(eggProfit.revenuePerEggSold, sym)}/بيضة` : ''}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-red-50/70 border border-red-200">
            <p className="text-xs font-medium text-red-700">مصاريف البيض وعلف البياض</p>
            <p className="text-lg font-black text-red-900 mt-0.5">{formatCurrency(eggProfit.totalDirectEggExpenses, sym)}</p>
            <p className="text-[11px] text-red-700 mt-0.5">
              {formatNumber(eggProfit.layerFeedKg)} كغ علف بياض
              {eggProfit.costPerEggSold !== null ? ` • تكلفة: ${formatCurrency(eggProfit.costPerEggSold, sym)}/بيضة` : ''}
            </p>
          </div>

          <div className={cn(
            'p-3.5 rounded-xl border',
            eggProfit.eggNetProfit > 0
              ? 'bg-emerald-50 border-emerald-300'
              : eggProfit.eggNetProfit < 0
                ? 'bg-rose-50 border-rose-300'
                : 'bg-slate-50 border-slate-300'
          )}>
            <div className="flex items-center justify-between gap-1">
              <p className="text-xs font-bold text-slate-700">صافي الربح (بعد المصاريف)</p>
              {eggProfit.eggNetProfit >= 0 ? (
                <TrendingUp className="w-4 h-4 text-emerald-600" />
              ) : (
                <TrendingDown className="w-4 h-4 text-rose-600" />
              )}
            </div>
            <p className={cn(
              'text-lg font-black mt-0.5',
              eggProfit.eggNetProfit > 0 ? 'text-emerald-700' : eggProfit.eggNetProfit < 0 ? 'text-rose-700' : 'text-slate-800'
            )}>
              {eggProfit.eggNetProfit > 0 ? '+' : ''}{formatCurrency(eggProfit.eggNetProfit, sym)}
            </p>
            <p className="text-[11px] text-slate-600 mt-0.5">
              {eggProfit.marginPercent !== null ? `الهامش: ${formatPercent(eggProfit.marginPercent)}` : '—'}
              {eggProfit.profitPerEggSold !== null ? ` • ${eggProfit.profitPerEggSold > 0 ? '+' : ''}${formatCurrency(eggProfit.profitPerEggSold, sym)}/بيضة` : ''}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200">
            <p className="text-xs font-medium text-blue-700">الربح باحتساب المخزون الحالي</p>
            <p className={cn(
              'text-lg font-black mt-0.5',
              eggProfit.eggProfitWithStock >= 0 ? 'text-blue-900' : 'text-rose-700'
            )}>
              {eggProfit.eggProfitWithStock > 0 ? '+' : ''}{formatCurrency(eggProfit.eggProfitWithStock, sym)}
            </p>
            <p className="text-[11px] text-blue-700 mt-0.5">
              +{formatCurrency(eggProfit.currentStockEstimatedValue, sym)} قيمة {currentEggsStock} بيضة غير مباعة
            </p>
          </div>
        </div>

        {/* مؤشر هدف الربح التفاعلي */}
        <div className="mt-4 p-4 rounded-xl bg-white border border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-indigo-600" />
              <span className="text-sm font-bold text-slate-800">مؤشر هدف الربح من البيض</span>
              <Badge color={eggGoalForecast.remainingProfit <= 0 ? 'green' : 'blue'}>
                {eggGoalForecast.remainingProfit <= 0
                  ? 'تم تحقيق الهدف 🎉'
                  : `${eggGoalForecast.progressPercent}%`}
              </Badge>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
              <span>الهدف:</span>
              <input
                type="number"
                min={50}
                step={50}
                value={profitGoalMad}
                onChange={e => handleProfitGoalChange(Number(e.target.value))}
                className="w-24 px-2 py-1 border border-slate-300 rounded-lg text-center font-bold text-slate-800 bg-slate-50"
              />
              <span>{sym}</span>
            </label>
          </div>

          <div className="space-y-1">
            <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden">
              <div
                className={cn(
                  'h-full transition-all duration-300',
                  eggGoalForecast.remainingProfit <= 0 ? 'bg-emerald-500' : 'bg-indigo-500'
                )}
                style={{ width: `${eggGoalForecast.progressPercent}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
              <span>
                المحقق حالياً: <strong className="text-slate-900">{formatCurrency(eggGoalForecast.currentNetProfit, sym)}</strong> من {formatCurrency(eggGoalForecast.targetProfit, sym)}
              </span>
              <span>
                المتبقي للهدف: <strong className="text-indigo-700">{formatCurrency(eggGoalForecast.remainingProfit, sym)}</strong>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-[11px] text-slate-500 font-medium">بالمعدل الحالي (علف مسجّل)</p>
              <p className={cn('font-black mt-0.5', eggGoalForecast.dailyNetProfitRecorded > 0 ? 'text-emerald-700' : 'text-rose-600')}>
                {eggGoalForecast.dailyNetProfitRecorded > 0 ? '+' : ''}{formatCurrency(eggGoalForecast.dailyNetProfitRecorded, sym)} / يوم
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5">
                {eggGoalForecast.daysToGoalRecorded === 0
                  ? 'تم بلوغ الهدف ✓'
                  : eggGoalForecast.daysToGoalRecorded !== null && eggGoalForecast.estimatedDateRecorded
                    ? `~${eggGoalForecast.daysToGoalRecorded} يوم (${formatDate(eggGoalForecast.estimatedDateRecorded)})`
                    : 'يحتاج زيادة الإنتاج أو السعر'}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-amber-50/60 border border-amber-200">
              <p className="text-[11px] text-amber-800 font-medium">باحتساب العلف القياسي الكامل</p>
              <p className={cn('font-black mt-0.5', eggGoalForecast.dailyNetProfitStandard > 0 ? 'text-amber-900' : 'text-rose-600')}>
                {eggGoalForecast.dailyNetProfitStandard > 0 ? '+' : ''}{formatCurrency(eggGoalForecast.dailyNetProfitStandard, sym)} / يوم
              </p>
              <p className="text-[11px] text-amber-800 mt-0.5">
                {eggGoalForecast.daysToGoalStandard === 0
                  ? 'تم بلوغ الهدف ✓'
                  : eggGoalForecast.daysToGoalStandard !== null && eggGoalForecast.estimatedDateStandard
                    ? `~${eggGoalForecast.daysToGoalStandard} يوم (${formatDate(eggGoalForecast.estimatedDateStandard)})`
                    : 'يحتاج رفع نسبة الوضع'}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200">
              <p className="text-[11px] text-emerald-800 font-medium">
                لو ارتفع الإنتاج إلى 60% ({eggGoalForecast.targetEggsAt60Pct} بيضة/يوم)
              </p>
              <p className="font-black text-emerald-800 mt-0.5">
                {eggGoalForecast.dailyNetProfitAt60Pct > 0 ? '+' : ''}{formatCurrency(eggGoalForecast.dailyNetProfitAt60Pct, sym)} / يوم
              </p>
              <p className="text-[11px] text-emerald-700 mt-0.5">
                {eggGoalForecast.daysToGoalAt60Pct === 0
                  ? 'تم بلوغ الهدف ✓'
                  : eggGoalForecast.daysToGoalAt60Pct !== null && eggGoalForecast.estimatedDateAt60Pct
                    ? `~${eggGoalForecast.daysToGoalAt60Pct} يوم فقط (${formatDate(eggGoalForecast.estimatedDateAt60Pct)})`
                    : '—'}
              </p>
            </div>
          </div>

          <p className="text-[11px] text-slate-500">
            أساس التوقع التلقائي (آخر {eggGoalForecast.recentSampleDays} أيام مكتملة): متوسط البيع {formatNumber(eggGoalForecast.avgNetEggsPerDay)} بيضة/يوم • متوسط السعر {formatCurrency(eggGoalForecast.avgSellingPrice, sym)} • علف مسجّل {formatCurrency(eggGoalForecast.recordedDailyFeedCost, sym)}/يوم • علف قياسي {formatCurrency(eggGoalForecast.standardDailyFeedCost, sym)}/يوم.
          </p>
        </div>

        {/* ملاحظات الشفافية وعزل مصاريف الكتاكيت والعلف العام */}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-2">
          <span>
            ✅ تم عزل مصاريف علف الكتاكيت ({formatCurrency(feedBreakdown.chicks.totalCost, sym)} • {formatNumber(feedBreakdown.chicks.totalKg)} كغ) ومصاريف الفقاسة والأدوية عن ربح البيض.
          </span>
          {eggProfit.unassignedFeedCost > 0 && (
            <span className="text-amber-700 font-semibold">
              ⚠️ علف عام غير مصنّف: {formatCurrency(eggProfit.unassignedFeedCost, sym)} (لو حُسب مع البيض يصبح الصافي: {formatCurrency(eggProfit.eggNetProfitIncludingUnassignedFeed, sym)})
            </span>
          )}
          {eggProfit.generalFlockSharedCost > 0 && (
            <span className="text-slate-500">
              • نقل وتنظيف عام للقطيع: {formatCurrency(eggProfit.generalFlockSharedCost, sym)} (غير مخصوم أعلاه)
            </span>
          )}
        </div>

        {/* جدول تفاصيل مصاريف البيض والدجاج البياض */}
        {showEggExpenseDetails && (
          <div className="mt-4 overflow-x-auto border border-slate-200 rounded-xl bg-white">
            <table className="data-table">
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>الوصف</th>
                  <th>الوزن</th>
                  <th>المبلغ</th>
                </tr>
              </thead>
              <tbody>
                {directEggExpenseRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="text-center py-4 text-slate-400">
                      لا توجد مصاريف بيض أو علف بياض مسجلة بعد
                    </td>
                  </tr>
                ) : (
                  directEggExpenseRows.map(e => {
                    const kg = extractFeedKgForExpense(e, feedMovements);
                    return (
                      <tr key={e.id}>
                        <td className="font-medium">{formatDate(e.date)}</td>
                        <td>{e.description}</td>
                        <td>{kg > 0 ? `${kg} كغ` : '—'}</td>
                        <td className="font-bold text-red-600">{formatCurrency(e.total, sym)}</td>
                      </tr>
                    );
                  })
                )}
                {eggProfit.unassignedFeedExpenses.map(e => (
                  <tr key={`unassigned-${e.id}`} className="bg-amber-50/50">
                    <td className="font-medium">{formatDate(e.date)}</td>
                    <td>
                      {e.description}{' '}
                      <Badge color="amber">علف غير مصنّف</Badge>
                    </td>
                    <td>—</td>
                    <td className="font-bold text-amber-700">{formatCurrency(e.total, sym)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 bg-slate-100 p-1 rounded-xl mb-6 w-fit">
        <button onClick={() => setTab('production')} className={cn('px-5 py-2 rounded-lg text-sm font-medium transition', tab === 'production' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700')}>
          <span className="flex items-center gap-2"><Egg className="w-4 h-4" />الإنتاج اليومي</span>
        </button>
        <button onClick={() => setTab('sales')} className={cn('px-5 py-2 rounded-lg text-sm font-medium transition', tab === 'sales' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700')}>
          <span className="flex items-center gap-2"><ShoppingCart className="w-4 h-4" />سجل المبيعات</span>
        </button>
        <button onClick={() => setTab('debts')} className={cn('px-5 py-2 rounded-lg text-sm font-medium transition', tab === 'debts' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700')}>
          <span className="flex items-center gap-2">
            <Users className="w-4 h-4" />
            الزبائن والديون
            {totalOutstandingDebt > 0 && (
              <span className="px-1.5 py-0.5 text-[11px] font-bold bg-red-100 text-red-700 rounded-full">
                {formatCurrency(totalOutstandingDebt, sym)}
              </span>
            )}
          </span>
        </button>
      </div>

      {tab === 'production' && (
        <>
          {/* Quick Entry */}
          <Card className="p-5 mb-6">
            <h3 className="font-bold text-slate-800 mb-4">📝 تسجيل إنتاج يومي جديد</h3>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">التاريخ</label>
                <input type="date" value={prodForm.date} onChange={e => setProdForm(p => ({ ...p, date: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  عدد الدجاج
                  {getActiveLayingHensFromFlock(flockGroups) > 0 && (
                    <span className="text-[10px] text-emerald-600 font-bold mr-1">
                      (مربوط بالقطيع: {getActiveLayingHensFromFlock(flockGroups)})
                    </span>
                  )}
                </label>
                <input type="number" value={prodForm.activeHenCount} onChange={e => setProdForm(p => ({ ...p, activeHenCount: +e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">النفوق</label>
                <input type="number" value={prodForm.dailyMortality} onChange={e => setProdForm(p => ({ ...p, dailyMortality: +e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">إجمالي البيض</label>
                <input type="number" value={prodForm.totalEggsCollected} onChange={e => setProdForm(p => ({ ...p, totalEggsCollected: +e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">مكسور</label>
                <input type="number" value={prodForm.brokenEggs} onChange={e => setProdForm(p => ({ ...p, brokenEggs: +e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">للفقاسة</label>
                <input type="number" value={prodForm.incubatorEggs} onChange={e => setProdForm(p => ({ ...p, incubatorEggs: +e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">استهلاك</label>
                <input type="number" value={prodForm.personalUse} onChange={e => setProdForm(p => ({ ...p, personalUse: +e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-sky-700 mb-1">الحرارة الدنيا (°C)</label>
                <input
                  type="number"
                  step="0.5"
                  placeholder="مثال: 14"
                  value={prodForm.minTemp}
                  onChange={e => setProdForm(p => ({ ...p, minTemp: e.target.value }))}
                  className="w-full px-3 py-2 border border-sky-200 rounded-lg text-sm focus:border-sky-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-rose-700 mb-1">الحرارة القصوى (°C)</label>
                <input
                  type="number"
                  step="0.5"
                  placeholder="مثال: 28"
                  value={prodForm.maxTemp}
                  onChange={e => setProdForm(p => ({ ...p, maxTemp: e.target.value }))}
                  className="w-full px-3 py-2 border border-rose-200 rounded-lg text-sm focus:border-rose-400"
                />
              </div>
              <div className="flex items-end">
                <button onClick={saveProduction} className="w-full py-2 bg-blue-600 text-white rounded-lg text-sm font-bold hover:bg-blue-700 transition">
                  حفظ الإنتاج ✓
                </button>
              </div>
            </div>
            {!showProdEditModal && prodDateError && (
              <p className="mt-3 text-xs text-red-600 font-medium flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {prodDateError}
              </p>
            )}
            <div className="mt-3 flex gap-4 text-sm">
              <span className="text-blue-600 font-medium">صافي البيع: {Math.max(0, prodForm.totalEggsCollected - prodForm.brokenEggs - prodForm.incubatorEggs - prodForm.personalUse)}</span>
              <span className="text-emerald-600 font-medium">نسبة الإنتاج: {prodForm.activeHenCount > 0 ? formatPercent((prodForm.totalEggsCollected / prodForm.activeHenCount) * 100) : '0%'}</span>
            </div>
          </Card>

          {/* Summary Stats */}
          <div className="grid grid-cols-3 gap-4 mb-6">
            <Card className="p-4 text-center"><p className="text-xs text-slate-500">متوسط الإنتاج</p><p className="text-xl font-bold text-blue-600">{formatPercent(avgRate)}</p></Card>
            <Card className="p-4 text-center"><p className="text-xs text-slate-500">إجمالي البيض المجموع</p><p className="text-xl font-bold text-slate-800">{formatNumber(totalEggs)}</p></Card>
            <Card className="p-4 text-center"><p className="text-xs text-slate-500">صافي البيض المعد للبيع</p><p className="text-xl font-bold text-emerald-600">{formatNumber(totalSaleable)}</p></Card>
          </div>

          {/* Temperature Impact Analysis Section */}
          <Card className="p-5 mb-6 border-orange-100 bg-gradient-to-br from-white via-white to-amber-50/30">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <Thermometer className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-800">تحليل تأثير الحرارة على الإنتاج</h3>
                  <p className="text-xs text-slate-500">
                    مقارنة نسبة الوضع والكسور والنفوق مع درجات الحرارة اليومية (النطاق المثالي {OPTIMAL_TEMP_MIN_C}–{OPTIMAL_TEMP_MAX_C}°C)
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge color={tempAnalysis.trackedDays > 0 ? 'blue' : 'slate'}>
                  {tempAnalysis.trackedDays} من {tempAnalysis.totalDays} يوم مرصود حرارياً
                </Badge>
                {tempAnalysis.overallAvgMinTemp !== null && (
                  <span className="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700 border border-sky-200 font-semibold">
                    متوسط الدنيا: {tempAnalysis.overallAvgMinTemp}°C
                  </span>
                )}
                {tempAnalysis.overallAvgMaxTemp !== null && (
                  <span className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
                    متوسط القصوى: {tempAnalysis.overallAvgMaxTemp}°C
                  </span>
                )}
              </div>
            </div>

            <div className={cn(
              'rounded-xl px-4 py-3 text-xs sm:text-sm font-medium border mb-4',
              tempAnalysis.trackedDays === 0
                ? 'bg-slate-50 text-slate-600 border-slate-200'
                : tempAnalysis.rateDeltaOptimalVsHot !== null && tempAnalysis.rateDeltaOptimalVsHot > 1
                  ? 'bg-amber-50 text-amber-900 border-amber-200'
                  : 'bg-blue-50 text-blue-900 border-blue-200'
            )}>
              {tempAnalysis.insight}
            </div>

            {tempAnalysis.trackedDays > 0 && (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-5">
                  <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3.5">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-bold text-sky-800">{tempAnalysis.coldStats.label}</span>
                      <Badge color="blue">{tempAnalysis.coldStats.daysCount} يوم</Badge>
                    </div>
                    {tempAnalysis.coldStats.daysCount > 0 ? (
                      <div className="space-y-1 text-xs text-slate-700">
                        <p>متوسط الإنتاج: <strong className="text-sky-800 text-sm">{tempAnalysis.coldStats.avgLayingRate}%</strong></p>
                        <p>نسبة الكسور: <strong>{tempAnalysis.coldStats.avgBrokenRate}%</strong> • النفوق: <strong>{tempAnalysis.coldStats.totalMortality}</strong></p>
                        {tempAnalysis.rateDeltaOptimalVsCold !== null && tempAnalysis.rateDeltaOptimalVsCold !== 0 && (
                          <p className={cn('font-semibold', tempAnalysis.rateDeltaOptimalVsCold > 0 ? 'text-amber-700' : 'text-emerald-700')}>
                            {tempAnalysis.rateDeltaOptimalVsCold > 0
                              ? `أقل من المثالي بـ ${tempAnalysis.rateDeltaOptimalVsCold}%`
                              : `أعلى من المثالي بـ ${Math.abs(tempAnalysis.rateDeltaOptimalVsCold)}%`}
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">لا توجد أيام باردة مسجلة</p>
                    )}
                  </div>

                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-bold text-emerald-800">{tempAnalysis.optimalStats.label}</span>
                      <Badge color="green">{tempAnalysis.optimalStats.daysCount} يوم</Badge>
                    </div>
                    {tempAnalysis.optimalStats.daysCount > 0 ? (
                      <div className="space-y-1 text-xs text-slate-700">
                        <p>متوسط الإنتاج: <strong className="text-emerald-800 text-sm">{tempAnalysis.optimalStats.avgLayingRate}%</strong></p>
                        <p>نسبة الكسور: <strong>{tempAnalysis.optimalStats.avgBrokenRate}%</strong> • النفوق: <strong>{tempAnalysis.optimalStats.totalMortality}</strong></p>
                        {tempAnalysis.optimalStats.avgTemp !== null && (
                          <p className="text-emerald-700 font-medium">متوسط الحرارة: {tempAnalysis.optimalStats.avgTemp}°C</p>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">لا توجد أيام مثالية مسجلة</p>
                    )}
                  </div>

                  <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3.5">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-bold text-rose-800">{tempAnalysis.hotStats.label}</span>
                      <Badge color="red">{tempAnalysis.hotStats.daysCount} يوم</Badge>
                    </div>
                    {tempAnalysis.hotStats.daysCount > 0 ? (
                      <div className="space-y-1 text-xs text-slate-700">
                        <p>متوسط الإنتاج: <strong className="text-rose-800 text-sm">{tempAnalysis.hotStats.avgLayingRate}%</strong></p>
                        <p>نسبة الكسور: <strong>{tempAnalysis.hotStats.avgBrokenRate}%</strong> • النفوق: <strong>{tempAnalysis.hotStats.totalMortality}</strong></p>
                        {tempAnalysis.rateDeltaOptimalVsHot !== null && tempAnalysis.rateDeltaOptimalVsHot !== 0 && (
                          <p className={cn('font-semibold', tempAnalysis.rateDeltaOptimalVsHot > 0 ? 'text-rose-700' : 'text-emerald-700')}>
                            {tempAnalysis.rateDeltaOptimalVsHot > 0
                              ? `أقل من المثالي بـ ${tempAnalysis.rateDeltaOptimalVsHot}%`
                              : `أعلى من المثالي بـ ${Math.abs(tempAnalysis.rateDeltaOptimalVsHot)}%`}
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">لا توجد أيام إجهاد حراري مسجلة</p>
                    )}
                  </div>
                </div>

                {(tempAnalysis.lowestMinRecord || tempAnalysis.highestMaxRecord) && (
                  <div className="flex flex-wrap gap-3 text-xs text-slate-600 mb-4">
                    {tempAnalysis.lowestMinRecord && (
                      <span className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200">
                        ❄️ أبرد يوم: <strong className="text-sky-700">{tempAnalysis.lowestMinRecord.temp}°C</strong> ({formatDate(tempAnalysis.lowestMinRecord.date)}) — إنتاج <strong>{tempAnalysis.lowestMinRecord.productionRate}%</strong>
                      </span>
                    )}
                    {tempAnalysis.highestMaxRecord && (
                      <span className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200">
                        ☀️ أحر يوم: <strong className="text-rose-700">{tempAnalysis.highestMaxRecord.temp}°C</strong> ({formatDate(tempAnalysis.highestMaxRecord.date)}) — إنتاج <strong>{tempAnalysis.highestMaxRecord.productionRate}%</strong>
                      </span>
                    )}
                  </div>
                )}

                {tempAnalysis.chartPoints.length > 0 && (
                  <div style={{ width: '100%', height: 270 }} className="flex items-center justify-center pt-1">
                    {mounted ? (
                      <ResponsiveContainer>
                        <LineChart data={tempAnalysis.chartPoints}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="shortDate" tick={{ fontSize: 11 }} />
                          <YAxis
                            yAxisId="rate"
                            orientation="right"
                            domain={[0, 100]}
                            tick={{ fontSize: 11 }}
                            unit="%"
                          />
                          <YAxis
                            yAxisId="temp"
                            orientation="left"
                            tick={{ fontSize: 11 }}
                            unit="°"
                          />
                          <Tooltip content={<TempChartTooltip />} />
                          <Legend />
                          <ReferenceLine
                            yAxisId="temp"
                            y={OPTIMAL_TEMP_MAX_C}
                            stroke="#fb7185"
                            strokeDasharray="4 4"
                          />
                          <ReferenceLine
                            yAxisId="temp"
                            y={OPTIMAL_TEMP_MIN_C}
                            stroke="#38bdf8"
                            strokeDasharray="4 4"
                          />
                          <Line
                            yAxisId="rate"
                            type="monotone"
                            dataKey="productionRate"
                            name="نسبة الإنتاج (%)"
                            stroke="#2563eb"
                            strokeWidth={2.5}
                            dot={{ r: 3 }}
                          />
                          <Line
                            yAxisId="temp"
                            type="monotone"
                            dataKey="maxTemp"
                            name="الحرارة القصوى (°C)"
                            stroke="#ef4444"
                            strokeWidth={2}
                            connectNulls
                            dot={{ r: 2.5 }}
                          />
                          <Line
                            yAxisId="temp"
                            type="monotone"
                            dataKey="minTemp"
                            name="الحرارة الدنيا (°C)"
                            stroke="#0ea5e9"
                            strokeWidth={2}
                            connectNulls
                            dot={{ r: 2.5 }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    ) : (
                      <span className="text-xs text-slate-400">جاري تحميل الرسم البياني للحرارة والإنتاج...</span>
                    )}
                  </div>
                )}
              </>
            )}
          </Card>

          {/* Filter */}
          <div className="mb-4">
            <select value={prodMonth} onChange={e => setProdMonth(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg text-sm">
              <option value="">كل الأشهر</option>
              {prodMonths.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>

          {/* Production Table with Edit and Delete */}
          <Card className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>الدجاج</th>
                  <th>النفوق</th>
                  <th>البيض</th>
                  <th>مكسور</th>
                  <th>فقاسة</th>
                  <th>استهلاك</th>
                  <th>للبيع</th>
                  <th>حالة البيع</th>
                  <th>الحرارة (°C)</th>
                  <th>النسبة</th>
                  <th className="text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {filteredProds.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="text-center py-6 text-slate-400">لا توجد سجلات إنتاج مسجلة</td>
                  </tr>
                ) : (
                  filteredProds.map(p => {
                    const saleAlloc = prodSaleStatuses.get(p);
                    const tempBand = classifyTemperatureBand(p.minTemp, p.maxTemp);
                    const hasMin = typeof p.minTemp === 'number' && Number.isFinite(p.minTemp);
                    const hasMax = typeof p.maxTemp === 'number' && Number.isFinite(p.maxTemp);
                    return (
                      <tr key={p.id} className={p.incubatorEggs > 0 ? 'bg-purple-50/50' : undefined}>
                        <td className="font-medium">{formatDate(p.date)}</td>
                        <td>{p.activeHenCount}</td>
                        <td className={p.dailyMortality > 0 ? 'text-red-600 font-bold' : ''}>{p.dailyMortality}</td>
                        <td className="font-bold">{p.totalEggsCollected}</td>
                        <td>{p.brokenEggs}</td>
                        <td>
                          {p.incubatorEggs > 0 ? (
                            <div className="flex flex-col items-start gap-0.5">
                              <Badge color="purple">🐣 تفقيس ({p.incubatorEggs})</Badge>
                              {p.notes && p.notes.includes('تفقيس') && (
                                <span className="text-[10px] text-purple-700 font-medium leading-tight">
                                  {p.notes
                                    .split('|')
                                    .filter((seg) => seg.includes('تفقيس'))
                                    .join(' • ')}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">0</span>
                          )}
                        </td>
                        <td>{p.personalUse}</td>
                        <td className="font-bold text-emerald-600">{p.netSaleableEggs}</td>
                        <td>
                          {p.incubatorEggs > 0 && (!saleAlloc || saleAlloc.totalSaleable <= 0) ? (
                            <Badge color="purple">مُحوّل للتفقيس بالكامل</Badge>
                          ) : !saleAlloc || saleAlloc.totalSaleable <= 0 ? (
                            <span className="text-xs text-slate-400">—</span>
                          ) : saleAlloc.status === 'sold' ? (
                            <div className="flex flex-col items-start gap-0.5">
                              <Badge color="green">تم البيع</Badge>
                              <span className="text-[11px] text-emerald-700 font-medium">
                                بيع {saleAlloc.soldCount} من {saleAlloc.totalSaleable}
                              </span>
                            </div>
                          ) : saleAlloc.status === 'partial' ? (
                            <div className="flex flex-col items-start gap-0.5">
                              <Badge color="amber">تم البيع بشكل جزئي</Badge>
                              <span className="text-[11px] text-amber-700 font-bold">
                                بيع {saleAlloc.soldCount} • متبقي {saleAlloc.remainingCount}
                              </span>
                            </div>
                          ) : (
                            <div className="flex flex-col items-start gap-0.5">
                              <Badge color="slate">غير مباع</Badge>
                              <span className="text-[11px] text-slate-500 font-medium">
                                متوفر {saleAlloc.remainingCount}
                              </span>
                            </div>
                          )}
                        </td>
                        <td>
                          {tempBand === null ? (
                            <span className="text-xs text-slate-400">—</span>
                          ) : (
                            <span className={cn(
                              'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold whitespace-nowrap',
                              tempBand === 'hot'
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : tempBand === 'cold'
                                  ? 'bg-sky-50 text-sky-700 border border-sky-200'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            )}>
                              {hasMin && hasMax
                                ? `${p.minTemp}° / ${p.maxTemp}°`
                                : hasMin
                                  ? `أدنى ${p.minTemp}°`
                                  : `أعلى ${p.maxTemp}°`}
                            </span>
                          )}
                        </td>
                        <td>
                          <span className={cn('font-bold', p.productionRate >= 70 ? 'text-emerald-600' : p.productionRate >= 50 ? 'text-amber-600' : 'text-red-600')}>
                            {formatPercent(p.productionRate)}
                          </span>
                        </td>
                        <td className="text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => openEditProdModal(p)}
                              title="تعديل السجل"
                              className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => setDeleteProdId(p.id!)}
                              title="حذف السجل"
                              className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </Card>

          {/* Edit Production Modal */}
          <Modal isOpen={showProdEditModal} onClose={closeEditProdModal} title="تعديل سجل الإنتاج اليومي" size="md">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">التاريخ</label>
                <input type="date" value={prodForm.date} onChange={e => setProdForm(p => ({ ...p, date: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">عدد الدجاج البياض</label>
                <input type="number" value={prodForm.activeHenCount} onChange={e => setProdForm(p => ({ ...p, activeHenCount: +e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">النفوق</label>
                <input type="number" value={prodForm.dailyMortality} onChange={e => setProdForm(p => ({ ...p, dailyMortality: +e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">إجمالي البيض</label>
                <input type="number" value={prodForm.totalEggsCollected} onChange={e => setProdForm(p => ({ ...p, totalEggsCollected: +e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">مكسور / تالف</label>
                <input type="number" value={prodForm.brokenEggs} onChange={e => setProdForm(p => ({ ...p, brokenEggs: +e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">للفقاسة</label>
                <input type="number" value={prodForm.incubatorEggs} onChange={e => setProdForm(p => ({ ...p, incubatorEggs: +e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">استهلاك شخصي</label>
                <input type="number" value={prodForm.personalUse} onChange={e => setProdForm(p => ({ ...p, personalUse: +e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-sm font-medium text-sky-700 mb-1">الحرارة الدنيا (°C)</label>
                <input
                  type="number"
                  step="0.5"
                  placeholder="اختياري"
                  value={prodForm.minTemp}
                  onChange={e => setProdForm(p => ({ ...p, minTemp: e.target.value }))}
                  className="w-full px-3 py-2 border border-sky-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-rose-700 mb-1">الحرارة القصوى (°C)</label>
                <input
                  type="number"
                  step="0.5"
                  placeholder="اختياري"
                  value={prodForm.maxTemp}
                  onChange={e => setProdForm(p => ({ ...p, maxTemp: e.target.value }))}
                  className="w-full px-3 py-2 border border-rose-200 rounded-lg"
                />
              </div>
              <div className="col-span-2 flex items-end">
                <div className="bg-blue-50 px-3 py-2 rounded-lg w-full text-center">
                  <span className="text-sm text-blue-700 font-bold">
                    صافي للبيع: {Math.max(0, prodForm.totalEggsCollected - prodForm.brokenEggs - prodForm.incubatorEggs - prodForm.personalUse)}
                  </span>
                </div>
              </div>
            </div>
            {prodDateError && (
              <p className="mt-3 text-sm text-red-600 font-medium flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {prodDateError}
              </p>
            )}
            <div className="flex gap-3 pt-4">
              <button onClick={closeEditProdModal} className="flex-1 py-3 border border-slate-300 text-slate-700 rounded-xl font-bold hover:bg-slate-50 transition">
                إلغاء
              </button>
              <button onClick={saveProduction} className="flex-1 py-3 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 transition">
                حفظ التعديلات
              </button>
            </div>
          </Modal>

          {/* Same-Day Production Duplicate Warning Modal */}
          <Modal
            isOpen={duplicateProdConflict !== null}
            onClose={() => setDuplicateProdConflict(null)}
            title="تنبيه: يوجد سجل إنتاج لهذا التاريخ"
            size="md"
          >
            {duplicateProdConflict && (
              <div className="space-y-4">
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 text-sm text-amber-900">
                  <p className="font-bold mb-1">
                    تاريخ {duplicateProdConflict.date} مسجل مسبقاً في الجدول:
                  </p>
                  <p className="text-xs text-amber-800">
                    السجل الحالي: <strong>{duplicateProdConflict.totalEggsCollected}</strong> بيضة، النفوق:{' '}
                    <strong>{duplicateProdConflict.dailyMortality}</strong> طير
                  </p>
                  <p className="text-xs text-amber-800 mt-1">
                    الإدخال الجديد: <strong>{prodForm.totalEggsCollected}</strong> بيضة، النفوق:{' '}
                    <strong>{prodForm.dailyMortality}</strong> طير
                  </p>
                </div>
                <p className="text-sm text-slate-600">
                  لحماية بياناتك من الاستبدال عن طريق الخطأ، اختر هل تريد جمع الأرقام الجديدة مع سجل اليوم أم فتح السجل لتعديله:
                </p>
                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                  <button
                    onClick={() => setDuplicateProdConflict(null)}
                    className="sm:flex-1 py-2.5 px-3 border border-slate-300 text-slate-700 rounded-xl text-sm font-bold hover:bg-slate-50 transition"
                  >
                    إلغاء
                  </button>
                  <button
                    onClick={editDuplicateProduction}
                    className="sm:flex-1 py-2.5 px-3 border border-blue-300 bg-blue-50 text-blue-700 rounded-xl text-sm font-bold hover:bg-blue-100 transition"
                  >
                    تعديل السجل الموجود
                  </button>
                  <button
                    onClick={mergeDuplicateProduction}
                    className="sm:flex-1 py-2.5 px-3 bg-emerald-600 text-white rounded-xl text-sm font-bold hover:bg-emerald-700 transition"
                  >
                    جمع مع سجل اليوم ✓
                  </button>
                </div>
              </div>
            )}
          </Modal>

          {/* Delete Production Confirm */}
          <ConfirmDialog
            isOpen={deleteProdId !== null}
            onClose={() => setDeleteProdId(null)}
            onConfirm={confirmDeleteProd}
            title="حذف سجل الإنتاج"
            message="هل أنت متأكد من رغبتك في حذف هذا السجل اليومي؟ سيتم استرجاع أي نفوق مسجل فيه إلى القطيع وتحديث الحسابات تلقائياً."
            confirmLabel="حذف"
            confirmColor="red"
          />
        </>
      )}

      {tab === 'sales' && (
        <>
          {/* Quick Sale Buttons */}
          <div className="mb-6 flex flex-wrap gap-3">
            <button onClick={openCreateSaleModal} className="flex items-center gap-2 px-5 py-2.5 bg-emerald-600 text-white rounded-xl font-medium hover:bg-emerald-700 transition">
              <Plus className="w-5 h-5" />
              تسجيل بيع جديد
            </button>
            <button onClick={() => openQuickSell(currentEggsStock, 'partial')} className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 text-white rounded-xl font-medium hover:bg-indigo-700 transition">
              <ShoppingCart className="w-5 h-5" />
              بيع جزئي (مثلاً 20 بيضة)
            </button>
            <button onClick={() => openQuickSell(currentEggsStock, 'full')} className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700 transition">
              <PackageCheck className="w-5 h-5" />
              بيع كامل المخزون ({currentEggsStock} بيضة)
            </button>
            <button onClick={() => openBirdSaleModal('males')} className="flex items-center gap-2 px-5 py-2.5 bg-amber-600 text-white rounded-xl font-medium hover:bg-amber-700 transition">
              <ShoppingCart className="w-5 h-5" />
              بيع ديوك / فروج
            </button>
            <button onClick={() => openBirdSaleModal('chicks')} className="flex items-center gap-2 px-5 py-2.5 bg-orange-500 text-white rounded-xl font-medium hover:bg-orange-600 transition">
              <ShoppingCart className="w-5 h-5" />
              بيع كتاكيت
            </button>
          </div>

          {/* Sales Summary */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            {Object.entries(SALE_TYPE_LABELS).map(([key, label]) => {
              const typeTotal = sales.filter(s => s.type === key).reduce((sum, s) => sum + s.total, 0);
              if (typeTotal === 0) return null;
              return (
                <Card key={key} className="p-4 text-center">
                  <p className="text-xs text-slate-500">{label}</p>
                  <p className="text-lg font-bold text-emerald-600">{formatCurrency(typeTotal, sym)}</p>
                </Card>
              );
            })}
          </div>

          {/* Filters */}
          <div className="flex flex-wrap gap-3 mb-4">
            <select value={salesTypeFilter} onChange={e => setSalesTypeFilter(e.target.value as SaleType | 'all')} className="px-3 py-2 border border-slate-300 rounded-lg text-sm">
              <option value="all">كل الأنواع</option>
              {Object.entries(SALE_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select value={salesPaymentFilter} onChange={e => setSalesPaymentFilter(e.target.value as PaymentStatus | 'all')} className="px-3 py-2 border border-slate-300 rounded-lg text-sm">
              <option value="all">كل حالات الدفع</option>
              <option value="paid">خالص</option>
              <option value="partial">مدفوع جزئياً</option>
              <option value="unpaid">كريدي (غير مدفوع)</option>
            </select>
            <select value={salesMonth} onChange={e => setSalesMonth(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg text-sm">
              <option value="">كل الأشهر</option>
              {saleMonths.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
            <div className="bg-emerald-50 px-4 py-2 rounded-lg text-sm font-bold text-emerald-700">
              إجمالي: {formatCurrency(totalSalesRevenue, sym)}
            </div>
          </div>

          {/* Sales Table with Edit and Delete */}
          <Card className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>النوع</th>
                  <th>الكمية</th>
                  <th>الوحدة</th>
                  <th>السعر</th>
                  <th>المجموع</th>
                  <th>الدفع</th>
                  <th>المشتري</th>
                  <th className="text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {filteredSales.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="text-center py-6 text-slate-400">لا توجد عمليات بيع مسجلة</td>
                  </tr>
                ) : (
                  filteredSales.map(s => {
                    const remaining = getSaleRemainingDebt(s);
                    const status: PaymentStatus = s.paymentStatus || (remaining > 0 ? 'partial' : 'paid');
                    return (
                      <tr key={s.id}>
                        <td className="font-medium">{formatDate(s.date)}</td>
                        <td><Badge color="blue">{SALE_TYPE_LABELS[s.type]}</Badge></td>
                        <td>{s.quantity}</td>
                        <td>{s.unitType === 'tray' ? 'صينية (30)' : s.type === 'eggs' ? 'بيضة' : 'وحدة'}</td>
                        <td>{formatCurrency(s.unitPrice, sym)}</td>
                        <td className="font-bold text-emerald-600">{formatCurrency(s.total, sym)}</td>
                        <td>
                          <div className="flex flex-col gap-0.5">
                            <Badge color={status === 'paid' ? 'green' : status === 'partial' ? 'amber' : 'red'}>
                              {PAYMENT_STATUS_LABELS[status]}
                            </Badge>
                            {remaining > 0 && (
                              <span className="text-[11px] font-bold text-red-600">
                                باقي: {formatCurrency(remaining, sym)}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="text-slate-500">
                          <div>{s.buyerName || '—'}</div>
                          {s.notes && (
                            <div className="text-[11px] text-slate-400 mt-0.5 max-w-[260px] truncate" title={s.notes}>
                              {s.notes}
                            </div>
                          )}
                        </td>
                        <td className="text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            {remaining > 0 && (
                              <button
                                onClick={() =>
                                  openPayDebtModal({
                                    customerId: s.customerId,
                                    customerName: s.buyerName || 'زبون غير محدد',
                                    saleId: s.id,
                                    remainingDebt: remaining,
                                  })
                                }
                                title="تسديد الدين"
                                className="px-2 py-1 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition"
                              >
                                تسديد
                              </button>
                            )}
                            <button
                              onClick={() => openEditSaleModal(s)}
                              title="تعديل عملية البيع"
                              className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => setDeleteSaleId(s.id!)}
                              title="حذف عملية البيع"
                              className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </Card>

          {/* Sale Form Modal (Create / Edit) */}
          <Modal isOpen={showSaleForm} onClose={() => setShowSaleForm(false)} title={editingSaleId ? "تعديل عملية البيع" : "تسجيل بيع جديد"} size="md">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">التاريخ</label>
                <input type="date" value={saleForm.date} onChange={e => setSaleForm(p => ({ ...p, date: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">النوع</label>
                <select value={saleForm.type} onChange={e => {
                  const type = e.target.value as SaleType;
                  if (isBirdSaleType(type)) {
                    const defaultGroup = pickPreferredBirdGroup(type);
                    const price = getDefaultPriceForType(type, 'unit');
                    setSaleForm(p => ({
                      ...p,
                      type,
                      unitType: 'unit',
                      unitPrice: price,
                      flockGroupId: defaultGroup?.id ?? '',
                      birdAge: defaultGroup ? formatDefaultBirdAge(defaultGroup) : '',
                      paidAmount: p.paymentStatus === 'paid' ? p.quantity * price : p.paidAmount,
                    }));
                  } else {
                    const nextUnitType: 'unit' | 'tray' = type === 'eggs' ? saleForm.unitType : 'unit';
                    const price = getDefaultPriceForType(type, nextUnitType);
                    setSaleForm(p => ({
                      ...p,
                      type,
                      unitType: nextUnitType,
                      unitPrice: price,
                      flockGroupId: '',
                      birdAge: '',
                      paidAmount: p.paymentStatus === 'paid' ? p.quantity * price : p.paidAmount,
                    }));
                  }
                }} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                  {Object.entries(SALE_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              {isNewBirdSale && isBirdSaleType(saleForm.type) && (
                <div className="col-span-2 bg-amber-50/80 border border-amber-200 rounded-xl p-3 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-amber-800">
                      ربط تلقائي بالقطيع (سيتم خصم العدد وتحديث حركة القطيع والتربية تلقائياً)
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        القطيع الذي تم البيع منه *
                      </label>
                      <select
                        value={saleForm.flockGroupId}
                        onChange={e => {
                          const gid = e.target.value;
                          const grp = flockGroups.find(g => g.id === Number(gid));
                          setSaleForm(p => ({
                            ...p,
                            flockGroupId: gid,
                            birdAge: grp ? formatDefaultBirdAge(grp) : '',
                          }));
                        }}
                        className="w-full px-3 py-2 border border-amber-300 bg-white rounded-lg text-sm"
                      >
                        <option value="">-- اختر القطيع --</option>
                        {matchingBirdGroups.map(g => (
                          <option key={g.id} value={g.id}>
                            {g.name} — متاح: {getAvailableCountForGroup(g, saleForm.type as BirdSaleType)} {getBirdUnitLabel(saleForm.type as BirdSaleType)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        عمر الطيور / الكتاكيت
                      </label>
                      <input
                        type="text"
                        value={saleForm.birdAge}
                        onChange={e => setSaleForm(p => ({ ...p, birdAge: e.target.value }))}
                        placeholder="مثال: 17 يوم (2 أسبوع) أو 24 أسبوع"
                        className="w-full px-3 py-2 border border-amber-300 bg-white rounded-lg text-sm"
                      />
                    </div>
                  </div>
                  {matchingBirdGroups.length === 0 ? (
                    <p className="text-xs font-bold text-red-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      لا يوجد حالياً أي قطيع يحتوي على {getBirdUnitLabel(saleForm.type)} متاح للبيع.
                    </p>
                  ) : selectedBirdGroup ? (
                    saleForm.quantity > availableInSelectedGroup ? (
                      <p className="text-xs font-bold text-red-600 flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5" />
                        العدد المطلوب ({saleForm.quantity}) يتجاوز المتاح في «{selectedBirdGroup.name}» ({availableInSelectedGroup}).
                      </p>
                    ) : (
                      <p className="text-xs font-semibold text-emerald-700">
                        المتاح حالياً: {availableInSelectedGroup} • سيتبقى بالقطيع بعد البيع: {Math.max(0, availableInSelectedGroup - (Number(saleForm.quantity) || 0))} {getBirdUnitLabel(saleForm.type)}
                      </p>
                    )
                  ) : (
                    <p className="text-xs font-medium text-amber-700">
                      يرجى اختيار القطيع لتحديد المتاح وخصم العدد تلقائياً.
                    </p>
                  )}
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">الكمية</label>
                <input
                  type="number"
                  min="1"
                  max={isNewBirdSale && selectedBirdGroup ? availableInSelectedGroup : undefined}
                  step="1"
                  value={saleForm.quantity}
                  onChange={e => setSaleForm(p => ({ ...p, quantity: +e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">الوحدة</label>
                {isBirdSaleType(saleForm.type) ? (
                  <div className="w-full px-3 py-2 border border-slate-200 bg-slate-50 rounded-lg text-sm text-slate-600">
                    رأس / طائر ({getBirdUnitLabel(saleForm.type)})
                  </div>
                ) : (
                  <select value={saleForm.unitType} onChange={e => {
                    const ut = e.target.value as 'unit' | 'tray';
                    const price = ut === 'tray' ? (settings?.sellingPrices.tray || 45) : (settings?.sellingPrices.egg || 1.5);
                    setSaleForm(p => ({ ...p, unitType: ut, unitPrice: saleForm.type === 'eggs' ? price : p.unitPrice }));
                  }} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                    <option value="unit">وحدة (بيضة)</option>
                    <option value="tray">صينية (30 بيضة)</option>
                  </select>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">سعر الوحدة ({sym})</label>
                <input type="number" step="0.1" value={saleForm.unitPrice} onChange={e => setSaleForm(p => ({ ...p, unitPrice: +e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">اختر زبوناً مسجلاً</label>
                <select
                  value={saleForm.customerId}
                  onChange={e => {
                    const cid = e.target.value;
                    const c = customers.find(x => x.id === Number(cid));
                    setSaleForm(p => ({ ...p, customerId: cid, buyerName: c ? c.name : p.buyerName }));
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                >
                  <option value="">-- زبون جديد / غير مسجل --</option>
                  {customers.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              {!saleForm.customerId && (
                <div className="col-span-2">
                  <label className="block text-sm font-medium text-slate-700 mb-1">اسم المشتري</label>
                  <input type="text" value={saleForm.buyerName} onChange={e => setSaleForm(p => ({ ...p, buyerName: e.target.value }))} placeholder="اكتب اسم المشتري..." className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">حالة الدفع</label>
                <select
                  value={saleForm.paymentStatus}
                  onChange={e => {
                    const st = e.target.value as PaymentStatus;
                    const tot = saleForm.quantity * saleForm.unitPrice;
                    setSaleForm(p => ({
                      ...p,
                      paymentStatus: st,
                      paidAmount: st === 'paid' ? tot : st === 'unpaid' ? 0 : p.paidAmount,
                    }));
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                >
                  <option value="paid">خالص (مدفوع بالكامل)</option>
                  <option value="partial">مدفوع جزئياً (تسبيق)</option>
                  <option value="unpaid">كريدي (غير مدفوع)</option>
                </select>
              </div>
              {saleForm.paymentStatus === 'partial' && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">المبلغ المدفوع ({sym})</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={saleForm.paidAmount}
                    onChange={e => setSaleForm(p => ({ ...p, paidAmount: +e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              )}
              <div className="col-span-2">
                <label className="block text-sm font-medium text-slate-700 mb-1">ملاحظات إضافية</label>
                <input
                  type="text"
                  value={saleForm.notes}
                  onChange={e => setSaleForm(p => ({ ...p, notes: e.target.value }))}
                  placeholder="اختياري..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="col-span-2 bg-emerald-50 rounded-lg p-3 text-center">
                <span className="text-lg font-bold text-emerald-700">المجموع: {formatCurrency(saleForm.quantity * saleForm.unitPrice, sym)}</span>
                {saleForm.paymentStatus !== 'paid' && (
                  <p className="text-xs font-bold text-red-600 mt-1">
                    الدين المسجل (المتبقي): {formatCurrency(
                      Math.max(0, saleForm.quantity * saleForm.unitPrice - (saleForm.paymentStatus === 'unpaid' ? 0 : saleForm.paidAmount)),
                      sym
                    )}
                  </p>
                )}
              </div>
            </div>
            <div className="flex gap-3 pt-4">
              <button onClick={() => setShowSaleForm(false)} className="flex-1 py-3 border border-slate-300 text-slate-700 rounded-xl font-bold hover:bg-slate-50 transition">
                إلغاء
              </button>
              <button
                onClick={saveSale}
                disabled={busy || birdSaleInvalid}
                className="flex-1 py-3 bg-emerald-600 text-white rounded-xl font-bold hover:bg-emerald-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {editingSaleId ? 'حفظ التعديلات' : 'حفظ البيع'}
              </button>
            </div>
          </Modal>

          {/* Delete Sale Confirm */}
          <ConfirmDialog
            isOpen={deleteSaleId !== null}
            onClose={() => setDeleteSaleId(null)}
            onConfirm={confirmDeleteSale}
            title="حذف عملية البيع"
            message="هل أنت متأكد من رغبتك في حذف عملية البيع هذه؟ سيتم تعديل إجمالي المداخيل."
            confirmLabel="حذف"
            confirmColor="red"
          />
        </>
      )}

      {tab === 'debts' && (
        <>
          {/* Debts KPI Summary */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <Card className="p-4 bg-gradient-to-br from-red-50 to-white border-red-200">
              <p className="text-xs font-bold text-red-700 mb-1">إجمالي الديون المستحقة (الكريدي)</p>
              <p className="text-2xl font-black text-red-900">{formatCurrency(totalOutstandingDebt, sym)}</p>
            </Card>
            <Card className="p-4 bg-gradient-to-br from-amber-50 to-white border-amber-200">
              <p className="text-xs font-bold text-amber-700 mb-1">عدد الزبائن المدينين</p>
              <p className="text-2xl font-black text-amber-900">{debtorsCount} <span className="text-sm font-normal text-slate-500">زبون</span></p>
            </Card>
            <Card className="p-4 bg-gradient-to-br from-emerald-50 to-white border-emerald-200">
              <p className="text-xs font-bold text-emerald-700 mb-1">إجمالي الديون المحصلة</p>
              <p className="text-2xl font-black text-emerald-900">{formatCurrency(totalDebtPaymentsCollected, sym)}</p>
            </Card>
            <Card className="p-4 bg-gradient-to-br from-blue-50 to-white border-blue-200">
              <p className="text-xs font-bold text-blue-700 mb-1">الزبائن المسجلون</p>
              <p className="text-2xl font-black text-blue-900">{customers.length} <span className="text-sm font-normal text-slate-500">زبون</span></p>
            </Card>
          </div>

          {/* Actions Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
              <Users className="w-5 h-5 text-blue-600" />
              دفتر الزبائن والديون
            </h3>
            <button
              onClick={openCreateCustomerModal}
              className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-bold hover:bg-blue-700 transition shadow-sm"
            >
              <Plus className="w-4 h-4" />
              إضافة زبون جديد
            </button>
          </div>

          {/* Customers & Debts Table */}
          <Card className="overflow-x-auto mb-8">
            <table className="data-table">
              <thead>
                <tr>
                  <th>الزبون</th>
                  <th>الهاتف / العنوان</th>
                  <th>عدد المشتريات</th>
                  <th>إجمالي المشتريات</th>
                  <th>المدفوع</th>
                  <th>الدين المتبقي</th>
                  <th className="text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {customerLedger.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-8 text-slate-400">
                      لا يوجد زبائن أو ديون مسجلة بعد. أضف زبوناً أو سجّل عملية بيع آجلة (كريدي).
                    </td>
                  </tr>
                ) : (
                  customerLedger.map(row => (
                    <tr key={row.key}>
                      <td>
                        <div className="font-bold text-slate-800">{row.name}</div>
                        {!row.isRegistered && (
                          <span className="text-[11px] text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded">من سجل المبيعات</span>
                        )}
                      </td>
                      <td className="text-xs text-slate-500">
                        {row.phone && <div className="flex items-center gap-1"><Phone className="w-3 h-3" /> {row.phone}</div>}
                        {row.address && <div className="flex items-center gap-1 mt-0.5"><MapPin className="w-3 h-3" /> {row.address}</div>}
                        {!row.phone && !row.address && '—'}
                      </td>
                      <td>{row.salesCount}</td>
                      <td className="font-medium text-slate-700">{formatCurrency(row.totalPurchases, sym)}</td>
                      <td className="font-medium text-emerald-600">{formatCurrency(row.totalPaid, sym)}</td>
                      <td>
                        {row.remainingDebt > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-red-100 text-red-700">
                            <AlertCircle className="w-3.5 h-3.5" />
                            {formatCurrency(row.remainingDebt, sym)}
                          </span>
                        ) : (
                          <Badge color="green">خالص ✓</Badge>
                        )}
                      </td>
                      <td className="text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {row.remainingDebt > 0 && (
                            <button
                              onClick={() =>
                                openPayDebtModal({
                                  customerId: row.customerId,
                                  customerName: row.name,
                                  remainingDebt: row.remainingDebt,
                                })
                              }
                              className="flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition"
                            >
                              <HandCoins className="w-3.5 h-3.5" />
                              تسديد
                            </button>
                          )}
                          {row.isRegistered && row.customerId && (
                            <>
                              <button
                                onClick={() => {
                                  const cust = customers.find(c => c.id === row.customerId);
                                  if (cust) openEditCustomerModal(cust);
                                }}
                                title="تعديل الزبون"
                                className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => setDeleteCustomerId(row.customerId!)}
                                title="حذف الزبون"
                                className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Card>

          {/* Debt Payments History */}
          <h3 className="text-lg font-bold text-slate-800 mb-3 flex items-center gap-2">
            <HandCoins className="w-5 h-5 text-emerald-600" />
            سجل تسديدات الديون
          </h3>
          <Card className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>الزبون</th>
                  <th>المبلغ المسدد</th>
                  <th>طريقة الدفع</th>
                  <th>ملاحظات</th>
                  <th className="text-center">حذف</th>
                </tr>
              </thead>
              <tbody>
                {debtPayments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-6 text-slate-400">لا توجد تسديدات مسجلة بعد</td>
                  </tr>
                ) : (
                  debtPayments.map(p => (
                    <tr key={p.id}>
                      <td className="font-medium">{formatDate(p.date)}</td>
                      <td className="font-bold text-slate-800">{p.customerName}</td>
                      <td className="font-bold text-emerald-600">{formatCurrency(p.amount, sym)}</td>
                      <td><Badge color="blue">{COOP_PAYMENT_LABELS[p.paymentMethod] || p.paymentMethod}</Badge></td>
                      <td className="text-slate-500 text-xs">{p.notes || '—'}</td>
                      <td className="text-center">
                        <button
                          onClick={() => setDeletePaymentId(p.id!)}
                          title="حذف السجل"
                          className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Card>
        </>
      )}

      {/* 🚀 Modal البيع السريع والبيع الجزئي 🚀 */}
      <Modal isOpen={showQuickSellModal} onClose={() => setShowQuickSellModal(false)} title="تسجيل عملية البيع (كامل أو جزئي)" size="md">
        {(() => {
          const { eggsToDeduct, remainingStock, exceedsStock } = previewEggSaleDeduction(
            currentEggsStock,
            quickSellQuantity,
            quickSellUnitType
          );
          const canConfirm = quickSellQuantity > 0 && (!exceedsStock || quickSellAllowOversell);
          return (
            <div className="space-y-4">
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3.5 flex items-center justify-between">
                <div>
                  <p className="text-xs text-blue-700 font-medium">البيض المتوفر حالياً بالمزرعة</p>
                  <p className="text-xl font-bold text-blue-950">{currentEggsStock} بيضة</p>
                </div>
                <div className="text-left text-xs text-blue-700">
                  <p>سعر البيضة: {formatCurrency(unitEggPrice, sym)}</p>
                  <p>سعر الصينية: {formatCurrency(trayEggPrice, sym)}</p>
                </div>
              </div>

              {/* أزرار التبديل السريع بين البيع الجزئي والبيع بالصينية */}
              <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setQuickSellUnitType('unit');
                    setQuickSellUnitPrice(unitEggPrice);
                    setQuickSellQuantity(currentEggsStock >= 20 ? 20 : Math.max(1, currentEggsStock));
                  }}
                  className={cn(
                    'py-2 px-3 rounded-lg text-xs font-bold transition',
                    quickSellUnitType === 'unit'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-800'
                  )}
                >
                  بيع جزئي (عدد بيض محدد)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickSellUnitType('tray');
                    setQuickSellUnitPrice(trayEggPrice);
                    setQuickSellQuantity(Math.max(1, Math.floor(currentEggsStock / 30) || 1));
                  }}
                  className={cn(
                    'py-2 px-3 rounded-lg text-xs font-bold transition',
                    quickSellUnitType === 'tray'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-800'
                  )}
                >
                  بالصينية (30 بيضة)
                </button>
              </div>

              {/* اختصارات سريعة للكمية عند البيع بالبيضة */}
              {quickSellUnitType === 'unit' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-slate-500 font-medium ml-1">كمية سريعة:</span>
                  {[5, 10, 15, 20, 30].map(presetQty => (
                    <button
                      key={presetQty}
                      type="button"
                      onClick={() => setQuickSellQuantity(presetQty)}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-xs font-bold border transition',
                        quickSellQuantity === presetQty
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-blue-50'
                      )}
                    >
                      {presetQty} بيضة
                    </button>
                  ))}
                  {currentEggsStock > 0 && (
                    <button
                      type="button"
                      onClick={() => setQuickSellQuantity(currentEggsStock)}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-xs font-bold border transition',
                        quickSellQuantity === currentEggsStock
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                      )}
                    >
                      الكل ({currentEggsStock})
                    </button>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    الكمية المباعة ({quickSellUnitType === 'tray' ? 'صواني' : 'بيضات'})
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={quickSellQuantity}
                    onChange={e => setQuickSellQuantity(+e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">تاريخ البيع</label>
                  <input
                    type="date"
                    value={quickSellDate}
                    onChange={e => setQuickSellDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    سعر البيع للـ {quickSellUnitType === 'tray' ? 'صينية' : 'بيضة'} ({sym})
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={quickSellUnitPrice}
                    onChange={e => setQuickSellUnitPrice(+e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">اختر الزبون</label>
                  <select
                    value={quickSellCustomerId}
                    onChange={e => {
                      const cid = e.target.value;
                      setQuickSellCustomerId(cid);
                      const c = customers.find(x => x.id === Number(cid));
                      if (c) setQuickSellBuyer(c.name);
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  >
                    <option value="">-- بيع مباشر / زبون جديد --</option>
                    {customers.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                {!quickSellCustomerId && (
                  <div className="col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1">اسم المشتري / الزبون</label>
                    <input
                      type="text"
                      placeholder="اختياري (سوق، بقالة، شخص...)"
                      value={quickSellBuyer}
                      onChange={e => setQuickSellBuyer(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">حالة الدفع</label>
                  <select
                    value={quickSellPaymentStatus}
                    onChange={e => {
                      const st = e.target.value as PaymentStatus;
                      setQuickSellPaymentStatus(st);
                      if (st === 'paid') setQuickSellPaidAmount(quickSellQuantity * quickSellUnitPrice);
                      else if (st === 'unpaid') setQuickSellPaidAmount(0);
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  >
                    <option value="paid">خالص (نقداً)</option>
                    <option value="partial">تسبيق (دفع جزئي)</option>
                    <option value="unpaid">كريدي (غير مدفوع)</option>
                  </select>
                </div>
                {quickSellPaymentStatus === 'partial' && (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">المبلغ المدفوع ({sym})</label>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      value={quickSellPaidAmount}
                      onChange={e => setQuickSellPaidAmount(+e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                  </div>
                )}
              </div>

              {exceedsStock && (
                <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 text-xs text-amber-900 space-y-2">
                  <p className="font-bold flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                    الكمية المطلوبة ({eggsToDeduct} بيضة) أكبر من المخزون المتوفر ({currentEggsStock} بيضة).
                  </p>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={quickSellAllowOversell}
                      onChange={e => setQuickSellAllowOversell(e.target.checked)}
                      className="rounded border-amber-400 text-amber-600"
                    />
                    <span>تأكيد البيع رغم تجاوز المخزون المسجل حالياً</span>
                  </label>
                </div>
              )}

              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-center space-y-2">
                <div>
                  <p className="text-xs text-emerald-700 font-medium mb-0.5">إجمالي المبلغ المحصل من البيع</p>
                  <p className="text-2xl font-black text-emerald-800">{formatCurrency(quickSellQuantity * quickSellUnitPrice, sym)}</p>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-emerald-200/80 text-xs">
                  <div>
                    <p className="text-slate-500">المتوفر</p>
                    <p className="font-bold text-slate-800">{currentEggsStock} بيضة</p>
                  </div>
                  <div>
                    <p className="text-red-600">يتم خصمه</p>
                    <p className="font-bold text-red-700">- {eggsToDeduct} بيضة</p>
                  </div>
                  <div>
                    <p className="text-blue-700">المتبقي</p>
                    <p className="font-bold text-blue-900">{remainingStock} بيضة</p>
                  </div>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => setShowQuickSellModal(false)}
                  className="flex-1 py-3 border border-slate-300 text-slate-700 rounded-xl font-bold hover:bg-slate-50 transition"
                >
                  إلغاء
                </button>
                <button
                  disabled={!canConfirm}
                  onClick={executeQuickSell}
                  className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-bold transition shadow-md"
                >
                  تأكيد البيع وخصم {eggsToDeduct} بيضة ✓
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* 🏷️ Modal تغيير أسعار البيع 🏷️ */}
      <Modal isOpen={showPriceModal} onClose={() => setShowPriceModal(false)} title="تعديل أسعار بيع البيض الافتراضية" size="sm">
        <div className="space-y-4">
          <p className="text-xs text-slate-500">
            تعديل الأسعار هنا سيحدث الأسعار الافتراضية للبيع في النظام وأسعار الحساب التقديري للمخزون.
          </p>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">سعر البيضة الواحدة ({sym})</label>
            <input
              type="number"
              step="0.1"
              value={editingEggPrice}
              onChange={e => setEditingEggPrice(+e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">سعر الصينية (30 بيضة) ({sym})</label>
            <input
              type="number"
              step="0.5"
              value={editingTrayPrice}
              onChange={e => setEditingTrayPrice(+e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <div className="flex gap-3 pt-2">
            <button
              onClick={() => setShowPriceModal(false)}
              className="flex-1 py-2.5 border border-slate-300 text-slate-700 rounded-xl font-bold hover:bg-slate-50 transition"
            >
              إلغاء
            </button>
            <button
              onClick={saveNewPrices}
              className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold transition shadow-sm"
            >
              حفظ الأسعار
            </button>
          </div>
        </div>
      </Modal>

      {/* Customer Add / Edit Modal */}
      <Modal isOpen={showCustomerModal} onClose={() => setShowCustomerModal(false)} title={editingCustomerId ? 'تعديل بيانات الزبون' : 'إضافة زبون جديد'} size="md">
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">اسم الزبون / المحل *</label>
            <input
              type="text"
              value={customerForm.name}
              onChange={e => setCustomerForm(p => ({ ...p, name: e.target.value }))}
              placeholder="مثال: بقالة الأندلس، السي محمد..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">رقم الهاتف</label>
              <input
                type="text"
                value={customerForm.phone}
                onChange={e => setCustomerForm(p => ({ ...p, phone: e.target.value }))}
                placeholder="06..."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">العنوان / الدوار</label>
              <input
                type="text"
                value={customerForm.address}
                onChange={e => setCustomerForm(p => ({ ...p, address: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">ملاحظات</label>
            <textarea
              value={customerForm.notes}
              onChange={e => setCustomerForm(p => ({ ...p, notes: e.target.value }))}
              rows={2}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <div className="flex gap-3 pt-2">
            <button onClick={() => setShowCustomerModal(false)} className="flex-1 py-2.5 border border-slate-300 text-slate-700 rounded-xl font-bold hover:bg-slate-50 transition">
              إلغاء
            </button>
            <button onClick={saveCustomer} className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold transition">
              {editingCustomerId ? 'حفظ التعديلات' : 'إضافة الزبون'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Pay Debt Modal */}
      <Modal isOpen={showPayDebtModal} onClose={() => setShowPayDebtModal(false)} title={`تسديد دين — ${payDebtForm.customerName}`} size="md">
        <div className="space-y-4">
          <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-center">
            <p className="text-xs text-red-700 font-medium">إجمالي الدين المستحق حالياً</p>
            <p className="text-2xl font-black text-red-800">{formatCurrency(payDebtForm.maxAmount, sym)}</p>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">تاريخ التسديد</label>
              <input
                type="date"
                value={payDebtForm.date}
                onChange={e => setPayDebtForm(p => ({ ...p, date: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">طريقة الدفع</label>
              <select
                value={payDebtForm.paymentMethod}
                onChange={e => setPayDebtForm(p => ({ ...p, paymentMethod: e.target.value as 'cash' | 'bank' | 'check' }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              >
                <option value="cash">نقداً</option>
                <option value="bank">تحويل بنكي</option>
                <option value="check">شيك</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">المبلغ المسدد ({sym})</label>
            <input
              type="number"
              min="0.5"
              step="0.5"
              max={payDebtForm.maxAmount}
              value={payDebtForm.amount}
              onChange={e => setPayDebtForm(p => ({ ...p, amount: +e.target.value }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-base font-bold text-emerald-700"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">ملاحظات</label>
            <input
              type="text"
              value={payDebtForm.notes}
              onChange={e => setPayDebtForm(p => ({ ...p, notes: e.target.value }))}
              placeholder="اختياري..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <div className="flex gap-3 pt-2">
            <button onClick={() => setShowPayDebtModal(false)} className="flex-1 py-2.5 border border-slate-300 text-slate-700 rounded-xl font-bold hover:bg-slate-50 transition">
              إلغاء
            </button>
            <button onClick={executeDebtPayment} className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold transition shadow-sm">
              تأكيد التسديد ✓
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Customer Confirm */}
      <ConfirmDialog
        isOpen={deleteCustomerId !== null}
        onClose={() => setDeleteCustomerId(null)}
        onConfirm={confirmDeleteCustomer}
        title="حذف الزبون"
        message="هل أنت متأكد من حذف هذا الزبون من الدفتر؟ ستبقى فواتير المبيعات المسجلة باسمه."
        confirmLabel="حذف"
        confirmColor="red"
      />

      {/* Delete Debt Payment Confirm */}
      <ConfirmDialog
        isOpen={deletePaymentId !== null}
        onClose={() => setDeletePaymentId(null)}
        onConfirm={confirmDeletePayment}
        title="حذف سجل التسديد"
        message="هل أنت متأكد من حذف هذا التسديد من السجل؟ سيتم إرجاع المبلغ إلى الدين المتبقي على الزبون وتحديث حالة الفاتورة."
        confirmLabel="حذف"
        confirmColor="red"
      />
      <ToastBanner toast={toast} onClose={dismissToast} />
    </AppShell>
  );
}
