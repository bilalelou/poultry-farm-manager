import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/auth-server';

const deliverReservationSchema = z.object({
  reservationId: z.number().int().positive(),
  flockGroupId: z.number().int().positive(),
  deliveryDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'صيغة التاريخ يجب أن تكون YYYY-MM-DD'),
  birdAge: z.string().trim().max(120).optional(),
  paidOnDelivery: z.number().finite().min(0).optional(),
  notes: z.string().trim().max(2000).optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth(request);
  if (auth instanceof NextResponse) return auth;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: 'صيغة JSON غير صالحة' }, { status: 400 });
  }

  const parsed = deliverReservationSchema.safeParse(rawBody);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return NextResponse.json(
      { error: `بيانات غير صالحة (${first?.message || 'خطأ في التحقق'})` },
      { status: 400 }
    );
  }

  const input = parsed.data;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const reservation = await tx.chickReservation.findUnique({
        where: { id: input.reservationId },
      });
      if (!reservation) {
        return { error: 'الحجز غير موجود', status: 404 as const };
      }
      if (reservation.status === 'delivered') {
        return { error: 'تم تسليم هذا الحجز وتحويله إلى عملية بيع مسبقاً', status: 409 as const };
      }
      if (reservation.status === 'cancelled') {
        return { error: 'لا يمكن تسليم حجز ملغى', status: 400 as const };
      }

      const group = await tx.flockGroup.findUnique({
        where: { id: input.flockGroupId },
      });
      if (!group) {
        return { error: 'القطيع المحدد غير موجود', status: 404 as const };
      }
      if (reservation.quantity > group.headCount) {
        return {
          error: `العدد المحجوز (${reservation.quantity}) يتجاوز الكتاكيت المتاحة في "${group.name}" (${group.headCount}).`,
          status: 400 as const,
        };
      }

      const deductFemales = Math.min(group.femalesCount, reservation.quantity);
      const deductMales = Math.max(0, reservation.quantity - deductFemales);
      const nextFemales = Math.max(0, group.femalesCount - deductFemales);
      const nextMales = Math.max(0, group.malesCount - deductMales);
      const nextHead = nextFemales + nextMales;

      const total = Math.round(reservation.quantity * reservation.unitPrice * 100) / 100;
      const deposit = Math.max(0, Math.round((reservation.depositAmount || 0) * 100) / 100);
      const paidNow = Math.max(0, Math.round((input.paidOnDelivery ?? Math.max(0, total - deposit)) * 100) / 100);
      const totalPaid = Math.min(total, Math.round((deposit + paidNow) * 100) / 100);
      const paymentStatus: 'paid' | 'partial' | 'unpaid' =
        totalPaid >= total - 0.01 ? 'paid' : totalPaid > 0 ? 'partial' : 'unpaid';

      const agePart = input.birdAge ? ` • العمر: ${input.birdAge}` : '';
      const groupNoteTag = `تسليم حجز #${reservation.id} (${reservation.customerName}): ${reservation.quantity} كتكوت (${total} د.م${agePart}) — ${input.deliveryDate}`;

      const updatedGroup = await tx.flockGroup.update({
        where: { id: group.id },
        data: {
          malesCount: nextMales,
          femalesCount: nextFemales,
          headCount: nextHead,
          notes: group.notes ? `${group.notes} | ${groupNoteTag}` : groupNoteTag,
        },
      });

      const incCodeMatch = group.name.match(/F\d{4}-\d+/i) || (group.notes || '').match(/F\d{4}-\d+/i);
      const rearCodeMatch = group.name.match(/T\d{6}-\d+/i) || (group.notes || '').match(/T\d{6}-\d+/i);
      const rearBatch =
        rearCodeMatch || incCodeMatch
          ? await tx.rearingBatch.findFirst({
              where: {
                status: 'rearing',
                OR: [
                  ...(rearCodeMatch ? [{ batchCode: rearCodeMatch[0] }] : []),
                  ...(incCodeMatch ? [{ notes: { contains: incCodeMatch[0] } }] : []),
                ],
              },
            })
          : null;

      if (rearBatch) {
        const prevHealthy = rearBatch.currentHealthyCount ?? rearBatch.initialChickCount;
        await tx.rearingBatch.update({
          where: { id: rearBatch.id },
          data: {
            currentHealthyCount: Math.max(0, prevHealthy - reservation.quantity),
            notes: rearBatch.notes ? `${rearBatch.notes} | ${groupNoteTag}` : groupNoteTag,
          },
        });
      }

      const movement = await tx.flockMovement.create({
        data: {
          date: input.deliveryDate,
          flockGroupId: group.id,
          flockName: group.name,
          movementType: 'sale',
          fromLocation: group.housing || group.name,
          toLocation: reservation.customerName,
          malesCount: deductMales,
          femalesCount: deductFemales,
          totalCount: reservation.quantity,
          reason: `تسليم حجز كتاكيت #${reservation.id} بثمن ${total} د.م${agePart}`,
          notes: input.notes || `المتبقي في ${group.name}: ${nextHead} طائر`,
        },
      });

      const saleNotes = [
        `حجز مسبق #${reservation.id}`,
        `القطيع: ${group.name}`,
        reservation.batchCode ? `دفعة: ${reservation.batchCode}` : null,
        deposit > 0 ? `عربون مسبق: ${deposit} د.م` : null,
        input.birdAge ? `العمر: ${input.birdAge}` : null,
        input.notes || reservation.notes || null,
      ]
        .filter(Boolean)
        .join(' • ');

      const sale = await tx.sale.create({
        data: {
          date: input.deliveryDate,
          type: 'chicks',
          quantity: reservation.quantity,
          unitType: 'unit',
          unitPrice: reservation.unitPrice,
          total,
          buyerName: reservation.customerName,
          customerId: reservation.customerId || null,
          paidAmount: totalPaid,
          paymentStatus,
          notes: saleNotes,
        },
      });

      const updatedReservation = await tx.chickReservation.update({
        where: { id: reservation.id },
        data: {
          status: 'delivered',
          deliveredSaleId: sale.id,
          notes: input.notes
            ? [reservation.notes, input.notes].filter(Boolean).join(' | ')
            : reservation.notes,
        },
      });

      return {
        status: 200 as const,
        reservation: updatedReservation,
        sale,
        movement,
        group: updatedGroup,
      };
    });

    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result);
  } catch (err) {
    console.error('Error in POST /api/transactions/deliver-reservation:', err);
    return NextResponse.json(
      { error: 'تعذر تسليم الحجز وتحويله إلى عملية بيع تلقائياً' },
      { status: 500 }
    );
  }
}

