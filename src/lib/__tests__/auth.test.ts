import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  getSafeRedirectPath,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifySessionToken,
} from '../auth-token';
import {
  checkLoginRateLimit,
  clearLoginFailures,
  hashPassword,
  recordLoginFailure,
  validateCredentialsInput,
  verifyPassword,
} from '../auth-server';
import { proxy } from '../../proxy';

describe('auth & session protection — نظام المصادقة والجلسات والـ Proxy', () => {
  const prevSecret = process.env.AUTH_SECRET;

  beforeEach(() => {
    process.env.AUTH_SECRET = 'test_secret_key_for_unit_tests_at_least_32_chars_long';
  });

  afterEach(() => {
    if (prevSecret === undefined) {
      delete process.env.AUTH_SECRET;
    } else {
      process.env.AUTH_SECRET = prevSecret;
    }
    vi.restoreAllMocks();
  });

  it('يوقّع رمز الجلسة ويتحقق منه ويرفض الرموز المزورة أو المنتهية', async () => {
    const token = await signSessionToken({
      sub: 1,
      usr: 'admin',
      role: 'admin',
      name: 'المدير العام',
      tv: 1,
    });

    const verified = await verifySessionToken(token);
    expect(verified).not.toBeNull();
    expect(verified?.sub).toBe(1);
    expect(verified?.usr).toBe('admin');
    expect(verified?.role).toBe('admin');
    expect(verified?.tv).toBe(1);

    // تزوير التوقيع أو المحتوى
    const [payloadPart, sigPart] = token.split('.');
    // نعدّل الحرف الأول من التوقيع لضمان تغيير بايت فعلي من HMAC (وليس البتين غير المستخدمين في آخر base64url)
    const tamperedSig = `${sigPart[0] === 'A' ? 'B' : 'A'}${sigPart.slice(1)}`;
    expect(await verifySessionToken(`${payloadPart}.${tamperedSig}`)).toBeNull();
    expect(await verifySessionToken('invalid.token.parts')).toBeNull();

    // رمز منتهي الصلاحية
    const nowSpy = vi.spyOn(Date, 'now');
    nowSpy.mockReturnValue(1_700_000_000_000);
    const shortToken = await signSessionToken(
      { sub: 1, usr: 'admin', role: 'admin', name: 'المدير', tv: 1 },
      60
    );
    nowSpy.mockReturnValue(1_700_000_120_000); // +120s
    expect(await verifySessionToken(shortToken)).toBeNull();
  });

  it('يمنع ثغرة Open Redirect في مسار إعادة التوجيه بعد الدخول', () => {
    expect(getSafeRedirectPath('/production?tab=sales')).toBe('/production?tab=sales');
    expect(getSafeRedirectPath('//evil.com')).toBe('/dashboard');
    expect(getSafeRedirectPath('https://evil.com/phish')).toBe('/dashboard');
    expect(getSafeRedirectPath('/login')).toBe('/dashboard');
    expect(getSafeRedirectPath('/api/backup')).toBe('/dashboard');
    expect(getSafeRedirectPath('\\\\server\\share')).toBe('/dashboard');
  });

  it('يجزّئ كلمات المرور عبر scrypt ويتحقق منها بأمان', () => {
    const hash = hashPassword('StrongPass!2026');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(verifyPassword('StrongPass!2026', hash)).toBe(true);
    expect(verifyPassword('WrongPass!2026', hash)).toBe(false);
    expect(verifyPassword('StrongPass!2026', 'plain-text')).toBe(false);

    expect(validateCredentialsInput('ab', '12345678')).not.toBeNull();
    expect(validateCredentialsInput('admin user', '12345678')).not.toBeNull();
    expect(validateCredentialsInput('admin', '1234567')).not.toBeNull();
    expect(validateCredentialsInput('admin', 'StrongPass123')).toBeNull();
  });

  it('يحظر محاولات الدخول المتكررة مؤقتاً ثم يرفع الحظر عند النجاح', () => {
    const key = 'login:127.0.0.1:admin';
    clearLoginFailures(key);
    for (let i = 0; i < 8; i++) {
      expect(checkLoginRateLimit(key).allowed).toBe(true);
      recordLoginFailure(key);
    }
    const blocked = checkLoginRateLimit(key);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

    clearLoginFailures(key);
    expect(checkLoginRateLimit(key).allowed).toBe(true);
  });

  it('proxy يقفل الصفحات ومسارات /api/db و/api/backup و/api/seed دون جلسة صالحة', async () => {
    // 1. الصفحات المحمية ومستندات التعاونية تعيد التوجيه إلى /login
    const pageRes = await proxy(new NextRequest('http://localhost:3000/dashboard'));
    expect(pageRes.status).toBe(307);
    expect(pageRes.headers.get('location')).toContain('/login?next=%2Fdashboard');

    const docRes = await proxy(
      new NextRequest('http://localhost:3000/documents/cooperative/01-test.html')
    );
    expect(docRes.status).toBe(307);
    expect(docRes.headers.get('location')).toContain('/login?next=');

    // 2. مسارات API الحساسة تعيد 401
    for (const apiPath of ['/api/db?resource=dailyProduction', '/api/backup', '/api/seed']) {
      const apiRes = await proxy(new NextRequest(`http://localhost:3000${apiPath}`));
      expect(apiRes.status).toBe(401);
    }

    // 3. مسارات المصادقة وصفحة /login متاحة بدون جلسة
    const loginPageRes = await proxy(new NextRequest('http://localhost:3000/login'));
    expect(loginPageRes.status).toBe(200);
    const statusApiRes = await proxy(new NextRequest('http://localhost:3000/api/auth/status'));
    expect(statusApiRes.status).toBe(200);

    // 4. وجود جلسة صالحة يسمح بالوصول ويحول /login إلى /dashboard
    const token = await signSessionToken({
      sub: 1,
      usr: 'admin',
      role: 'admin',
      name: 'المدير',
      tv: 1,
    });
    const authedHeaders = { cookie: `${SESSION_COOKIE_NAME}=${token}` };

    const authedApiRes = await proxy(
      new NextRequest('http://localhost:3000/api/db?resource=dailyProduction', {
        headers: authedHeaders,
      })
    );
    expect(authedApiRes.status).toBe(200);

    const authedLoginRes = await proxy(
      new NextRequest('http://localhost:3000/login', { headers: authedHeaders })
    );
    expect(authedLoginRes.status).toBe(307);
    expect(authedLoginRes.headers.get('location')).toMatch(/\/dashboard$/);
  });
});
