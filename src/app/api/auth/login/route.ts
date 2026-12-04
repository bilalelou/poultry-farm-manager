import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  applySessionCookie,
  checkLoginRateLimit,
  clearLoginFailures,
  getClientIp,
  normalizeUsername,
  recordLoginFailure,
  verifyPassword,
} from '@/lib/auth-server';
import { signSessionToken } from '@/lib/auth-token';

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as {
      username?: unknown;
      password?: unknown;
    } | null;

    const rawUsername = typeof body?.username === 'string' ? body.username : '';
    const rawPassword = typeof body?.password === 'string' ? body.password : '';
    const username = normalizeUsername(rawUsername);

    if (!username || !rawPassword) {
      return NextResponse.json(
        { error: 'يرجى إدخال اسم المستخدم وكلمة المرور.' },
        { status: 400 }
      );
    }

    const ip = getClientIp(request);
    const ipUserKey = `login:${ip}:${username}`;
    const ipGlobalKey = `login-ip:${ip}`;

    const userLimit = checkLoginRateLimit(ipUserKey);
    const ipLimit = checkLoginRateLimit(ipGlobalKey);
    if (!userLimit.allowed || !ipLimit.allowed) {
      const waitSec = Math.max(userLimit.retryAfterSeconds, ipLimit.retryAfterSeconds);
      return NextResponse.json(
        {
          error: `تم تجاوز الحد المسموح لمحاولات الدخول. يرجى المحاولة بعد ${Math.ceil(waitSec / 60)} دقيقة.`,
        },
        { status: 429, headers: { 'Retry-After': String(waitSec) } }
      );
    }

    const user = await prisma.user.findUnique({
      where: { username },
      select: {
        id: true,
        username: true,
        displayName: true,
        passwordHash: true,
        role: true,
        tokenVersion: true,
        isActive: true,
      },
    });

    if (!user || !user.isActive || !verifyPassword(rawPassword, user.passwordHash)) {
      recordLoginFailure(ipUserKey);
      recordLoginFailure(ipGlobalKey);
      return NextResponse.json(
        { error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' },
        { status: 401 }
      );
    }

    clearLoginFailures(ipUserKey);
    clearLoginFailures(ipGlobalKey);

    const token = await signSessionToken({
      sub: user.id,
      usr: user.username,
      role: user.role,
      name: user.displayName,
      tv: user.tokenVersion,
    });

    const response = NextResponse.json({
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        role: user.role,
      },
    });
    applySessionCookie(response, token, request);
    return response;
  } catch {
    return NextResponse.json(
      { error: 'تعذر تسجيل الدخول حالياً' },
      { status: 500 }
    );
  }
}
