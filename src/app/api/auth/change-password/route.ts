import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  applySessionCookie,
  hashPassword,
  requireApiAuth,
  verifyPassword,
} from '@/lib/auth-server';
import { signSessionToken } from '@/lib/auth-token';

export async function POST(request: Request) {
  const auth = await requireApiAuth(request);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = (await request.json().catch(() => null)) as {
      currentPassword?: unknown;
      newPassword?: unknown;
    } | null;

    const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';

    if (!currentPassword || !newPassword) {
      return NextResponse.json(
        { error: 'يرجى إدخال كلمة المرور الحالية والجديدة.' },
        { status: 400 }
      );
    }

    if (newPassword.length < 8 || newPassword.length > 128) {
      return NextResponse.json(
        { error: 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل.' },
        { status: 400 }
      );
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: auth.id },
      select: { id: true, passwordHash: true },
    });

    if (!dbUser || !verifyPassword(currentPassword, dbUser.passwordHash)) {
      return NextResponse.json(
        { error: 'كلمة المرور الحالية غير صحيحة.' },
        { status: 401 }
      );
    }

    const updated = await prisma.user.update({
      where: { id: auth.id },
      data: {
        passwordHash: hashPassword(newPassword),
        tokenVersion: { increment: 1 },
      },
      select: {
        id: true,
        username: true,
        displayName: true,
        role: true,
        tokenVersion: true,
      },
    });

    const token = await signSessionToken({
      sub: updated.id,
      usr: updated.username,
      role: updated.role,
      name: updated.displayName,
      tv: updated.tokenVersion,
    });

    const response = NextResponse.json({ success: true });
    applySessionCookie(response, token, request);
    return response;
  } catch {
    return NextResponse.json(
      { error: 'تعذر تحديث كلمة المرور حالياً' },
      { status: 500 }
    );
  }
}
