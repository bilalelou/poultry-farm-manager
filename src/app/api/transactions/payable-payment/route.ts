import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/auth-server';

const payablePaySchema = z.object({
  action: z.literal('pay'),
  debtId: z.number().int().positive(),
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'صيغة التاريخ يجب أن تكون YYYY-MM-DD'),
  amount: z.number().finite().positive(),
  paymentMethod: z.enum(['cash', 'bank', 'check']),
  notes: z.string().max(2000).nullish(),
});

const payableDeleteSchema = z.object({
  action: z.literal('delete'),
  paymentId: z.number().int().positive(),
});

const txSchema = z.discriminatedUnion('action', [payablePaySchema, payableDeleteSchema]);

function resolveStatus(paid: number, total: number): 'paid' | 'partial' | 'unpaid' {
  if (paid >= total - 0.01) return 'paid';
  if (paid > 0) return 'partial';
  return 'unpaid';
}

export async function POST(request: Request) {
  const auth = await requireApiAuth(request);
  if (auth instanceof NextResponse) return auth;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: 'صيغة JSON غير صالحة' }, { status: 400 });
  }

  const parsed = txSchema.safeParse(rawBody);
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
      if (input.action === 'pay') {
        const debt = await tx.payableDebt.findUnique({ where: { id: input.debtId } });
        if (!debt) {
          return { error: 'سجل الدين غير موجود', status: 404 as const };
        }
        const remaining = Math.max(0, Math.round((debt.totalAmount - debt.paidAmount) * 100) / 100);
        if (remaining <= 0) {
          return { error: 'هذا الدين مسدّد بالكامل بالفعل', status: 400 as const };
        }
        const appliedAmt = Math.min(input.amount, remaining);

        const payment = await tx.payablePayment.create({
          data: {
            debtId: debt.id,
            date: input.date,
            amount: appliedAmt,
            paymentMethod: input.paymentMethod,
            notes: input.notes || null,
          },
        });

        const newPaid = Math.min(
          debt.totalAmount,
          Math.round((debt.paidAmount + appliedAmt) * 100) / 100
        );
        const updatedDebt = await tx.payableDebt.update({
          where: { id: debt.id },
          data: {
            paidAmount: newPaid,
            status: resolveStatus(newPaid, debt.totalAmount),
          },
        });

        return { status: 200 as const, payment, debt: updatedDebt };
      }

      // action === 'delete'
      const existingPayment = await tx.payablePayment.findUnique({
        where: { id: input.paymentId },
      });
      if (!existingPayment) {
        return { error: 'الدفعة غير موجودة', status: 404 as const };
      }

      const debt = await tx.payableDebt.findUnique({ where: { id: existingPayment.debtId } });
      if (debt) {
        const newPaid = Math.max(
          0,
          Math.round((debt.paidAmount - existingPayment.amount) * 100) / 100
        );
        await tx.payableDebt.update({
          where: { id: debt.id },
          data: {
            paidAmount: newPaid,
            status: resolveStatus(newPaid, debt.totalAmount),
          },
        });
      }

      await tx.payablePayment.delete({ where: { id: existingPayment.id } });
      return { status: 200 as const, deletedId: existingPayment.id };
    });

    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result);
  } catch (err) {
    console.error('Error in POST /api/transactions/payable-payment:', err);
    return NextResponse.json({ error: 'تعذر تنفيذ عملية سداد الدين بشكل ذري' }, { status: 500 });
  }
}
