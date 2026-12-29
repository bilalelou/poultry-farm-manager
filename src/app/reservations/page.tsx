'use client';

import { useState, useEffect, useMemo } from 'react';
import AppShell from '@/components/AppShell';
import { Card, Badge, Modal, LoadingSpinner, ConfirmDialog, ToastBanner } from '@/components/ui';
import { db, getSettings } from '@/lib/db';
import { useActionToast } from '@/lib/use-action-toast';
import type {
  ChickReservation,
  ChickReservationStatus,
  Customer,
  FlockGroup,
  IncubatorBatch,
  Settings,
} from '@/lib/types';
import { CHICK_RESERVATION_STATUS_LABELS } from '@/lib/types';
import {
  buildWhatsAppReservationUrl,
  computeBatchReservationCapacity,
  computeReservationSummary,
  getReservationRemainingAmount,
} from '@/lib/reservation-helpers';
import {
  addDays,
  cn,
  formatCurrency,
  formatDate,
  formatNumber,
  getDynamicAgeDays,
  getDynamicAgeWeeks,
  todayISO,
} from '@/lib/utils';
import {
  AlertCircle,
  BookmarkCheck,
  CheckCircle2,
  Edit2,
  Egg,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Trash2,
  MapPin,
} from 'lucide-react';

function getStatusBadgeColor(status: ChickReservationStatus): 'amber' | 'green' | 'blue' | 'slate' {
  if (status === 'confirmed') return 'green';
  if (status === 'delivered') return 'blue';
  if (status === 'cancelled') return 'slate';
  return 'amber';
}

function formatDefaultChickAge(group: FlockGroup): string {
  const ref = group.ageReferenceDate || group.createdAt;
  const days = getDynamicAgeDays(group.ageWeeks, ref);
  const weeks = getDynamicAgeWeeks(group.ageWeeks, ref);
  return `${days} يوم (${weeks} أسبوع)`;
}

export default function ReservationsPage() {
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [reservations, setReservations] = useState<ChickReservation[]>([]);
  const [batches, setBatches] = useState<IncubatorBatch[]>([]);
  const [flockGroups, setFlockGroups] = useState<FlockGroup[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);

  // Filters
  const [statusFilter, setStatusFilter] = useState<'all' | ChickReservationStatus>('all');
  const [batchFilter, setBatchFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [estimatedHatchPct, setEstimatedHatchPct] = useState(70);

  // Add / Edit Modal
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    date: todayISO(),
    customerId: '' as string | number,
    customerName: '',
    phone: '',
    city: '',
    incubatorBatchId: '' as string | number,
    expectedDate: '',
    quantity: 20,
    unitPrice: 9,
    depositAmount: 0,
    status: 'reserved' as ChickReservationStatus,
    notes: '',
  });

  // Deliver Modal (atomic conversion to sale)
  const [deliverTarget, setDeliverTarget] = useState<ChickReservation | null>(null);
  const [deliverForm, setDeliverForm] = useState({
    flockGroupId: '' as string | number,
    deliveryDate: todayISO(),
    birdAge: '',
    paidOnDelivery: 0,
    notes: '',
  });

  // Delete Confirm
  const [deleteId, setDeleteId] = useState<number | null>(null);

  const { toast, busy, showError, dismissToast, runAction } = useActionToast();

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      const [s, resList, incList, fgList, custList] = await Promise.all([
        getSettings(),
        db.chickReservations.toArray(),
        db.incubatorBatches.orderBy('startDate').reverse().toArray(),
        db.flockGroups.toArray(),
        db.customers.toArray(),
      ]);
      setSettings(s);
      setReservations(
        [...resList].sort((a, b) => b.date.localeCompare(a.date) || (b.id ?? 0) - (a.id ?? 0))
      );
      setBatches(incList);
      setFlockGroups(fgList);
      setCustomers(custList);
    } catch (err) {
      console.error('Error loading reservations data:', err);
    } finally {
      setLoading(false);
    }
  }

  const activeBatches = useMemo(
    () => batches.filter(b => b.id && (b.status === 'incubating' || b.status === 'hatched')),
    [batches]
  );

  const summary = useMemo(() => computeReservationSummary(reservations), [reservations]);

  const batchCapacities = useMemo(
    () =>
      activeBatches.map(b => ({
        batch: b,
        capacity: computeBatchReservationCapacity(b, reservations, estimatedHatchPct / 100),
        expectedHatchDate: addDays(b.startDate, 21),
      })),
    [activeBatches, reservations, estimatedHatchPct]
  );

  const filteredReservations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reservations.filter(r => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (batchFilter !== 'all' && String(r.incubatorBatchId ?? '') !== batchFilter) return false;
      if (q) {
        const hay = `${r.customerName} ${r.phone || ''} ${r.city || ''} ${r.batchCode || ''} ${r.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [reservations, statusFilter, batchFilter, searchQuery]);

  function openCreateModal(presetBatch?: IncubatorBatch) {
    setEditingId(null);
    const chosenBatch = presetBatch || activeBatches[0];
    const defaultPrice = settings?.sellingPrices.chick && settings.sellingPrices.chick >= 8
      ? settings.sellingPrices.chick
      : 9;
    setForm({
      date: todayISO(),
      customerId: '',
      customerName: '',
      phone: '',
      city: '',
      incubatorBatchId: chosenBatch?.id ?? '',
      expectedDate: chosenBatch ? addDays(chosenBatch.startDate, 21) : '',
      quantity: 20,
      unitPrice: defaultPrice,
      depositAmount: 0,
      status: 'reserved',
      notes: '',
    });
    setShowForm(true);
  }

  function openEditModal(r: ChickReservation) {
    setEditingId(r.id ?? null);
    setForm({
      date: r.date,
      customerId: r.customerId ?? '',
      customerName: r.customerName,
      phone: r.phone || '',
      city: r.city || '',
      incubatorBatchId: r.incubatorBatchId ?? '',
      expectedDate: r.expectedDate || '',
      quantity: r.quantity,
      unitPrice: r.unitPrice,
      depositAmount: r.depositAmount || 0,
      status: r.status,
      notes: r.notes || '',
    });
    setShowForm(true);
  }

  async function saveReservation() {
    const name = form.customerName.trim();
    const qty = Number(form.quantity);
    const price = Number(form.unitPrice);
    const deposit = Math.max(0, Number(form.depositAmount) || 0);

    if (!name) {
      showError('يرجى إدخال اسم الزبون');
      return;
    }
    if (!Number.isInteger(qty) || qty <= 0) {
      showError('يرجى إدخال عدد كتاكيت صحيح أكبر من صفر');
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      showError('يرجى إدخال سعر وحدة صالح');
      return;
    }

    const totalAmount = Math.round(qty * price * 100) / 100;
    const clampedDeposit = Math.min(totalAmount, Math.round(deposit * 100) / 100);
    const chosenBatch = form.incubatorBatchId
      ? batches.find(b => b.id === Number(form.incubatorBatchId))
      : undefined;

    let nextStatus: ChickReservationStatus = form.status;
    if (!editingId && clampedDeposit > 0 && nextStatus === 'reserved') {
      nextStatus = 'confirmed';
    }

    const payload = {
      date: form.date,
      customerName: name,
      phone: form.phone.trim() || null,
      city: form.city.trim() || null,
      customerId: form.customerId ? Number(form.customerId) : null,
      incubatorBatchId: chosenBatch?.id ?? null,
      batchCode: chosenBatch?.batchCode ?? null,
      expectedDate: form.expectedDate.trim() || null,
      quantity: qty,
      unitPrice: price,
      totalAmount,
      depositAmount: clampedDeposit,
      status: nextStatus,
      notes: form.notes.trim() || null,
    };

    const ok = await runAction(
      () =>
        editingId
          ? db.chickReservations.update(editingId, payload)
          : db.chickReservations.add(payload),
      {
        successMessage: editingId ? 'تم تحديث بيانات الحجز' : 'تم تسجيل حجز الكتاكيت بنجاح',
        errorMessage: 'تعذر حفظ الحجز',
      }
    );
    if (ok) {
      setShowForm(false);
      setEditingId(null);
      await loadData();
    }
  }

  function openDeliverModal(r: ChickReservation) {
    const chickGroups = flockGroups.filter(g => g.id && g.headCount > 0);
    const matchedGroup =
      (r.batchCode
        ? chickGroups.find(g => g.name.includes(r.batchCode!))
        : undefined) ||
      chickGroups.find(g => g.category === 'chicks') ||
      chickGroups[0];
    const remaining = getReservationRemainingAmount(r);

    setDeliverTarget(r);
    setDeliverForm({
      flockGroupId: matchedGroup?.id ?? '',
      deliveryDate: todayISO(),
      birdAge: matchedGroup ? formatDefaultChickAge(matchedGroup) : '1 يوم',
      paidOnDelivery: remaining,
      notes: '',
    });
  }

  async function confirmDeliverReservation() {
    if (!deliverTarget || !deliverTarget.id) return;
    const selectedGroup = flockGroups.find(g => g.id === Number(deliverForm.flockGroupId));
    if (!selectedGroup || !selectedGroup.id) {
      showError('يرجى اختيار القطيع الذي سيتم التسليم منه');
      return;
    }
    if (deliverTarget.quantity > selectedGroup.headCount) {
      showError(
        `العدد المحجوز (${deliverTarget.quantity}) يتجاوز الكتاكيت المتاحة في «${selectedGroup.name}» (${selectedGroup.headCount}).`
      );
      return;
    }

    const ok = await runAction(
      async () => {
        const res = await fetch('/api/transactions/deliver-reservation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reservationId: deliverTarget.id,
            flockGroupId: selectedGroup.id,
            deliveryDate: deliverForm.deliveryDate,
            birdAge: deliverForm.birdAge.trim() || undefined,
            paidOnDelivery: Math.max(0, Number(deliverForm.paidOnDelivery) || 0),
            notes: deliverForm.notes.trim() || undefined,
          }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData?.error || 'تعذر تسليم الحجز');
        }
      },
      {
        successMessage: `تم تسليم ${deliverTarget.quantity} كتكوت وتحويل الحجز إلى عملية بيع تلقائياً`,
        errorMessage: 'تعذر تسليم الحجز',
      }
    );
    if (ok) {
      setDeliverTarget(null);
      await loadData();
    }
  }

  async function confirmDeleteReservation() {
    if (!deleteId) return;
    const idToDelete = deleteId;
    const ok = await runAction(
      () => db.chickReservations.delete(idToDelete),
      { successMessage: 'تم حذف الحجز', errorMessage: 'تعذر حذف الحجز' }
    );
    if (ok) {
      setDeleteId(null);
      await loadData();
    }
  }

  if (loading) {
    return (
      <AppShell>
        <LoadingSpinner />
      </AppShell>
    );
  }

  const sym = settings?.currencySymbol || 'د.م';
  const formTotal = Math.round((Number(form.quantity) || 0) * (Number(form.unitPrice) || 0) * 100) / 100;
  const formRemaining = Math.max(0, Math.round((formTotal - (Number(form.depositAmount) || 0)) * 100) / 100);
  const deliverSelectedGroup = deliverForm.flockGroupId
    ? flockGroups.find(g => g.id === Number(deliverForm.flockGroupId))
    : undefined;
  const deliverInsufficientStock =
    Boolean(deliverTarget && deliverSelectedGroup && deliverTarget.quantity > deliverSelectedGroup.headCount);

  return (
    <AppShell>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2">
            <BookmarkCheck className="w-7 h-7 text-amber-600" />
            حجوزات الكتاكيت المسبقة
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            تتبّع طلبات الحجز المسبق، العربون المدفوع، سعة دفعات الفقاسة، والتحويل التلقائي إلى عملية بيع عند التسليم.
          </p>
        </div>
        <button
          onClick={() => openCreateModal()}
          className="flex items-center gap-2 px-5 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold shadow-sm transition"
        >
          <Plus className="w-5 h-5" />
          حجز كتاكيت جديد
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Card className="p-4 bg-gradient-to-br from-amber-50 to-white border-amber-200">
          <p className="text-xs font-medium text-amber-700">الكتاكيت المحجوزة حالياً</p>
          <p className="text-2xl font-black text-amber-900 mt-1">
            {formatNumber(summary.totalActiveChicks)} <span className="text-sm font-medium">كتكوت</span>
          </p>
          <p className="text-[11px] text-amber-700 mt-0.5">
            {summary.activeCount} حجز نشط • {summary.totalConfirmedChicks} مؤكد بعربون
          </p>
        </Card>
        <Card className="p-4 bg-gradient-to-br from-blue-50 to-white border-blue-200">
          <p className="text-xs font-medium text-blue-700">القيمة المتوقعة للحجوزات</p>
          <p className="text-2xl font-black text-blue-900 mt-1">
            {formatCurrency(summary.totalExpectedRevenue, sym)}
          </p>
          <p className="text-[11px] text-blue-700 mt-0.5">
            تم تسليم {summary.totalDeliveredChicks} كتكوت ({summary.deliveredCount} طلب)
          </p>
        </Card>
        <Card className="p-4 bg-gradient-to-br from-emerald-50 to-white border-emerald-200">
          <p className="text-xs font-medium text-emerald-700">العربون المقبوض (تسبيق)</p>
          <p className="text-2xl font-black text-emerald-900 mt-1">
            {formatCurrency(summary.totalDepositsCollected, sym)}
          </p>
          <p className="text-[11px] text-emerald-700 mt-0.5">
            ضمن الحجوزات النشطة
          </p>
        </Card>
        <Card className="p-4 bg-gradient-to-br from-purple-50 to-white border-purple-200">
          <p className="text-xs font-medium text-purple-700">المتبقي عند التسليم</p>
          <p className="text-2xl font-black text-purple-900 mt-1">
            {formatCurrency(summary.totalRemainingOnDelivery, sym)}
          </p>
          <p className="text-[11px] text-purple-700 mt-0.5">
            تُحصّل عند خروج الكتاكيت
          </p>
        </Card>
      </div>

      {/* Incubator Batch Capacity */}
      {batchCapacities.length > 0 && (
        <Card className="p-5 mb-6 border-slate-200 bg-gradient-to-br from-slate-50/70 to-white">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Egg className="w-5 h-5 text-blue-600" />
              <h2 className="font-bold text-slate-800">طاقة الحجز المتاحة لدفعات الفقاسة</h2>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
              <span>تقدير نسبة الفقس:</span>
              <input
                type="number"
                min={30}
                max={100}
                step={5}
                value={estimatedHatchPct}
                onChange={e => setEstimatedHatchPct(Math.max(30, Math.min(100, Number(e.target.value) || 70)))}
                className="w-16 px-2 py-1 border border-slate-300 rounded-md text-center font-bold bg-white"
              />
              <span>%</span>
            </label>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {batchCapacities.map(({ batch, capacity, expectedHatchDate }) => (
              <div
                key={batch.id}
                className={cn(
                  'p-4 rounded-xl border bg-white space-y-2.5',
                  capacity.isOverbooked ? 'border-red-300 bg-red-50/40' : 'border-slate-200'
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-black text-slate-900">{batch.batchCode}</span>
                      <Badge color={batch.status === 'hatched' ? 'green' : 'blue'}>
                        {batch.status === 'hatched' ? 'فقست' : 'قيد التفقيس'}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {batch.eggCount} بيضة • الفقس المتوقع: <strong>{formatDate(expectedHatchDate)}</strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCreateModal(batch)}
                    className="px-3 py-1.5 text-xs font-bold bg-amber-100 text-amber-800 hover:bg-amber-200 rounded-lg transition shrink-0"
                  >
                    + حجز من الدفعة
                  </button>
                </div>
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={cn(
                      'h-full transition-all',
                      capacity.isOverbooked ? 'bg-red-500' : capacity.fillPercent >= 80 ? 'bg-emerald-500' : 'bg-amber-500'
                    )}
                    style={{ width: `${capacity.fillPercent}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600">
                    {capacity.isActualHatched ? 'الناتج الفعلي' : `المتوقع (${estimatedHatchPct}%)`}:{' '}
                    <strong className="text-slate-900">{capacity.expectedChicks}</strong> كتكوت
                  </span>
                  <span className="text-amber-700 font-bold">
                    محجوز: {capacity.reservedChicks}
                    {capacity.deliveredChicks > 0 ? ` • مُسلّم: ${capacity.deliveredChicks}` : ''}
                  </span>
                  <span className={cn('font-bold', capacity.isOverbooked ? 'text-red-600' : 'text-emerald-700')}>
                    {capacity.isOverbooked
                      ? 'تجاوز العدد المتوقع!'
                      : `متاح للحجز: ${capacity.remainingAvailable}`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-4">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="ابحث بالاسم أو الهاتف أو المدينة..."
            className="w-full pr-9 pl-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
          />
        </div>
        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value as 'all' | ChickReservationStatus)}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
        >
          <option value="all">كل الحالات</option>
          {Object.entries(CHICK_RESERVATION_STATUS_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <select
          value={batchFilter}
          onChange={e => setBatchFilter(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
        >
          <option value="all">كل الدفعات</option>
          {batches.map(b => (
            <option key={b.id} value={String(b.id)}>
              {b.batchCode} ({b.eggCount} بيضة)
            </option>
          ))}
        </select>
      </div>

      {/* Reservations Table */}
      <Card className="overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th>التاريخ</th>
              <th>الزبون</th>
              <th>الدفعة والتسليم المتوقع</th>
              <th>العدد</th>
              <th>الثمن</th>
              <th>الإجمالي / العربون / الباقي</th>
              <th>الحالة</th>
              <th className="text-center">إجراءات</th>
            </tr>
          </thead>
          <tbody>
            {filteredReservations.length === 0 ? (
              <tr>
                <td colSpan={8} className="text-center py-8 text-slate-400">
                  لا توجد حجوزات كتاكيت مطابقة حالياً — اضغط «حجز كتاكيت جديد» لإضافة أول طلب.
                </td>
              </tr>
            ) : (
              filteredReservations.map(r => {
                const remaining = getReservationRemainingAmount(r);
                const waUrl = buildWhatsAppReservationUrl(r, sym);
                const canDeliver = r.status === 'reserved' || r.status === 'confirmed';
                return (
                  <tr key={r.id}>
                    <td className="font-medium whitespace-nowrap">{formatDate(r.date)}</td>
                    <td>
                      <div className="font-bold text-slate-900">{r.customerName}</div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 mt-0.5">
                        {r.phone && (
                          <span className="inline-flex items-center gap-0.5" dir="ltr">
                            <Phone className="w-3 h-3" /> {r.phone}
                          </span>
                        )}
                        {r.city && (
                          <span className="inline-flex items-center gap-0.5">
                            <MapPin className="w-3 h-3" /> {r.city}
                          </span>
                        )}
                      </div>
                      {r.notes && (
                        <div className="text-[11px] text-slate-400 mt-0.5 max-w-[220px] truncate" title={r.notes}>
                          {r.notes}
                        </div>
                      )}
                    </td>
                    <td>
                      {r.batchCode ? (
                        <Badge color="blue">{r.batchCode}</Badge>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                      {r.expectedDate && (
                        <div className="text-[11px] text-slate-500 mt-0.5">{formatDate(r.expectedDate)}</div>
                      )}
                    </td>
                    <td className="font-black text-slate-900">{r.quantity}</td>
                    <td>{formatCurrency(r.unitPrice, sym)}</td>
                    <td>
                      <div className="text-xs space-y-0.5">
                        <div className="font-bold text-slate-900">{formatCurrency(r.totalAmount, sym)}</div>
                        <div className="text-emerald-700">عربون: {formatCurrency(r.depositAmount, sym)}</div>
                        {remaining > 0 && r.status !== 'cancelled' && (
                          <div className="font-bold text-amber-700">باقي: {formatCurrency(remaining, sym)}</div>
                        )}
                      </div>
                    </td>
                    <td>
                      <Badge color={getStatusBadgeColor(r.status)}>
                        {CHICK_RESERVATION_STATUS_LABELS[r.status] || r.status}
                      </Badge>
                    </td>
                    <td className="text-center">
                      <div className="flex items-center justify-center gap-1">
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="إرسال تأكيد عبر واتساب"
                            className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg transition"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </a>
                        )}
                        {canDeliver && (
                          <button
                            onClick={() => openDeliverModal(r)}
                            title="تسليم الكتاكيت وتحويل الحجز إلى عملية بيع"
                            className="px-2 py-1 text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            تسليم
                          </button>
                        )}
                        <button
                          onClick={() => openEditModal(r)}
                          title="تعديل الحجز"
                          className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setDeleteId(r.id!)}
                          title="حذف الحجز"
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

      {/* Add / Edit Reservation Modal */}
      <Modal
        isOpen={showForm}
        onClose={() => setShowForm(false)}
        title={editingId ? 'تعديل حجز الكتاكيت' : 'تسجيل حجز كتاكيت جديد'}
        size="md"
      >
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">تاريخ الحجز</label>
            <input
              type="date"
              value={form.date}
              onChange={e => setForm(p => ({ ...p, date: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">زبون مسجل (اختياري)</label>
            <select
              value={form.customerId}
              onChange={e => {
                const cid = e.target.value;
                const c = customers.find(x => x.id === Number(cid));
                setForm(p => ({
                  ...p,
                  customerId: cid,
                  customerName: c ? c.name : p.customerName,
                  phone: c?.phone || p.phone,
                  city: c?.address || p.city,
                }));
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            >
              <option value="">-- زبون جديد --</option>
              {customers.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">اسم الزبون *</label>
            <input
              type="text"
              value={form.customerName}
              onChange={e => setForm(p => ({ ...p, customerName: e.target.value }))}
              placeholder="الاسم الكامل..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">رقم الهاتف / واتساب</label>
            <input
              type="tel"
              dir="ltr"
              value={form.phone}
              onChange={e => setForm(p => ({ ...p, phone: e.target.value }))}
              placeholder="06..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">المدينة / المنطقة</label>
            <input
              type="text"
              value={form.city}
              onChange={e => setForm(p => ({ ...p, city: e.target.value }))}
              placeholder="مثال: فاس، عين الشقف..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">دفعة الفقاسة</label>
            <select
              value={form.incubatorBatchId}
              onChange={e => {
                const bid = e.target.value;
                const b = batches.find(x => x.id === Number(bid));
                setForm(p => ({
                  ...p,
                  incubatorBatchId: bid,
                  expectedDate: b ? addDays(b.startDate, 21) : p.expectedDate,
                }));
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            >
              <option value="">-- بدون تحديد دفعة --</option>
              {batches.map(b => (
                <option key={b.id} value={b.id}>
                  {b.batchCode} ({b.eggCount} بيضة)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">عدد الكتاكيت المحجوزة *</label>
            <input
              type="number"
              min={1}
              step={1}
              value={form.quantity}
              onChange={e => setForm(p => ({ ...p, quantity: +e.target.value }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg font-bold"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">ثمن الكتكوت ({sym}) *</label>
            <input
              type="number"
              min={0}
              step={0.5}
              value={form.unitPrice}
              onChange={e => setForm(p => ({ ...p, unitPrice: +e.target.value }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg font-bold"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">العربون / التسبيق ({sym})</label>
            <input
              type="number"
              min={0}
              step={10}
              value={form.depositAmount}
              onChange={e => {
                const dep = +e.target.value;
                setForm(p => ({
                  ...p,
                  depositAmount: dep,
                  status: !editingId && dep > 0 ? 'confirmed' : p.status,
                }));
              }}
              className="w-full px-3 py-2 border border-emerald-300 bg-emerald-50/40 rounded-lg font-bold text-emerald-800"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">تاريخ التسليم المتوقع</label>
            <input
              type="date"
              value={form.expectedDate}
              onChange={e => setForm(p => ({ ...p, expectedDate: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1">حالة الحجز</label>
            <select
              value={form.status}
              onChange={e => setForm(p => ({ ...p, status: e.target.value as ChickReservationStatus }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            >
              {Object.entries(CHICK_RESERVATION_STATUS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
          <div className="col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1">ملاحظات</label>
            <input
              type="text"
              value={form.notes}
              onChange={e => setForm(p => ({ ...p, notes: e.target.value }))}
              placeholder="مثال: سلالة بلدية، استلام صباحي..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="col-span-2 bg-amber-50 border border-amber-200 rounded-xl p-3 text-center">
            <span className="text-base font-black text-amber-900">
              الإجمالي: {formatCurrency(formTotal, sym)}
            </span>
            <p className="text-xs font-bold text-slate-600 mt-1">
              العربون: {formatCurrency(Math.min(formTotal, Number(form.depositAmount) || 0), sym)} •
              المتبقي عند التسليم: {formatCurrency(formRemaining, sym)}
            </p>
          </div>
        </div>
        <div className="flex gap-3 pt-4">
          <button
            onClick={() => setShowForm(false)}
            className="flex-1 py-3 border border-slate-300 text-slate-700 rounded-xl font-bold hover:bg-slate-50 transition"
          >
            إلغاء
          </button>
          <button
            onClick={saveReservation}
            disabled={busy}
            className="flex-1 py-3 bg-amber-600 text-white rounded-xl font-bold hover:bg-amber-700 transition disabled:opacity-50"
          >
            {editingId ? 'حفظ التعديلات' : 'تأكيد تسجيل الحجز'}
          </button>
        </div>
      </Modal>

      {/* Deliver Reservation Modal */}
      <Modal
        isOpen={deliverTarget !== null}
        onClose={() => setDeliverTarget(null)}
        title="تسليم الكتاكيت وتحويل الحجز إلى بيع فعلي"
        size="md"
      >
        {deliverTarget && (
          <div className="space-y-4">
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-sm space-y-1">
              <div className="font-bold text-blue-900">
                الزبون: {deliverTarget.customerName} — {deliverTarget.quantity} كتكوت
              </div>
              <div className="text-xs text-blue-800">
                الإجمالي: {formatCurrency(deliverTarget.totalAmount, sym)} • العربون السابق:{' '}
                {formatCurrency(deliverTarget.depositAmount, sym)} • المتبقي:{' '}
                <strong>{formatCurrency(getReservationRemainingAmount(deliverTarget), sym)}</strong>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">تاريخ التسليم</label>
                <input
                  type="date"
                  value={deliverForm.deliveryDate}
                  onChange={e => setDeliverForm(p => ({ ...p, deliveryDate: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">عمر الكتاكيت</label>
                <input
                  type="text"
                  value={deliverForm.birdAge}
                  onChange={e => setDeliverForm(p => ({ ...p, birdAge: e.target.value }))}
                  placeholder="مثال: 1 يوم أو 10 أيام"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  القطيع الذي ستُخصم منه الكتاكيت *
                </label>
                <select
                  value={deliverForm.flockGroupId}
                  onChange={e => {
                    const gid = e.target.value;
                    const grp = flockGroups.find(g => g.id === Number(gid));
                    setDeliverForm(p => ({
                      ...p,
                      flockGroupId: gid,
                      birdAge: grp ? formatDefaultChickAge(grp) : p.birdAge,
                    }));
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                >
                  <option value="">-- اختر قطيع الكتاكيت --</option>
                  {flockGroups
                    .filter(g => g.id && g.headCount > 0)
                    .map(g => (
                      <option key={g.id} value={g.id}>
                        {g.name} — متاح: {g.headCount} كتكوت/طائر
                      </option>
                    ))}
                </select>
                {deliverInsufficientStock && deliverSelectedGroup && (
                  <p className="text-xs font-bold text-red-600 mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    العدد المحجوز ({deliverTarget.quantity}) يتجاوز المتاح في «{deliverSelectedGroup.name}» ({deliverSelectedGroup.headCount}).
                  </p>
                )}
              </div>
              <div className="col-span-2">
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  المبلغ المقبوض عند التسليم ({sym})
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={deliverForm.paidOnDelivery}
                  onChange={e => setDeliverForm(p => ({ ...p, paidOnDelivery: +e.target.value }))}
                  className="w-full px-3 py-2 border border-emerald-300 bg-emerald-50/40 rounded-lg font-bold text-emerald-900"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  سيُضاف تلقائياً إلى العربون السابق ({formatCurrency(deliverTarget.depositAmount, sym)}) وتُسجل حالة الدفع (خالص / جزئي / كريدي) في المبيعات.
                </p>
              </div>
              <div className="col-span-2">
                <label className="block text-sm font-medium text-slate-700 mb-1">ملاحظات التسليم</label>
                <input
                  type="text"
                  value={deliverForm.notes}
                  onChange={e => setDeliverForm(p => ({ ...p, notes: e.target.value }))}
                  placeholder="اختياري..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                onClick={() => setDeliverTarget(null)}
                className="flex-1 py-3 border border-slate-300 text-slate-700 rounded-xl font-bold hover:bg-slate-50 transition"
              >
                إلغاء
              </button>
              <button
                onClick={confirmDeliverReservation}
                disabled={busy || !deliverSelectedGroup || deliverInsufficientStock}
                className="flex-1 py-3 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                تأكيد التسليم وتسجيل البيع
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={deleteId !== null}
        onClose={() => setDeleteId(null)}
        onConfirm={confirmDeleteReservation}
        title="حذف الحجز"
        message="هل أنت متأكد من رغبتك في حذف هذا الحجز؟"
        confirmLabel="حذف"
        confirmColor="red"
      />
      <ToastBanner toast={toast} onClose={dismissToast} />
    </AppShell>
  );
}

