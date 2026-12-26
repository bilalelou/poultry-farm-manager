import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/auth-server';

const nonNeg = z.number().finite().min(0);
const nonNegInt = z.number().int().min(0);

const rearingLogTxSchema = z.object({
  rearingBatchId: z.number().int().positive(),
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'صيغة التاريخ يجب أن تكون YYYY-MM-DD')
    .optional(),
  weekNumber: z.number().int().min(1).max(104),
  feedPhase: z.enum(['starter', 'grower', 'preLayer', 'layer']),
  weeklyMortality: nonNegInt,
  feedConsumed: nonNeg,
  feedCost: nonNeg,
  heatingCost: nonNeg,
  lightingCost: nonNeg,
  beddingCost: nonNeg,
  vaccinationCost: nonNeg,
  medicineCost: nonNeg,
  otherCosts: nonNeg,
  malesSold: nonNegInt,
  malesSaleValue: nonNeg,
  syncFinancials: z.boolean().optional(),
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

  const parsed = rearingLogTxSchema.safeParse(rawBody);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return NextResponse.json(
      { error: `بيانات غير صالحة (${first?.message || 'خطأ في التحقق'})` },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const entryDate = input.date || new Date().toISOString().split('T')[0];
  const syncFinancials = input.syncFinancials !== false;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const batch = await tx.rearingBatch.findUnique({
        where: { id: input.rearingBatchId },
        include: { weeklyLogs: { orderBy: { weekNumber: 'asc' } } },
      });
      if (!batch) {
        return { error: 'دفعة التربية غير موجودة', status: 404 as const };
      }

      const lastRemaining =
        batch.weeklyLogs.length > 0
          ? batch.weeklyLogs[batch.weeklyLogs.length - 1].remainingCount
          : batch.currentHealthyCount ?? batch.initialChickCount;

      const remaining = Math.max(0, lastRemaining - input.weeklyMortality - input.malesSold);
      const totalMalesSold =
        batch.weeklyLogs.reduce((s, l) => s + l.malesSold, 0) + input.malesSold;
      const totalMortalityAfter =
        batch.weeklyLogs.reduce((s, l) => s + l.weeklyMortality, 0) + input.weeklyMortality;
      const cumMortRate =
        batch.initialChickCount > 0
          ? Math.max(
              0,
              Math.round(
                ((batch.initialChickCount - remaining - totalMalesSold) /
                  batch.initialChickCount) *
                  1000
              ) / 10
            )
          : 0;
      const totalWeeklyCost =
        Math.round(
          (input.feedCost +
            input.heatingCost +
            input.lightingCost +
            input.beddingCost +
            input.vaccinationCost +
            input.medicineCost +
            input.otherCosts) *
            100
        ) / 100;

      const log = await tx.rearingWeeklyLog.create({
        data: {
          rearingBatchId: batch.id,
          weekNumber: input.weekNumber,
          feedPhase: input.feedPhase,
          remainingCount: remaining,
          weeklyMortality: input.weeklyMortality,
          cumulativeMortalityRate: cumMortRate,
          feedConsumed: input.feedConsumed,
          feedCost: input.feedCost,
          heatingCost: input.heatingCost,
          lightingCost: input.lightingCost,
          beddingCost: input.beddingCost,
          vaccinationCost: input.vaccinationCost,
          medicineCost: input.medicineCost,
          otherCosts: input.otherCosts,
          totalWeeklyCost,
          malesSold: input.malesSold,
          malesSaleValue: input.malesSaleValue,
        },
      });

      const updatedBatch = await tx.rearingBatch.update({
        where: { id: batch.id },
        data: {
          currentHealthyCount: remaining,
          mortalityCount: totalMortalityAfter,
          malesCount: Math.max(0, (batch.malesCount || 0) - input.malesSold),
          ...(input.weekNumber >= 20 && batch.status === 'rearing'
            ? { status: 'completed' }
            : {}),
        },
      });

      let expensesCreated = 0;
      let feedMovementCreated = false;
      let saleCreated = false;

      if (syncFinancials) {
        const expItems: Array<{ category: string; label: string; amount: number; qty?: number; unitPrice?: number }> = [];
        if (input.feedCost > 0) {
          expItems.push({
            category: 'feed',
            label: `علف أسبوع ${input.weekNumber} — دفعة ${batch.batchCode}`,
            amount: input.feedCost,
            qty: input.feedConsumed > 0 ? input.feedConsumed : 1,
            unitPrice:
              input.feedConsumed > 0
                ? Math.round((input.feedCost / input.feedConsumed) * 100) / 100
                : input.feedCost,
          });
        }
        const utilities = Math.round((input.heatingCost + input.lightingCost) * 100) / 100;
        if (utilities > 0) {
          expItems.push({
            category: 'heating',
            label: `تدفئة وإضاءة أسبوع ${input.weekNumber} — دفعة ${batch.batchCode}`,
            amount: utilities,
          });
        }
        if (input.beddingCost > 0) {
          expItems.push({
            category: 'cleaning',
            label: `فرشة أسبوع ${input.weekNumber} — دفعة ${batch.batchCode}`,
            amount: input.beddingCost,
          });
        }
        if (input.vaccinationCost > 0) {
          expItems.push({
            category: 'vaccination',
            label: `تحصينات أسبوع ${input.weekNumber} — دفعة ${batch.batchCode}`,
            amount: input.vaccinationCost,
          });
        }
        if (input.medicineCost > 0) {
          expItems.push({
            category: 'medicine',
            label: `أدوية أسبوع ${input.weekNumber} — دفعة ${batch.batchCode}`,
            amount: input.medicineCost,
          });
        }
        if (input.otherCosts > 0) {
          expItems.push({
            category: 'other',
            label: `مصاريف أخرى أسبوع ${input.weekNumber} — دفعة ${batch.batchCode}`,
            amount: input.otherCosts,
          });
        }

        for (const item of expItems) {
          await tx.expense.create({
            data: {
              date: entryDate,
              scope: 'batch',
              batchId: batch.id,
              batchType: 'rearing',
              type: 'operational',
              category: item.category,
              description: item.label,
              quantity: item.qty ?? 1,
              unitPrice: item.unitPrice ?? item.amount,
              total: item.amount,
              notes: `مرتبط تلقائياً بسجل التربية الأسبوعي #${log.id}`,
            },
          });
          expensesCreated += 1;
        }

        if (input.feedConsumed > 0) {
          await tx.feedMovement.create({
            data: {
              date: entryDate,
              movementType: 'consumption',
              feedType: input.feedPhase,
              quantityKg: input.feedConsumed,
              cost: input.feedCost,
              notes: `استهلاك أسبوع ${input.weekNumber} — دفعة ${batch.batchCode}`,
            },
          });
          feedMovementCreated = true;
        }

        if (input.malesSold > 0 && input.malesSaleValue > 0) {
          await tx.sale.create({
            data: {
              date: entryDate,
              type: 'males',
              quantity: input.malesSold,
              unitType: 'unit',
              unitPrice: Math.round((input.malesSaleValue / input.malesSold) * 100) / 100,
              total: input.malesSaleValue,
              buyerName: 'بيع ذكور من التربية',
              paidAmount: input.malesSaleValue,
              paymentStatus: 'paid',
              notes: `بيع تلقائي مسجّل من أسبوع ${input.weekNumber} — دفعة ${batch.batchCode}`,
            },
          });
          saleCreated = true;
        }
      }

      return {
        status: 200 as const,
        log,
        batch: updatedBatch,
        synced: { expensesCreated, feedMovementCreated, saleCreated },
      };
    });

    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result);
  } catch (err) {
    console.error('Error in POST /api/transactions/rearing-log:', err);
    return NextResponse.json({ error: 'تعذر حفظ السجل الأسبوعي ومزامنة الحسابات' }, { status: 500 });
  }
}
