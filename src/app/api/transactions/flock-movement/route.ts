import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/auth-server';

const flockMovementTxSchema = z.object({
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'صيغة التاريخ يجب أن تكون YYYY-MM-DD'),
  flockGroupId: z.number().int().positive(),
  targetGroupId: z.number().int().positive().nullish(),
  movementType: z.enum(['transfer', 'addition', 'mortality', 'sale', 'culling']),
  fromLocation: z.string().max(200).optional(),
  toLocation: z.string().max(200).optional(),
  malesCount: z.number().int().min(0),
  femalesCount: z.number().int().min(0),
  reason: z.string().max(500).optional(),
  notes: z.string().max(2000).optional(),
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

  const parsed = flockMovementTxSchema.safeParse(rawBody);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return NextResponse.json(
      { error: `بيانات غير صالحة (${first?.message || 'خطأ في التحقق'})` },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const total = input.malesCount + input.femalesCount;
  if (total <= 0) {
    return NextResponse.json({ error: 'يجب إدخال عدد طيور أكبر من صفر' }, { status: 400 });
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const srcGroup = await tx.flockGroup.findUnique({ where: { id: input.flockGroupId } });
      if (!srcGroup) {
        return { error: 'المجموعة المصدر غير موجودة', status: 404 as const };
      }

      if (input.movementType !== 'addition') {
        if (input.malesCount > srcGroup.malesCount || input.femalesCount > srcGroup.femalesCount) {
          return {
            error: `العدد المطلوب (${input.malesCount} ذكور، ${input.femalesCount} إناث) يتجاوز المتوفر في "${srcGroup.name}" (${srcGroup.malesCount} ذكور، ${srcGroup.femalesCount} إناث).`,
            status: 400 as const,
          };
        }
      }

      const targetGroup =
        input.movementType === 'transfer' && input.targetGroupId && input.targetGroupId !== srcGroup.id
          ? await tx.flockGroup.findUnique({ where: { id: input.targetGroupId } })
          : null;

      if (input.movementType === 'transfer' && input.targetGroupId && input.targetGroupId !== srcGroup.id && !targetGroup) {
        return { error: 'المجموعة الهدف غير موجودة', status: 404 as const };
      }

      if (input.movementType === 'addition') {
        const nextMales = srcGroup.malesCount + input.malesCount;
        const nextFemales = srcGroup.femalesCount + input.femalesCount;
        await tx.flockGroup.update({
          where: { id: srcGroup.id },
          data: { malesCount: nextMales, femalesCount: nextFemales, headCount: nextMales + nextFemales },
        });
      } else if (input.movementType === 'transfer') {
        if (targetGroup) {
          const srcMales = srcGroup.malesCount - input.malesCount;
          const srcFemales = srcGroup.femalesCount - input.femalesCount;
          await tx.flockGroup.update({
            where: { id: srcGroup.id },
            data: { malesCount: srcMales, femalesCount: srcFemales, headCount: srcMales + srcFemales },
          });
          const dstMales = targetGroup.malesCount + input.malesCount;
          const dstFemales = targetGroup.femalesCount + input.femalesCount;
          await tx.flockGroup.update({
            where: { id: targetGroup.id },
            data: { malesCount: dstMales, femalesCount: dstFemales, headCount: dstMales + dstFemales },
          });
        } else if ((input.toLocation || '').trim() && total >= srcGroup.headCount) {
          await tx.flockGroup.update({
            where: { id: srcGroup.id },
            data: { housing: input.toLocation!.trim() },
          });
        } else if ((input.toLocation || '').trim()) {
          const srcMales = srcGroup.malesCount - input.malesCount;
          const srcFemales = srcGroup.femalesCount - input.femalesCount;
          await tx.flockGroup.update({
            where: { id: srcGroup.id },
            data: { malesCount: srcMales, femalesCount: srcFemales, headCount: srcMales + srcFemales },
          });
        }
      } else {
        // mortality | sale | culling
        const srcMales = srcGroup.malesCount - input.malesCount;
        const srcFemales = srcGroup.femalesCount - input.femalesCount;
        await tx.flockGroup.update({
          where: { id: srcGroup.id },
          data: { malesCount: srcMales, femalesCount: srcFemales, headCount: srcMales + srcFemales },
        });
      }

      const movement = await tx.flockMovement.create({
        data: {
          date: input.date,
          flockGroupId: srcGroup.id,
          flockName: srcGroup.name,
          movementType: input.movementType,
          fromLocation: input.fromLocation || srcGroup.housing || srcGroup.name,
          toLocation: targetGroup
            ? `${targetGroup.name}${targetGroup.housing ? ` (${targetGroup.housing})` : ''}`
            : input.toLocation || undefined,
          malesCount: input.malesCount,
          femalesCount: input.femalesCount,
          totalCount: total,
          reason: input.reason || undefined,
          notes: input.notes || undefined,
        },
      });

      return { status: 200 as const, movement };
    });

    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result);
  } catch (err) {
    console.error('Error in POST /api/transactions/flock-movement:', err);
    return NextResponse.json({ error: 'تعذر تنفيذ حركة القطيع بشكل ذري' }, { status: 500 });
  }
}
