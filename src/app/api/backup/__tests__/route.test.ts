import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NextResponse } from 'next/server';

const PRISMA_MODELS = [
  'settings',
  'incubatorBatch',
  'rearingBatch',
  'rearingWeeklyLog',
  'dailyProduction',
  'sale',
  'customer',
  'debtPayment',
  'payableDebt',
  'payablePayment',
  'feedMovement',
  'expense',
  'expansionPlan',
  'expansionPlanMonth',
  'alert',
  'flockGroup',
  'flockMovement',
  'investor',
  'valuationItem',
  'cooperativeProfile',
  'cooperativeMember',
  'cooperativeTransaction',
  'cooperativeMeeting',
  'systemLog',
  'vaccinationRecord',
  'chickReservation',
] as const;

type PrismaModelName = (typeof PRISMA_MODELS)[number];

type ModelDelegate = {
  findMany: ReturnType<typeof vi.fn>;
  deleteMany: ReturnType<typeof vi.fn>;
  createMany: ReturnType<typeof vi.fn>;
};

type MockTx = Record<PrismaModelName, ModelDelegate> & {
  $executeRaw: ReturnType<typeof vi.fn>;
};

type MockPrismaClient = Record<PrismaModelName, ModelDelegate> & {
  $transaction: ReturnType<typeof vi.fn>;
};

const { mockPrisma, executedRawSql } = vi.hoisted(() => {
  const rawCalls: string[] = [];
  const delegates = {} as Record<PrismaModelName, ModelDelegate>;
  const names: PrismaModelName[] = [
    'settings',
    'incubatorBatch',
    'rearingBatch',
    'rearingWeeklyLog',
    'dailyProduction',
    'sale',
    'customer',
    'debtPayment',
    'payableDebt',
    'payablePayment',
    'feedMovement',
    'expense',
    'expansionPlan',
    'expansionPlanMonth',
    'alert',
    'flockGroup',
    'flockMovement',
    'investor',
    'valuationItem',
    'cooperativeProfile',
    'cooperativeMember',
    'cooperativeTransaction',
    'cooperativeMeeting',
    'systemLog',
    'vaccinationRecord',
    'chickReservation',
  ];

  for (const name of names) {
    delegates[name] = {
      findMany: vi.fn(async () => []),
      deleteMany: vi.fn(async () => ({ count: 0 })),
      createMany: vi.fn(async () => ({ count: 0 })),
    };
  }

  const txProxy: MockTx = {
    ...delegates,
    $executeRaw: vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
      rawCalls.push(`${strings.join('?')}:${JSON.stringify(values)}`);
      return 1;
    }),
  };

  const client: MockPrismaClient = {
    ...delegates,
    $transaction: vi.fn(async (fn: (tx: MockTx) => Promise<void>) => fn(txProxy)),
  };

  return {
    executedRawSql: rawCalls,
    mockPrisma: client,
  };
});

const authState = vi.hoisted(() => ({
  authenticated: true,
  role: 'admin',
}));

vi.mock('@/lib/prisma', () => ({
  prisma: mockPrisma,
}));

vi.mock('@/lib/auth-server', () => ({
  requireApiAuth: vi.fn(async (_req: Request, opts?: { role?: 'admin' }) => {
    if (!authState.authenticated) {
      return NextResponse.json({ error: 'غير مصرح', code: 'UNAUTHORIZED' }, { status: 401 });
    }
    if (opts?.role && authState.role !== opts.role) {
      return NextResponse.json({ error: 'ممنوع', code: 'FORBIDDEN' }, { status: 403 });
    }
    return {
      id: 1,
      username: 'admin',
      displayName: 'المدير',
      role: authState.role,
      tokenVersion: 1,
    };
  }),
}));

import { GET, POST } from '../route';

describe('/api/backup — التصدير والاستيراد الكامل للنسخة الاحتياطية', () => {
  beforeEach(() => {
    authState.authenticated = true;
    authState.role = 'admin';
    executedRawSql.length = 0;
    for (const model of PRISMA_MODELS) {
      mockPrisma[model].findMany.mockReset();
      mockPrisma[model].findMany.mockResolvedValue([]);
      mockPrisma[model].deleteMany.mockReset();
      mockPrisma[model].deleteMany.mockResolvedValue({ count: 0 });
      mockPrisma[model].createMany.mockReset();
      mockPrisma[model].createMany.mockResolvedValue({ count: 0 });
    }
  });

  it('GET يصدّر جميع الجداول الـ 24 مع نسخة 2.0.0 وتاريخ التصدير', async () => {
    mockPrisma.payableDebt.findMany.mockResolvedValue([{ id: 1, creditorName: 'مورد علف' }]);
    mockPrisma.customer.findMany.mockResolvedValue([{ id: 3, name: 'زبون 1' }]);

    const response = await GET(new Request('http://localhost:3000/api/backup'));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.version).toBe('2.0.0');
    expect(typeof json.exportDate).toBe('string');
    expect(json.payableDebts).toEqual([{ id: 1, creditorName: 'مورد علف' }]);
    expect(json.customers).toEqual([{ id: 3, name: 'زبون 1' }]);

    // التأكد من استدعاء جميع الجداول الـ 24
    for (const model of PRISMA_MODELS) {
      expect(mockPrisma[model].findMany).toHaveBeenCalledTimes(1);
    }
  });

  it('POST يرفض الحمولة غير الصالحة أو غير المدعومة برمز 400 ويرفض الحجم الزائد برمز 413', async () => {
    const req = new Request('http://localhost:3000/api/backup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(null),
    });

    const response = await POST(req);
    expect(response.status).toBe(400);

    const unknownKeyReq = new Request('http://localhost:3000/api/backup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ unknownEvilTable: [{ hack: true }] }),
    });
    const unknownRes = await POST(unknownKeyReq);
    expect(unknownRes.status).toBe(400);

    const oversizeReq = new Request('http://localhost:3000/api/backup', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': String(11 * 1024 * 1024),
      },
      body: '{}',
    });
    const oversizeRes = await POST(oversizeReq);
    expect(oversizeRes.status).toBe(413);

    const badRowReq = new Request('http://localhost:3000/api/backup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        expenses: [{ date: 'bad-date', total: -50 }],
      }),
    });
    const badRowRes = await POST(badRowReq);
    expect(badRowRes.status).toBe(400);
    expect(mockPrisma.expense.deleteMany).not.toHaveBeenCalled();
  });

  it('POST ينفذ الاسترجاع داخل معاملة ذرية وينظف الحقول المتداخلة ويعيد ضبط تسلسل الـ 24 جدولاً', async () => {
    const payload = {
      version: '2.0.0',
      rearingBatches: [
        {
          id: 5,
          batchCode: 'ATK-2611',
          weeklyLogs: [{ id: 99 }],
          createdAt: '2026-11-27T10:00:00.000Z',
        },
      ],
      expansionPlans: [
        {
          id: 2,
          name: 'خطة 12 شهر',
          months: [{ id: 1 }],
          createdAt: 'invalid-date-ignored',
        },
      ],
      payableDebts: [{ id: 8, creditorName: 'مطاحن' }],
    };

    const req = new Request('http://localhost:3000/api/backup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const response = await POST(req);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({ success: true });
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);

    // تم حذف الجداول التابعة أولاً
    expect(mockPrisma.rearingWeeklyLog.deleteMany).toHaveBeenCalled();
    expect(mockPrisma.expansionPlanMonth.deleteMany).toHaveBeenCalled();

    // التحقق من إزالة weeklyLogs وتحويل createdAt الصالح إلى Date
    expect(mockPrisma.rearingBatch.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          id: 5,
          batchCode: 'ATK-2611',
          createdAt: expect.any(Date),
        }),
      ],
    });
    const insertedBatch = mockPrisma.rearingBatch.createMany.mock.calls[0][0].data[0];
    expect('weeklyLogs' in insertedBatch).toBe(false);

    // التحقق من إزالة months وتجاهل createdAt غير الصالح
    const insertedPlan = mockPrisma.expansionPlan.createMany.mock.calls[0][0].data[0];
    expect('months' in insertedPlan).toBe(false);
    expect('createdAt' in insertedPlan).toBe(false);

    // التحقق من إعادة ضبط تسلسل SERIAL لجميع الجداول الـ 26
    expect(executedRawSql).toHaveLength(26);
    expect(executedRawSql.every((sql) => sql.includes('pg_get_serial_sequence'))).toBe(true);
  });

  it('يرفض الطلبات غير المصادق عليها أو غير المخولة بصلاحية المدير', async () => {
    authState.authenticated = false;
    const unauthGet = await GET(new Request('http://localhost:3000/api/backup'));
    expect(unauthGet.status).toBe(401);

    const unauthPost = await POST(
      new Request('http://localhost:3000/api/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
    );
    expect(unauthPost.status).toBe(401);

    authState.authenticated = true;
    authState.role = 'user';
    const forbiddenGet = await GET(new Request('http://localhost:3000/api/backup'));
    expect(forbiddenGet.status).toBe(403);
  });
});
