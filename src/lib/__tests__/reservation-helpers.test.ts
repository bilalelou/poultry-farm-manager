import { describe, expect, it } from 'vitest';
import {
  buildWhatsAppReservationUrl,
  computeBatchReservationCapacity,
  computeReservationSummary,
  getReservationRemainingAmount,
  normalizeWhatsAppPhone,
} from '../reservation-helpers';
import type { ChickReservation } from '../types';

describe('reservation-helpers', () => {
  const sample: ChickReservation[] = [
    {
      id: 1,
      date: '2026-12-26',
      customerName: 'أحمد',
      phone: '0612345678',
      incubatorBatchId: 3,
      batchCode: 'F2612-17',
      expectedDate: '2027-01-06',
      quantity: 100,
      unitPrice: 9,
      totalAmount: 900,
      depositAmount: 200,
      status: 'confirmed',
    },
    {
      id: 2,
      date: '2026-12-26',
      customerName: 'سعيد',
      incubatorBatchId: 3,
      quantity: 50,
      unitPrice: 9,
      totalAmount: 450,
      depositAmount: 0,
      status: 'reserved',
    },
    {
      id: 3,
      date: '2026-12-20',
      customerName: 'يوسف',
      incubatorBatchId: 3,
      quantity: 30,
      unitPrice: 8,
      totalAmount: 240,
      depositAmount: 240,
      status: 'delivered',
    },
    {
      id: 4,
      date: '2026-12-21',
      customerName: 'كريم',
      incubatorBatchId: 3,
      quantity: 40,
      unitPrice: 9,
      totalAmount: 360,
      depositAmount: 0,
      status: 'cancelled',
    },
  ];

  it('computes reservation summary accurately ignoring cancelled and delivered in active revenue', () => {
    const s = computeReservationSummary(sample);
    expect(s.activeCount).toBe(2);
    expect(s.confirmedCount).toBe(1);
    expect(s.reservedCount).toBe(1);
    expect(s.deliveredCount).toBe(1);
    expect(s.cancelledCount).toBe(1);
    expect(s.totalActiveChicks).toBe(150);
    expect(s.totalConfirmedChicks).toBe(100);
    expect(s.totalDeliveredChicks).toBe(30);
    expect(s.totalExpectedRevenue).toBe(1350);
    expect(s.totalDepositsCollected).toBe(200);
    expect(s.totalRemainingOnDelivery).toBe(1150);
    expect(getReservationRemainingAmount(sample[0])).toBe(700);
  });

  it('computes incubator batch reservation capacity and overbooking flag', () => {
    const cap = computeBatchReservationCapacity(
      { id: 3, batchCode: 'F2612-17', eggCount: 605, hatchedChicks: undefined, status: 'incubating' },
      sample,
      0.7
    );
    // floor(605 * 0.7) = 423
    expect(cap.expectedChicks).toBe(423);
    expect(cap.isActualHatched).toBe(false);
    expect(cap.reservedChicks).toBe(150);
    expect(cap.deliveredChicks).toBe(30);
    expect(cap.remainingAvailable).toBe(243);
    expect(cap.isOverbooked).toBe(false);

    const actualCap = computeBatchReservationCapacity(
      { id: 3, batchCode: 'F2612-17', eggCount: 605, hatchedChicks: 160, status: 'hatched' },
      sample
    );
    expect(actualCap.isActualHatched).toBe(true);
    expect(actualCap.isOverbooked).toBe(true);
    expect(actualCap.remainingAvailable).toBe(0);
  });

  it('normalizes Moroccan phone numbers and builds WhatsApp URLs', () => {
    expect(normalizeWhatsAppPhone('0612-345-678')).toBe('212612345678');
    expect(normalizeWhatsAppPhone('+212612345678')).toBe('212612345678');
    expect(normalizeWhatsAppPhone('')).toBeNull();
    const url = buildWhatsAppReservationUrl(sample[0], 'د.م');
    expect(url).toContain('https://wa.me/212612345678?text=');
    expect(decodeURIComponent(url!)).toContain('700 د.م');
  });
});
