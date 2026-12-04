'use client';

import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Eye, EyeOff, Lock, ShieldCheck, User, UserCheck, AlertCircle } from 'lucide-react';
import { getSafeRedirectPath } from '@/lib/auth-token';

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = getSafeRedirectPath(searchParams.get('next'), '/dashboard');

  const [checking, setChecking] = useState(true);
  const [setupRequired, setSetupRequired] = useState(false);

  const [displayName, setDisplayName] = useState('المدير العام');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function checkStatus() {
      try {
        const res = await fetch('/api/auth/status', { cache: 'no-store' });
        const data = (await res.json()) as {
          authenticated?: boolean;
          setupRequired?: boolean;
        };
        if (!active) return;
        if (data.authenticated) {
          router.replace(nextPath);
          return;
        }
        setSetupRequired(Boolean(data.setupRequired));
      } catch {
        if (active) setError('تعذر الاتصال بالخادم للتحقق من حالة الدخول.');
      } finally {
        if (active) setChecking(false);
      }
    }
    checkStatus();
    return () => {
      active = false;
    };
  }, [nextPath, router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (setupRequired) {
      if (password !== confirmPassword) {
        setError('كلمتا المرور غير متطابقتين.');
        return;
      }
      if (password.length < 8) {
        setError('كلمة المرور يجب أن تكون 8 أحرف على الأقل.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint = setupRequired ? '/api/auth/setup' : '/api/auth/login';
      const payload = setupRequired
        ? { username, displayName, password }
        : { username, password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };

      if (!res.ok) {
        setError(data.error || 'فشل تسجيل الدخول.');
        return;
      }

      window.location.href = nextPath;
    } catch {
      setError('حدث خطأ أثناء الاتصال بالخادم.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 via-slate-800 to-blue-950 p-4" dir="rtl">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="bg-slate-800 text-white px-6 py-6 text-center border-b border-slate-700">
          <div className="text-4xl mb-2">🐔</div>
          <h1 className="text-2xl font-bold tracking-tight">دجاجتي — إدارة المزرعة</h1>
          <p className="text-xs text-slate-300 mt-1">
            {setupRequired
              ? 'الإعداد الأولي: إنشاء حساب المدير الرئيسي'
              : 'الولوج المحمي للوحة الإدارة والبيانات'}
          </p>
        </div>

        <div className="p-6">
          {checking ? (
            <div className="py-10 flex flex-col items-center justify-center gap-3 text-slate-500">
              <div className="w-8 h-8 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin" />
              <span className="text-sm">جاري التحقق من حالة الجلسة...</span>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {setupRequired && (
                <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 leading-relaxed flex items-start gap-2.5">
                  <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold mb-0.5">مرحباً بك! لم يتم إنشاء حساب مدير بعد.</p>
                    <p>أنشئ اسم المستخدم وكلمة المرور الآن لقفل لوحة التحكم وجميع بيانات القاعدة.</p>
                  </div>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-700 font-medium flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {setupRequired && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    الاسم الظاهر
                  </label>
                  <div className="relative">
                    <UserCheck className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="مثال: بلال الوادي"
                      className="w-full pr-10 pl-3 py-2.5 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  اسم المستخدم
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="admin"
                    dir="ltr"
                    className="w-full pr-10 pl-3 py-2.5 border border-slate-300 rounded-xl text-sm text-left focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  كلمة المرور
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={setupRequired ? 8 : 1}
                    autoComplete={setupRequired ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={setupRequired ? '8 أحرف على الأقل' : '••••••••'}
                    dir="ltr"
                    className="w-full pr-10 pl-10 py-2.5 border border-slate-300 rounded-xl text-sm text-left focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute left-3 top-2.5 text-slate-400 hover:text-slate-700"
                    tabIndex={-1}
                    title={showPassword ? 'إخفاء' : 'إظهار'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {setupRequired && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    تأكيد كلمة المرور
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="أعد كتابة كلمة المرور"
                      dir="ltr"
                      className="w-full pr-10 pl-3 py-2.5 border border-slate-300 rounded-xl text-sm text-left focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white rounded-xl font-bold text-sm shadow-md transition"
              >
                {submitting
                  ? 'جاري المعالجة...'
                  : setupRequired
                  ? 'إنشاء حساب المدير والدخول ✓'
                  : 'تسجيل الدخول 🔒'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-900 text-white text-sm">
          جاري التحميل...
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
