import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/auth-server';

const birdSaleTxSchema = z.object({
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'صيغة التاريخ يجب أن تكون YYYY-MM-DD'),
  type: z.enum(['males', 'chicks', 'culledHens']),
  flockGroupId: z.number().int().positive(),
  quantity: z.number().int().positive(),
  unitPrice: z.number().finite().min(0),
  birdAge: z.string().trim().max(120).optional(),
  buyerName: z.string().trim().max(200).optional(),
  customerId: z.number().int().positive().nullish(),
  paymentStatus: z.enum(['paid', 'partial', 'unpaid']).optional(),
  paidAmount: z.number().finite().min(0).optional(),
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

  const parsed = birdSaleTxSchema.safeParse(rawBody);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return NextResponse.json(
      { error: `بيانات غير صالحة (${first?.message || 'خطأ في التحقق'})` },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const total = Math.round(input.quantity * input.unitPrice * 100) / 100;
  const paidAmount =
    input.paymentStatus === 'unpaid'
      ? 0
      : input.paymentStatus === 'partial'
        ? Math.min(total, Math.max(0, Math.round((input.paidAmount ?? 0) * 100) / 100))
        : total;
  const paymentStatus: 'paid' | 'partial' | 'unpaid' =
    paidAmount >= total - 0.01 ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid';

  const typeLabel =
    input.type === 'males'
      ? 'ديوك / فروج'
      : input.type === 'chicks'
        ? 'كتاكيت'
        : 'دجاج';

  try {
    const result = await prisma.$transaction(async (tx) => {
      const group = await tx.flockGroup.findUnique({ where: { id: input.flockGroupId } });
      if (!group) {
        return { error: 'القطيع المحدد غير موجود', status: 404 as const };
      }

      let deductMales = 0;
      let deductFemales = 0;

      if (input.type === 'males') {
        if (input.quantity > group.malesCount) {
          return {
            error: `العدد المطلوب (${input.quantity}) يتجاوز عدد الديوك المتاح في "${group.name}" (${group.malesCount}).`,
            status: 400 as const,
          };
        }
        deductMales = input.quantity;
      } else if (input.type === 'culledHens') {
        if (input.quantity > group.femalesCount) {
          return {
            error: `العدد المطلوب (${input.quantity}) يتجاوز عدد الإناث المتاح في "${group.name}" (${group.femalesCount}).`,
            status: 400 as const,
          };
        }
        deductFemales = input.quantity;
      } else {
        // chicks: قد تكون غير مفروزة جنسياً، نخصم من الإجمالي المتاح بأمان
        if (input.quantity > group.headCount) {
          return {
            error: `العدد المطلوب (${input.quantity}) يتجاوز عدد الكتاكيت المتاح في "${group.name}" (${group.headCount}).`,
            status: 400 as const,
          };
        }
        deductFemales = Math.min(group.femalesCount, input.quantity);
        deductMales = Math.max(0, input.quantity - deductFemales);
      }

      const nextMales = Math.max(0, group.malesCount - deductMales);
      const nextFemales = Math.max(0, group.femalesCount - deductFemales);
      const nextHead = nextMales + nextFemales;

      const buyerLabel = (input.buyerName || '').trim() || 'بيع مباشر';
      const agePart = input.birdAge ? ` • العمر: ${input.birdAge}` : '';
      const groupNoteTag = `بيع ${input.quantity} ${typeLabel} (${total} د.م${agePart}) — ${input.date}`;

      const updatedGroup = await tx.flockGroup.update({
        where: { id: group.id },
        data: {
          malesCount: nextMales,
          femalesCount: nextFemales,
          headCount: nextHead,
          notes: group.notes ? `${group.notes} | ${groupNoteTag}` : groupNoteTag,
        },
      });

      // إذا كانت المبيعات من كتاكيت مرتبطة بدفعة تربية نشطة، نحدّث عددها السليم تلقائياً
      let updatedRearingBatchId: number | null = null;
      if (input.type === 'chicks') {
        const incCodeMatch = group.name.match(/F\d{4}-\d+/i) || (group.notes || '').match(/F\d{4}-\d+/i);
        const rearCodeMatch = group.name.match(/T\d{6}-\d+/i) || (group.notes || '').match(/T\d{6}-\d+/i);
        const rearBatch = (rearCodeMatch || incCodeMatch)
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
              currentHealthyCount: Math.max(0, prevHealthy - input.quantity),
              notes: rearBatch.notes
                ? `${rearBatch.notes} | ${groupNoteTag}`
                : groupNoteTag,
            },
          });
          updatedRearingBatchId = rearBatch.id;
        }
      }

      const movement = await tx.flockMovement.create({
        data: {
          date: input.date,
          flockGroupId: group.id,
          flockName: group.name,
          movementType: 'sale',
          fromLocation: group.housing || group.name,
          toLocation: buyerLabel,
          malesCount: deductMales,
          femalesCount: deductFemales,
          totalCount: input.quantity,
          reason: `بيع ${input.quantity} ${typeLabel} بثمن ${total} د.م${agePart}`,
          notes: input.notes || `المتبقي في ${group.name}: ${nextHead} طائر`,
        },
      });

      const saleNotes = [
        `القطيع: ${group.name}`,
        input.birdAge ? `العمر: ${input.birdAge}` : null,
        `المتبقي بالقطيع: ${nextHead}`,
        input.notes || null,
      ]
        .filter(Boolean)
        .join(' • ');

      const sale = await tx.sale.create({
        data: {
          date: input.date,
          type: input.type,
          quantity: input.quantity,
          unitType: 'unit',
          unitPrice: input.unitPrice,
          total,
          buyerName: buyerLabel,
          customerId: input.customerId || null,
          paidAmount,
          paymentStatus,
          notes: saleNotes,
        },
      });

      return {
        status: 200 as const,
        sale,
        movement,
        group: updatedGroup,
        updatedRearingBatchId,
      };
    });

    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result);
  } catch (err) {
    console.error('Error in POST /api/transactions/bird-sale:', err);
    return NextResponse.json({ error: 'تعذر تسجيل بيع الطيور وتحديث القطيع تلقائياً' }, { status: 500 });
  }
}
