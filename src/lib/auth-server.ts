// ============================================================
// خدمات المصادقة الخادمية: تجزئة كلمات المرور، حماية المحاولات، والتحقق في المسارات
// ============================================================

import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  verifySessionToken,
} from '@/lib/auth-token';

export interface AuthenticatedUser {
  id: number;
  username: string;
  displayName: string;
  role: string;
  tokenVersion: number;
}

const SCRYPT_KEY_LENGTH = 64;
const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 دقيقة
const MAX_FAILED_ATTEMPTS = 8;

interface AttemptRecord {
  count: number;
  resetAt: number;
}

const loginAttempts = new Map<string, AttemptRecord>();

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateCredentialsInput(username: string, password: string): string | null {
  const cleanUser = normalizeUsername(username);
  if (cleanUser.length < 3 || cleanUser.length > 40) {
    return 'اسم المستخدم يجب أن يتراوح بين 3 و 40 حرفاً.';
  }
  if (/\s/.test(cleanUser)) {
    return 'اسم المستخدم لا يجب أن يحتوي على مسافات.';
  }
  if (password.length < 8 || password.length > 128) {
    return 'كلمة المرور يجب أن تتكون من 8 أحرف على الأقل (وألا تتجاوز 128 حرفاً).';
  }
  return null;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, SCRYPT_KEY_LENGTH, {
    N: 16384,
    r: 8,
    p: 1,
  }).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  try {
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const actualBuf = scryptSync(password, salt, expectedBuf.length, {
      N: 16384,
      r: 8,
      p: 1,
    });
    if (actualBuf.length !== expectedBuf.length) return false;
    return timingSafeEqual(actualBuf, expectedBuf);
  } catch {
    return false;
  }
}

export function getClientIp(request: Request): string {
  // تفضيل X-Real-IP الصادر من البروكسي، ثم آخر عنوان في X-Forwarded-For لمنع تزوير أول قيمة من العميل
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const parts = forwardedFor
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return 'unknown';
}

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function verifySameOrigin(request: Request): boolean {
  if (!STATE_CHANGING_METHODS.has(request.method.toUpperCase())) return true;
  const origin = request.headers.get('origin');
  if (!origin) return true; // يسمح بطلبات الخادم والاختبارات التي لا ترسل Origin
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = (
      request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
      request.headers.get('host') ||
      new URL(request.url).host
    ).toLowerCase();
    return originHost === expectedHost;
  } catch {
    return false;
  }
}

function pruneExpiredAttempts(now: number) {
  if (loginAttempts.size <= 500) return;
  for (const [key, rec] of loginAttempts.entries()) {
    if (rec.resetAt <= now) loginAttempts.delete(key);
  }
}

export function checkLoginRateLimit(key: string): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  pruneExpiredAttempts(now);
  const rec = loginAttempts.get(key);
  if (!rec) return { allowed: true, retryAfterSeconds: 0 };
  if (rec.resetAt <= now) {
    loginAttempts.delete(key);
    return { allowed: true, retryAfterSeconds: 0 };
  }
  if (rec.count >= MAX_FAILED_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((rec.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

export function recordLoginFailure(key: string): void {
  const now = Date.now();
  const existing = loginAttempts.get(key);
  if (!existing || existing.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    existing.count += 1;
  }
}

export function clearLoginFailures(key: string): void {
  loginAttempts.delete(key);
}

export function isSecureRequest(request?: Request): boolean {
  if (process.env.COOKIE_SECURE === 'true') return true;
  if (!request) return false;
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  if (forwardedProto) return forwardedProto === 'https';
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function applySessionCookie(
  response: NextResponse,
  token: string,
  request?: Request
): void {
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(request),
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookie(response: NextResponse, request?: Request): void {
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(request),
    path: '/',
    maxAge: 0,
  });
}

function readCookieFromRequestHeader(request: Request, cookieName: string): string | null {
  const cookieHeader = request.headers.get('cookie');
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (name === cookieName) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export async function getAuthenticatedUser(request?: Request): Promise<AuthenticatedUser | null> {
  let rawToken: string | null | undefined;
  if (request) {
    rawToken = readCookieFromRequestHeader(request, SESSION_COOKIE_NAME);
  } else {
    try {
      const store = await cookies();
      rawToken = store.get(SESSION_COOKIE_NAME)?.value;
    } catch {
      return null;
    }
  }

  const payload = await verifySessionToken(rawToken);
  if (!payload) return null;

  try {
    const dbUser = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        username: true,
        displayName: true,
        role: true,
        tokenVersion: true,
        isActive: true,
      },
    });
    if (!dbUser || !dbUser.isActive || dbUser.tokenVersion !== payload.tv) {
      return null;
    }
    return {
      id: dbUser.id,
      username: dbUser.username,
      displayName: dbUser.displayName,
      role: dbUser.role,
      tokenVersion: dbUser.tokenVersion,
    };
  } catch {
    return null;
  }
}

export async function requireApiAuth(
  request: Request,
  options?: { role?: 'admin' }
): Promise<AuthenticatedUser | NextResponse> {
  if (!verifySameOrigin(request)) {
    return NextResponse.json(
      { error: 'تم رفض الطلب لحماية CSRF (مصدر غير متطابق)', code: 'CSRF_REJECTED' },
      { status: 403 }
    );
  }
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json(
      { error: 'غير مصرح — يرجى تسجيل الدخول أولاً', code: 'UNAUTHORIZED' },
      { status: 401 }
    );
  }
  if (options?.role && user.role !== options.role) {
    return NextResponse.json(
      { error: 'ممنوع — هذا الإجراء يتطلب صلاحية المدير', code: 'FORBIDDEN' },
      { status: 403 }
    );
  }
  return user;
}
