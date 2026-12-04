import { NextResponse } from 'next/server';
import { seedPostgres } from '@/lib/seed-postgres';
import { requireApiAuth } from '@/lib/auth-server';

export async function POST(request: Request) {
  const auth = await requireApiAuth(request, { role: 'admin' });
  if (auth instanceof NextResponse) return auth;

  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_PROD_SEED !== 'true') {
    return NextResponse.json(
      { error: 'تم تعطيل التهيئة التلقائية في بيئة الإنتاج لحماية البيانات' },
      { status: 403 }
    );
  }

  await seedPostgres();
  return NextResponse.json({ seeded: true });
}
