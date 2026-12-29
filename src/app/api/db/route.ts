import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/auth-server';
import { parsePositiveIntId, validateDbPayload } from '@/lib/validation';

const ADMIN_ONLY_MUTATION_RESOURCES = new Set([
  'settings',
  'investors',
  'valuationItems',
  'cooperativeProfile',
  'cooperativeMembers',
  'cooperativeTransactions',
  'cooperativeMeetings',
]);

async function handleDbError(method: string, resource: string | null, err: unknown) {
  await recordServerError(method, resource, err);
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  if (code === 'P2025') {
    return NextResponse.json({ error: 'السجل المطلوب غير موجود' }, { status: 404 });
  }
  if (code === 'P2002') {
    return NextResponse.json({ error: 'يوجد سجل مسجل مسبقاً بهذه القيمة الفريدة' }, { status: 409 });
  }
  if (code === 'P2003') {
    return NextResponse.json({ error: 'مرجع السجل المرتبط غير موجود' }, { status: 400 });
  }
  return NextResponse.json({ error: 'حدث خطأ داخلي أثناء معالجة الطلب' }, { status: 500 });
}

async function recordServerError(method: string, resource: string | null, err: unknown) {
  if (resource === 'systemLogs') return;
  const errObj = err instanceof Error ? err : null;
  try {
    await prisma.systemLog.create({
      data: {
        timestamp: new Date().toISOString(),
        level: 'error',
        source: 'api',
        page: `/api/db?resource=${resource || 'unknown'} (${method})`,
        message: errObj?.message || String(err || 'Unknown server error'),
        details: errObj?.stack ? errObj.stack.slice(0, 3000) : undefined,
        resolved: false,
      },
    });
  } catch {
    // Ignore logging errors so we never mask the original API response
  }
}

export async function GET(request: Request) {
  const auth = await requireApiAuth(request);
  if (auth instanceof NextResponse) return auth;

  const { searchParams } = new URL(request.url);
  const resource = searchParams.get('resource');

  try {
    switch (resource) {
      case 'settings': {
        let settings = await prisma.settings.findFirst();
        if (!settings) {
          settings = await prisma.settings.create({
            data: {
              incubatorCapacity: 605,
              feedPrices: { starter: 5.5, grower: 5.0, preLayer: 5.0, layer: 5.0 },
              dailyFeedConsumption: { starter: 25, grower: 65, preLayer: 90, layer: 110 },
              sellingPrices: { egg: 2.0, tray: 60, fertilizedEgg: 3.5, chick: 7.0, culledHen: 40, maleBroiler: 30, manure: 15 },
              marketReadyHenPrice: 75,
              targetRates: { fertility: 85, hatch: 80, production: 75, maxMortality: 5 },
              housingDensity: 6,
              incubatorElectricityCost: 60,
              incubatorCleaningCost: 20,
              currency: 'MAD',
              currencySymbol: 'د.م',
            },
          });
        }
        return NextResponse.json(settings);
      }
      case 'incubatorBatches': {
        const items = await prisma.incubatorBatch.findMany({ orderBy: { startDate: 'desc' } });
        return NextResponse.json(items);
      }
      case 'rearingBatches': {
        const items = await prisma.rearingBatch.findMany({
          include: { weeklyLogs: true },
          orderBy: { startDate: 'desc' },
        });
        return NextResponse.json(items);
      }
      case 'rearingWeeklyLogs': {
        const rawBatchId = searchParams.get('rearingBatchId');
        let parsedBatchId: number | undefined;
        if (rawBatchId !== null && rawBatchId !== '') {
          const validId = parsePositiveIntId(rawBatchId);
          if (!validId) {
            return NextResponse.json({ error: 'معرّف الدفعة غير صالح' }, { status: 400 });
          }
          parsedBatchId = validId;
        }
        const items = await prisma.rearingWeeklyLog.findMany({
          where: parsedBatchId ? { rearingBatchId: parsedBatchId } : undefined,
          orderBy: { weekNumber: 'asc' },
        });
        return NextResponse.json(items);
      }
      case 'dailyProduction': {
        const items = await prisma.dailyProduction.findMany({ orderBy: { date: 'desc' } });
        return NextResponse.json(items);
      }
      case 'sales': {
        const items = await prisma.sale.findMany({ orderBy: { date: 'desc' } });
        return NextResponse.json(items);
      }
      case 'expenses': {
        const items = await prisma.expense.findMany({ orderBy: { date: 'desc' } });
        return NextResponse.json(items);
      }
      case 'flockGroups': {
        const items = await prisma.flockGroup.findMany({ orderBy: { createdAt: 'desc' } });
        return NextResponse.json(items);
      }
      case 'investors': {
        const items = await prisma.investor.findMany({ orderBy: { createdAt: 'desc' } });
        return NextResponse.json(items);
      }
      case 'valuationItems': {
        const items = await prisma.valuationItem.findMany({ orderBy: { id: 'asc' } });
        return NextResponse.json(items);
      }
      case 'expansionPlans': {
        const items = await prisma.expansionPlan.findMany({
          include: { months: { orderBy: { month: 'asc' } } },
          orderBy: { createdAt: 'desc' },
        });
        return NextResponse.json(items);
      }
      case 'expansionPlanMonths': {
        const rawPlanId = searchParams.get('planId');
        let parsedPlanId: number | undefined;
        if (rawPlanId !== null && rawPlanId !== '') {
          const validId = parsePositiveIntId(rawPlanId);
          if (!validId) {
            return NextResponse.json({ error: 'معرّف الخطة غير صالح' }, { status: 400 });
          }
          parsedPlanId = validId;
        }
        const items = await prisma.expansionPlanMonth.findMany({
          where: parsedPlanId ? { planId: parsedPlanId } : undefined,
          orderBy: { month: 'asc' },
        });
        return NextResponse.json(items);
      }
      case 'cooperativeProfile': {
        let items = await prisma.cooperativeProfile.findMany({ orderBy: { id: 'asc' } });
        if (items.length === 0) {
          const created = await prisma.cooperativeProfile.create({
            data: {
              name: 'تعاونية مراعي الوادي',
              headquarters: 'دوار الخرابشة الأندلس، عين الشقف، مولاي يعقوب، فاس',
              activity: 'تربية الدواجن، تربية المواشي، إنتاج الأعلاف البديلة وتثمينها، وتسويق المنتوجات الفلاحية',
              shareUnitValue: 100,
              legalReserveRate: 10,
              foundedDate: new Date().toISOString().split('T')[0],
            },
          });
          items = [created];
        }
        return NextResponse.json(items);
      }
      case 'cooperativeMembers': {
        const items = await prisma.cooperativeMember.findMany({ orderBy: { createdAt: 'desc' } });
        return NextResponse.json(items);
      }
      case 'cooperativeTransactions': {
        const items = await prisma.cooperativeTransaction.findMany({ orderBy: { date: 'desc' } });
        return NextResponse.json(items);
      }
      case 'cooperativeMeetings': {
        const items = await prisma.cooperativeMeeting.findMany({ orderBy: { date: 'desc' } });
        return NextResponse.json(items);
      }
      case 'customers': {
        const items = await prisma.customer.findMany({ orderBy: { name: 'asc' } });
        return NextResponse.json(items);
      }
      case 'debtPayments': {
        const items = await prisma.debtPayment.findMany({ orderBy: { date: 'desc' } });
        return NextResponse.json(items);
      }
      case 'payableDebts': {
        const items = await prisma.payableDebt.findMany({ orderBy: { date: 'desc' } });
        return NextResponse.json(items);
      }
      case 'payablePayments': {
        const items = await prisma.payablePayment.findMany({ orderBy: { date: 'desc' } });
        return NextResponse.json(items);
      }
      case 'feedMovements': {
        const items = await prisma.feedMovement.findMany({ orderBy: { date: 'desc' } });
        return NextResponse.json(items);
      }
      case 'systemLogs': {
        const items = await prisma.systemLog.findMany({
          orderBy: { id: 'desc' },
          take: 200,
        });
        return NextResponse.json(items);
      }
      case 'flockMovements': {
        const items = await prisma.flockMovement.findMany({ orderBy: { date: 'desc' } });
        return NextResponse.json(items);
      }
      case 'vaccinationRecords': {
        const items = await prisma.vaccinationRecord.findMany({ orderBy: { date: 'desc' } });
        return NextResponse.json(items);
      }
      case 'alerts': {
        const rawRelatedBatchId = searchParams.get('relatedBatchId');
        let relatedBatchId: number | undefined;
        if (rawRelatedBatchId !== null && rawRelatedBatchId !== '') {
          const validId = parsePositiveIntId(rawRelatedBatchId);
          if (!validId) {
            return NextResponse.json({ error: 'معرّف الدفعة (relatedBatchId) غير صالح' }, { status: 400 });
          }
          relatedBatchId = validId;
        }
        const items = await prisma.alert.findMany({
          where: relatedBatchId ? { relatedBatchId } : undefined,
          orderBy: [{ date: 'desc' }, { id: 'desc' }],
        });
        return NextResponse.json(items);
      }
      case 'chickReservations': {
        const items = await prisma.chickReservation.findMany({
          orderBy: [{ date: 'desc' }, { id: 'desc' }],
        });
        return NextResponse.json(items);
      }
      default:
        return NextResponse.json({ error: 'Unknown resource' }, { status: 400 });
    }
  } catch (err: unknown) {
    return handleDbError('GET', resource, err);
  }
}

export async function POST(request: Request) {
  const { searchParams } = new URL(request.url);
  const resource = searchParams.get('resource');

  const auth = await requireApiAuth(
    request,
    resource && ADMIN_ONLY_MUTATION_RESOURCES.has(resource) ? { role: 'admin' } : undefined
  );
  if (auth instanceof NextResponse) return auth;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: 'صيغة JSON غير صالحة' }, { status: 400 });
  }

  const validated = validateDbPayload(resource, rawBody, 'create');
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: validated.status });
  }
  const body = validated.data as never;

  try {
    switch (validated.resource) {
      case 'settings': {
        const existing = await prisma.settings.findFirst();
        if (existing) {
          const updated = await prisma.settings.update({
            where: { id: existing.id },
            data: body,
          });
          return NextResponse.json(updated);
        } else {
          const created = await prisma.settings.create({ data: body });
          return NextResponse.json(created);
        }
      }
      case 'incubatorBatches': {
        const item = await prisma.incubatorBatch.create({ data: body });
        return NextResponse.json(item);
      }
      case 'rearingBatches': {
        const item = await prisma.rearingBatch.create({ data: body });
        return NextResponse.json(item);
      }
      case 'rearingWeeklyLogs': {
        const item = await prisma.rearingWeeklyLog.create({ data: body });
        return NextResponse.json(item);
      }
      case 'dailyProduction': {
        const prodData = validated.data as { date: string } & Record<string, unknown>;
        const item = await prisma.dailyProduction.upsert({
          where: { date: prodData.date },
          update: prodData as never,
          create: prodData as never,
        });
        return NextResponse.json(item);
      }
      case 'sales': {
        const item = await prisma.sale.create({ data: body });
        return NextResponse.json(item);
      }
      case 'expenses': {
        const item = await prisma.expense.create({ data: body });
        return NextResponse.json(item);
      }
      case 'flockGroups': {
        const item = await prisma.flockGroup.create({ data: body });
        return NextResponse.json(item);
      }
      case 'investors': {
        const item = await prisma.investor.create({ data: body });
        return NextResponse.json(item);
      }
      case 'valuationItems': {
        const item = await prisma.valuationItem.create({ data: body });
        return NextResponse.json(item);
      }
      case 'expansionPlans': {
        const { months, ...planData } = validated.data as {
          months?: unknown[];
        } & Record<string, unknown>;
        const item = await prisma.expansionPlan.create({
          data: {
            ...planData,
            months: Array.isArray(months) ? { create: months as never[] } : undefined,
          } as never,
          include: { months: { orderBy: { month: 'asc' } } },
        });
        return NextResponse.json(item);
      }
      case 'expansionPlanMonths': {
        const item = await prisma.expansionPlanMonth.create({ data: body });
        return NextResponse.json(item);
      }
      case 'cooperativeProfile': {
        const existing = await prisma.cooperativeProfile.findFirst();
        if (existing) {
          const updated = await prisma.cooperativeProfile.update({ where: { id: existing.id }, data: body });
          return NextResponse.json(updated);
        }
        const created = await prisma.cooperativeProfile.create({ data: body });
        return NextResponse.json(created);
      }
      case 'cooperativeMembers': {
        const item = await prisma.cooperativeMember.create({ data: body });
        return NextResponse.json(item);
      }
      case 'cooperativeTransactions': {
        const item = await prisma.cooperativeTransaction.create({ data: body });
        return NextResponse.json(item);
      }
      case 'cooperativeMeetings': {
        const item = await prisma.cooperativeMeeting.create({ data: body });
        return NextResponse.json(item);
      }
      case 'customers': {
        const item = await prisma.customer.create({ data: body });
        return NextResponse.json(item);
      }
      case 'debtPayments': {
        const item = await prisma.debtPayment.create({ data: body });
        return NextResponse.json(item);
      }
      case 'payableDebts': {
        const item = await prisma.payableDebt.create({ data: body });
        return NextResponse.json(item);
      }
      case 'payablePayments': {
        const item = await prisma.payablePayment.create({ data: body });
        return NextResponse.json(item);
      }
      case 'feedMovements': {
        const item = await prisma.feedMovement.create({ data: body });
        return NextResponse.json(item);
      }
      case 'systemLogs': {
        const item = await prisma.systemLog.create({ data: body });
        return NextResponse.json(item);
      }
      case 'flockMovements': {
        const item = await prisma.flockMovement.create({ data: body });
        return NextResponse.json(item);
      }
      case 'vaccinationRecords': {
        const item = await prisma.vaccinationRecord.create({ data: body });
        return NextResponse.json(item);
      }
      case 'alerts': {
        const item = await prisma.alert.create({ data: body });
        return NextResponse.json(item);
      }
      case 'chickReservations': {
        const item = await prisma.chickReservation.create({ data: body });
        return NextResponse.json(item);
      }
      default:
        return NextResponse.json({ error: 'Unknown resource' }, { status: 400 });
    }
  } catch (err: unknown) {
    return handleDbError('POST', resource, err);
  }
}

export async function PUT(request: Request) {
  const { searchParams } = new URL(request.url);
  const resource = searchParams.get('resource');

  const auth = await requireApiAuth(
    request,
    resource && ADMIN_ONLY_MUTATION_RESOURCES.has(resource) ? { role: 'admin' } : undefined
  );
  if (auth instanceof NextResponse) return auth;
  const id = parsePositiveIntId(searchParams.get('id'));
  if (!id) {
    return NextResponse.json({ error: 'معرّف السجل (id) غير صالح' }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: 'صيغة JSON غير صالحة' }, { status: 400 });
  }

  const validated = validateDbPayload(resource, rawBody, 'update');
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: validated.status });
  }
  const cleanData = validated.data as never;

  try {
    switch (validated.resource) {
      case 'settings': {
        const updated = await prisma.settings.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'incubatorBatches': {
        const updated = await prisma.incubatorBatch.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'rearingBatches': {
        const updated = await prisma.rearingBatch.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'rearingWeeklyLogs': {
        const updated = await prisma.rearingWeeklyLog.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'dailyProduction': {
        const updated = await prisma.dailyProduction.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'sales': {
        const updated = await prisma.sale.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'expenses': {
        const updated = await prisma.expense.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'flockGroups': {
        const updated = await prisma.flockGroup.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'investors': {
        const updated = await prisma.investor.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'valuationItems': {
        const updated = await prisma.valuationItem.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'expansionPlans': {
        const { months, ...planData } = validated.data as {
          months?: unknown[];
        } & Record<string, unknown>;
        if (Array.isArray(months)) {
          await prisma.expansionPlanMonth.deleteMany({ where: { planId: id } });
        }
        const updated = await prisma.expansionPlan.update({
          where: { id },
          data: {
            ...planData,
            months: Array.isArray(months) ? { create: months as never[] } : undefined,
          } as never,
          include: { months: { orderBy: { month: 'asc' } } },
        });
        return NextResponse.json(updated);
      }
      case 'expansionPlanMonths': {
        const updated = await prisma.expansionPlanMonth.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'cooperativeProfile': {
        const updated = await prisma.cooperativeProfile.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'cooperativeMembers': {
        const updated = await prisma.cooperativeMember.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'cooperativeTransactions': {
        const updated = await prisma.cooperativeTransaction.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'cooperativeMeetings': {
        const updated = await prisma.cooperativeMeeting.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'customers': {
        const updated = await prisma.customer.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'debtPayments': {
        const updated = await prisma.debtPayment.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'payableDebts': {
        const updated = await prisma.payableDebt.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'payablePayments': {
        const updated = await prisma.payablePayment.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'feedMovements': {
        const updated = await prisma.feedMovement.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'systemLogs': {
        const updated = await prisma.systemLog.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'flockMovements': {
        const updated = await prisma.flockMovement.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'vaccinationRecords': {
        const updated = await prisma.vaccinationRecord.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'alerts': {
        const updated = await prisma.alert.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      case 'chickReservations': {
        const updated = await prisma.chickReservation.update({ where: { id }, data: cleanData });
        return NextResponse.json(updated);
      }
      default:
        return NextResponse.json({ error: 'Unknown resource' }, { status: 400 });
    }
  } catch (err: unknown) {
    return handleDbError('PUT', resource, err);
  }
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const resource = searchParams.get('resource');
  const clearAll = searchParams.get('clear') === 'true';

  const auth = await requireApiAuth(
    request,
    clearAll || (resource && ADMIN_ONLY_MUTATION_RESOURCES.has(resource))
      ? { role: 'admin' }
      : undefined
  );
  if (auth instanceof NextResponse) return auth;

  if (!clearAll) {
    const rawId = searchParams.get('id');
    const validId = parsePositiveIntId(rawId);
    if (!validId) {
      // دعم الحذف المجمّع الآمن عبر المفاتيح الأجنبية المعتمدة (where(key).equals(val).delete())
      if (resource === 'rearingWeeklyLogs' && searchParams.has('rearingBatchId')) {
        const batchId = parsePositiveIntId(searchParams.get('rearingBatchId'));
        if (!batchId) return NextResponse.json({ error: 'معرّف الدفعة (rearingBatchId) غير صالح' }, { status: 400 });
        try {
          const result = await prisma.rearingWeeklyLog.deleteMany({ where: { rearingBatchId: batchId } });
          return NextResponse.json({ success: true, count: result.count });
        } catch (err: unknown) {
          return handleDbError('DELETE', resource, err);
        }
      }
      if (resource === 'expansionPlanMonths' && searchParams.has('planId')) {
        const planId = parsePositiveIntId(searchParams.get('planId'));
        if (!planId) return NextResponse.json({ error: 'معرّف الخطة (planId) غير صالح' }, { status: 400 });
        try {
          const result = await prisma.expansionPlanMonth.deleteMany({ where: { planId } });
          return NextResponse.json({ success: true, count: result.count });
        } catch (err: unknown) {
          return handleDbError('DELETE', resource, err);
        }
      }
      if (resource === 'payablePayments' && searchParams.has('debtId')) {
        const debtId = parsePositiveIntId(searchParams.get('debtId'));
        if (!debtId) return NextResponse.json({ error: 'معرّف الدين (debtId) غير صالح' }, { status: 400 });
        try {
          const result = await prisma.payablePayment.deleteMany({ where: { debtId } });
          return NextResponse.json({ success: true, count: result.count });
        } catch (err: unknown) {
          return handleDbError('DELETE', resource, err);
        }
      }
      if (resource === 'debtPayments' && searchParams.has('saleId')) {
        const saleId = parsePositiveIntId(searchParams.get('saleId'));
        if (!saleId) return NextResponse.json({ error: 'معرّف البيع (saleId) غير صالح' }, { status: 400 });
        try {
          const result = await prisma.debtPayment.deleteMany({ where: { saleId } });
          return NextResponse.json({ success: true, count: result.count });
        } catch (err: unknown) {
          return handleDbError('DELETE', resource, err);
        }
      }
      if (resource === 'alerts' && searchParams.has('relatedBatchId')) {
        const relatedBatchId = parsePositiveIntId(searchParams.get('relatedBatchId'));
        if (!relatedBatchId) return NextResponse.json({ error: 'معرّف الدفعة (relatedBatchId) غير صالح' }, { status: 400 });
        try {
          const result = await prisma.alert.deleteMany({ where: { relatedBatchId } });
          return NextResponse.json({ success: true, count: result.count });
        } catch (err: unknown) {
          return handleDbError('DELETE', resource, err);
        }
      }
      return NextResponse.json({ error: 'معرّف السجل (id) غير صالح' }, { status: 400 });
    }
  }
  const id = parsePositiveIntId(searchParams.get('id')) || 0;

  try {
    if (clearAll) {
      switch (resource) {
        case 'settings': await prisma.settings.deleteMany({}); break;
        case 'incubatorBatches': await prisma.incubatorBatch.deleteMany({}); break;
        case 'rearingBatches':
          await prisma.rearingWeeklyLog.deleteMany({});
          await prisma.rearingBatch.deleteMany({});
          break;
        case 'rearingWeeklyLogs': await prisma.rearingWeeklyLog.deleteMany({}); break;
        case 'dailyProduction': await prisma.dailyProduction.deleteMany({}); break;
        case 'sales': await prisma.sale.deleteMany({}); break;
        case 'expenses': await prisma.expense.deleteMany({}); break;
        case 'flockGroups': await prisma.flockGroup.deleteMany({}); break;
        case 'investors': await prisma.investor.deleteMany({}); break;
        case 'valuationItems': await prisma.valuationItem.deleteMany({}); break;
        case 'expansionPlans':
          await prisma.expansionPlanMonth.deleteMany({});
          await prisma.expansionPlan.deleteMany({});
          break;
        case 'expansionPlanMonths': await prisma.expansionPlanMonth.deleteMany({}); break;
        case 'cooperativeProfile': await prisma.cooperativeProfile.deleteMany({}); break;
        case 'cooperativeMembers': await prisma.cooperativeMember.deleteMany({}); break;
        case 'cooperativeTransactions': await prisma.cooperativeTransaction.deleteMany({}); break;
        case 'cooperativeMeetings': await prisma.cooperativeMeeting.deleteMany({}); break;
        case 'customers': await prisma.customer.deleteMany({}); break;
        case 'debtPayments': await prisma.debtPayment.deleteMany({}); break;
        case 'payableDebts':
          await prisma.payablePayment.deleteMany({});
          await prisma.payableDebt.deleteMany({});
          break;
        case 'payablePayments': await prisma.payablePayment.deleteMany({}); break;
        case 'feedMovements': await prisma.feedMovement.deleteMany({}); break;
        case 'systemLogs': await prisma.systemLog.deleteMany({}); break;
        case 'flockMovements': await prisma.flockMovement.deleteMany({}); break;
        case 'vaccinationRecords': await prisma.vaccinationRecord.deleteMany({}); break;
        case 'alerts': await prisma.alert.deleteMany({}); break;
        case 'chickReservations': await prisma.chickReservation.deleteMany({}); break;
        default:
          return NextResponse.json({ error: 'Unknown resource' }, { status: 400 });
      }
      return NextResponse.json({ success: true, cleared: true });
    }

    switch (resource) {
      case 'incubatorBatches': {
        await prisma.incubatorBatch.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'rearingBatches': {
        await prisma.rearingWeeklyLog.deleteMany({ where: { rearingBatchId: id } });
        await prisma.rearingBatch.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'rearingWeeklyLogs': {
        await prisma.rearingWeeklyLog.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'dailyProduction': {
        await prisma.dailyProduction.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'sales': {
        await prisma.sale.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'expenses': {
        await prisma.expense.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'flockGroups': {
        await prisma.flockGroup.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'investors': {
        await prisma.investor.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'valuationItems': {
        await prisma.valuationItem.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'expansionPlans': {
        await prisma.expansionPlanMonth.deleteMany({ where: { planId: id } });
        await prisma.expansionPlan.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'expansionPlanMonths': {
        await prisma.expansionPlanMonth.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'cooperativeMembers': {
        await prisma.cooperativeMember.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'cooperativeTransactions': {
        await prisma.cooperativeTransaction.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'cooperativeMeetings': {
        await prisma.cooperativeMeeting.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'customers': {
        await prisma.customer.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'debtPayments': {
        await prisma.debtPayment.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'payableDebts': {
        await prisma.payablePayment.deleteMany({ where: { debtId: id } });
        await prisma.payableDebt.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'payablePayments': {
        await prisma.payablePayment.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'feedMovements': {
        await prisma.feedMovement.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'systemLogs': {
        await prisma.systemLog.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'flockMovements': {
        await prisma.flockMovement.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'vaccinationRecords': {
        await prisma.vaccinationRecord.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'alerts': {
        await prisma.alert.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      case 'chickReservations': {
        await prisma.chickReservation.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      default:
        return NextResponse.json({ error: 'Unknown resource' }, { status: 400 });
    }
  } catch (err: unknown) {
    return handleDbError('DELETE', resource, err);
  }
}
