// ============================================================
// دوال مساعدة لحسابات حجوزات الكتاكيت المسبقة وسعة دفعات التفقيس
// ============================================================

import type { ChickReservation, IncubatorBatch } from './types';

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function getReservationRemainingAmount(
  reservation: Pick<ChickReservation, 'totalAmount' | 'depositAmount'>
): number {
  const total = Number.isFinite(Number(reservation.totalAmount)) ? Number(reservation.totalAmount) : 0;
  const deposit = Number.isFinite(Number(reservation.depositAmount)) ? Number(reservation.depositAmount) : 0;
  return Math.max(0, round2(total - deposit));
}

export interface ReservationSummary {
  activeCount: number;
  reservedCount: number;
  confirmedCount: number;
  deliveredCount: number;
  cancelledCount: number;
  totalActiveChicks: number;
  totalConfirmedChicks: number;
  totalDeliveredChicks: number;
  totalExpectedRevenue: number;
  totalDepositsCollected: number;
  totalRemainingOnDelivery: number;
}

export function computeReservationSummary(reservations: ChickReservation[]): ReservationSummary {
  let reservedCount = 0;
  let confirmedCount = 0;
  let deliveredCount = 0;
  let cancelledCount = 0;
  let totalActiveChicks = 0;
  let totalConfirmedChicks = 0;
  let totalDeliveredChicks = 0;
  let totalExpectedRevenue = 0;
  let totalDepositsCollected = 0;

  for (const r of reservations) {
    const qty = Math.max(0, Number(r.quantity) || 0);
    const total = Math.max(0, Number(r.totalAmount) || 0);
    const deposit = Math.max(0, Number(r.depositAmount) || 0);

    if (r.status === 'reserved') {
      reservedCount += 1;
      totalActiveChicks += qty;
      totalExpectedRevenue += total;
      totalDepositsCollected += deposit;
    } else if (r.status === 'confirmed') {
      confirmedCount += 1;
      totalActiveChicks += qty;
      totalConfirmedChicks += qty;
      totalExpectedRevenue += total;
      totalDepositsCollected += deposit;
    } else if (r.status === 'delivered') {
      deliveredCount += 1;
      totalDeliveredChicks += qty;
    } else if (r.status === 'cancelled') {
      cancelledCount += 1;
    }
  }

  const roundedRev = round2(totalExpectedRevenue);
  const roundedDeposits = round2(totalDepositsCollected);

  return {
    activeCount: reservedCount + confirmedCount,
    reservedCount,
    confirmedCount,
    deliveredCount,
    cancelledCount,
    totalActiveChicks,
    totalConfirmedChicks,
    totalDeliveredChicks,
    totalExpectedRevenue: roundedRev,
    totalDepositsCollected: roundedDeposits,
    totalRemainingOnDelivery: Math.max(0, round2(roundedRev - roundedDeposits)),
  };
}

export interface BatchReservationCapacity {
  batchId: number;
  batchCode: string;
  eggCount: number;
  expectedChicks: number;
  isActualHatched: boolean;
  reservedChicks: number;
  confirmedChicks: number;
  deliveredChicks: number;
  remainingAvailable: number;
  fillPercent: number;
  isOverbooked: boolean;
}

/**
 * حساب الطاقة المتاحة للحجز في دفعة فقاسة.
 * إذا فقست الدفعة يُعتمد hatchedChicks الفعلي، وإلا يُقدّر عدد الكتاكيت بمعدل تحفظي (70% أو النسبة الممررة).
 */
export function computeBatchReservationCapacity(
  batch: Pick<IncubatorBatch, 'id' | 'batchCode' | 'eggCount' | 'hatchedChicks' | 'status'>,
  reservations: ChickReservation[],
  estimatedHatchRate: number = 0.7
): BatchReservationCapacity {
  const isActualHatched =
    typeof batch.hatchedChicks === 'number' && batch.hatchedChicks > 0;
  const expectedChicks = isActualHatched
    ? batch.hatchedChicks!
    : Math.max(0, Math.floor((Number(batch.eggCount) || 0) * Math.max(0, Math.min(1, estimatedHatchRate))));

  let reservedChicks = 0;
  let confirmedChicks = 0;
  let deliveredChicks = 0;

  for (const r of reservations) {
    if (r.incubatorBatchId !== batch.id) continue;
    const qty = Math.max(0, Number(r.quantity) || 0);
    if (r.status === 'reserved') reservedChicks += qty;
    else if (r.status === 'confirmed') confirmedChicks += qty;
    else if (r.status === 'delivered') deliveredChicks += qty;
  }

  const allocated = reservedChicks + confirmedChicks + deliveredChicks;
  const remainingAvailable = Math.max(0, expectedChicks - allocated);
  const fillPercent =
    expectedChicks > 0 ? Math.min(100, Math.round((allocated / expectedChicks) * 100)) : 0;

  return {
    batchId: batch.id || 0,
    batchCode: batch.batchCode,
    eggCount: batch.eggCount,
    expectedChicks,
    isActualHatched,
    reservedChicks: reservedChicks + confirmedChicks,
    confirmedChicks,
    deliveredChicks,
    remainingAvailable,
    fillPercent,
    isOverbooked: expectedChicks > 0 && allocated > expectedChicks,
  };
}

/**
 * تنظيف رقم الهاتف المغربي لبناء رابط واتساب صالح (wa.me).
 */
export function normalizeWhatsAppPhone(phone?: string | null): string | null {
  if (!phone) return null;
  let digits = phone.replace(/[^\d+]/g, '');
  if (!digits) return null;
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length === 10) {
    digits = `212${digits.slice(1)}`;
  }
  return digits.length >= 9 ? digits : null;
}

export function buildWhatsAppReservationUrl(
  r: ChickReservation,
  currencySymbol: string = 'د.م'
): string | null {
  const phone = normalizeWhatsAppPhone(r.phone);
  if (!phone) return null;
  const remaining = getReservationRemainingAmount(r);
  const lines = [
    `السلام عليكم ${r.customerName}،`,
    `نؤكد لكم تسجيل حجزكم لدى تعاونية مراعي الوادي:`,
    `- العدد: ${r.quantity} كتكوت`,
    `- الثمن للكتكوت: ${r.unitPrice} ${currencySymbol}`,
    `- الإجمالي: ${r.totalAmount} ${currencySymbol}`,
    `- العربون المدفوع: ${r.depositAmount} ${currencySymbol}`,
    `- الباقي عند التسليم: ${remaining} ${currencySymbol}`,
    r.batchCode ? `- الدفعة: ${r.batchCode}` : null,
    r.expectedDate ? `- تاريخ التسليم المتوقع: ${r.expectedDate}` : null,
    `شكراً لثقتكم!`,
  ].filter(Boolean);
  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`;
}

