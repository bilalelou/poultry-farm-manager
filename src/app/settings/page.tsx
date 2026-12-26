'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import AppShell from '@/components/AppShell';
import { Card, LoadingSpinner, ConfirmDialog, ToastBanner } from '@/components/ui';
import { db, getSettings, updateSettings, DEFAULT_SETTINGS } from '@/lib/db';
import { useActionToast } from '@/lib/use-action-toast';
import type { Settings } from '@/lib/types';
import { Settings as SettingsIcon, Download, Upload, RotateCcw, Check, RefreshCw, Shield } from 'lucide-react';

export default function SettingsPage() {
  const router = useRouter();
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState(false);
  const [showReset, setShowReset] = useState(false);
  const [showLoadRealConfirm, setShowLoadRealConfirm] = useState(false);
  const [importStatus, setImportStatus] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordStatus, setPasswordStatus] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const { toast, busy, dismissToast, runAction } = useActionToast();

  async function handleChangePassword() {
    setPasswordStatus('');
    if (!currentPassword || !newPassword) {
      setPasswordStatus('❌ يرجى إدخال كلمة المرور الحالية والجديدة.');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordStatus('❌ كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordStatus('❌ كلمتا المرور الجديدتان غير متطابقتين.');
      return;
    }
    setUpdatingPassword(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setPasswordStatus(`❌ ${data.error || 'تعذر تغيير كلمة المرور'}`);
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordStatus('✅ تم تغيير كلمة المرور وتجديد جلسة الأمان بنجاح.');
    } catch {
      setPasswordStatus('❌ تعذر الاتصال بالخادم.');
    } finally {
      setUpdatingPassword(false);
    }
  }

  useEffect(() => {
    getSettings()
      .then(s => setSettings(s))
      .catch(err => console.error('Error loading settings:', err))
      .finally(() => setLoading(false));
  }, []);

  async function save() {
    const { id: _ignoredId, ...rest } = settings;
    void _ignoredId;
    const ok = await runAction(
      () => updateSettings(rest),
      { successMessage: 'تم حفظ الإعدادات بنجاح', errorMessage: 'تعذر حفظ الإعدادات' }
    );
    if (ok) {
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    }
  }

  async function resetDefaults() {
    const ok = await runAction(
      async () => {
        if (settings.id) {
          await db.settings.update(settings.id, DEFAULT_SETTINGS);
          setSettings({ ...DEFAULT_SETTINGS, id: settings.id });
        }
      },
      { successMessage: 'تمت استعادة الإعدادات الافتراضية', errorMessage: 'تعذر إعادة تعيين الإعدادات' }
    );
    if (ok) setShowReset(false);
  }

  async function loadRealData() {
    const ok = await runAction(
      async () => {
        // تنفيذ التهيئة عبر الخادم فقط لاحترام قفل الإنتاج ALLOW_PROD_SEED وصلاحية المدير
        const res = await fetch('/api/seed', { method: 'POST' });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData?.error || 'تعذر إعادة تحميل البيانات الافتراضية');
        }
        const s = await getSettings();
        setSettings(s);
      },
      { errorMessage: 'تعذر إعادة تحميل البيانات الافتراضية (معطّلة في الإنتاج لحماية بياناتك)' }
    );
    if (ok) {
      setImportStatus('✅ تم تصفير البيانات وتحميل بيانات مشروعك الحقيقية بنجاح!');
      setTimeout(() => {
        setImportStatus('');
        router.push('/dashboard');
      }, 1500);
    }
  }

  async function exportBackup() {
    try {
      const res = await fetch('/api/backup');
      if (!res.ok) throw new Error('فشل التصدير');
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `poultry-backup-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setImportStatus('✅ تم تصدير نسخة احتياطية كاملة (جميع الجداول الـ 24)');
      setTimeout(() => setImportStatus(''), 5000);
    } catch {
      setImportStatus('❌ خطأ أثناء تصدير النسخة الاحتياطية');
      setTimeout(() => setImportStatus(''), 5000);
    }
  }

  async function importBackup(file: File) {
    try {
      const text = await file.text();
      const data = JSON.parse(text);

      const res = await fetch('/api/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody?.error || 'فشل الاستيراد');
      }

      const s = await getSettings();
      setSettings(s);
      setImportStatus('✅ تم استيراد جميع البيانات بنجاح ومزامنة قاعدة البيانات!');
      setTimeout(() => setImportStatus(''), 5000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطأ في استيراد الملف';
      setImportStatus(`❌ خطأ في استيراد الملف: ${msg}`);
      setTimeout(() => setImportStatus(''), 6000);
    }
  }

  if (loading) return <AppShell><LoadingSpinner /></AppShell>;

  const inputClass = "w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none";
  const labelClass = "block text-sm font-medium text-slate-700 mb-1";

  return (
    <AppShell>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <SettingsIcon className="w-6 h-6 text-blue-600" />
          الإعدادات والفرضيات
        </h1>
        {saved && (
          <div className="flex items-center gap-2 px-4 py-2 bg-emerald-100 text-emerald-700 rounded-xl text-sm font-medium">
            <Check className="w-4 h-4" />
            تم الحفظ بنجاح
          </div>
        )}
      </div>

      <div className="space-y-6 max-w-4xl">
        {/* الفقاسة */}
        <Card className="p-5">
          <h3 className="font-bold text-slate-800 mb-4">🥚 الفقاسة</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>سعة الفقاسة (بيضة)</label>
              <input type="number" value={settings.incubatorCapacity} onChange={e => setSettings(p => ({ ...p, incubatorCapacity: +e.target.value }))} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>تكلفة الكهرباء / دورة</label>
              <input type="number" value={settings.incubatorElectricityCost} onChange={e => setSettings(p => ({ ...p, incubatorElectricityCost: +e.target.value }))} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>تكلفة التنظيف / دورة</label>
              <input type="number" value={settings.incubatorCleaningCost} onChange={e => setSettings(p => ({ ...p, incubatorCleaningCost: +e.target.value }))} className={inputClass} />
            </div>
          </div>
        </Card>

        {/* أسعار الأعلاف */}
        <Card className="p-5">
          <h3 className="font-bold text-slate-800 mb-4">🌾 أسعار الأعلاف (درهم/كغ)</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <label className={labelClass}>بادي (أسبوع 1-6)</label>
              <input type="number" step="0.1" value={settings.feedPrices.starter} onChange={e => setSettings(p => ({ ...p, feedPrices: { ...p.feedPrices, starter: +e.target.value } }))} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>نامي (أسبوع 7-18)</label>
              <input type="number" step="0.1" value={settings.feedPrices.grower} onChange={e => setSettings(p => ({ ...p, feedPrices: { ...p.feedPrices, grower: +e.target.value } }))} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>ما قبل البيض (19-20)</label>
              <input type="number" step="0.1" value={settings.feedPrices.preLayer} onChange={e => setSettings(p => ({ ...p, feedPrices: { ...p.feedPrices, preLayer: +e.target.value } }))} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>بياض</label>
              <input type="number" step="0.1" value={settings.feedPrices.layer} onChange={e => setSettings(p => ({ ...p, feedPrices: { ...p.feedPrices, layer: +e.target.value } }))} className={inputClass} />
            </div>
          </div>
        </Card>

        {/* استهلاك العلف */}
        <Card className="p-5">
          <h3 className="font-bold text-slate-800 mb-4">📊 استهلاك العلف اليومي (غرام/دجاجة)</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <label className={labelClass}>بادي</label>
              <input type="number" value={settings.dailyFeedConsumption.starter} onChange={e => setSettings(p => ({ ...p, dailyFeedConsumption: { ...p.dailyFeedConsumption, starter: +e.target.value } }))} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>نامي</label>
              <input type="number" value={settings.dailyFeedConsumption.grower} onChange={e => setSettings(p => ({ ...p, dailyFeedConsumption: { ...p.dailyFeedConsumption, grower: +e.target.value } }))} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>ما قبل البيض</label>
              <input type="number" value={settings.dailyFeedConsumption.preLayer} onChange={e => setSettings(p => ({ ...p, dailyFeedConsumption: { ...p.dailyFeedConsumption, preLayer: +e.target.value } }))} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>بياض</label>
              <input type="number" value={settings.dailyFeedConsumption.layer} onChange={e => setSettings(p => ({ ...p, dailyFeedConsumption: { ...p.dailyFeedConsumption, layer: +e.target.value } }))} className={inputClass} />
            </div>
          </div>
        </Card>

        {/* أسعار البيع */}
        <Card className="p-5">
          <h3 className="font-bold text-slate-800 mb-4">💰 أسعار البيع ({settings.currencySymbol})</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div><label className={labelClass}>البيضة</label><input type="number" step="0.1" value={settings.sellingPrices.egg} onChange={e => setSettings(p => ({ ...p, sellingPrices: { ...p.sellingPrices, egg: +e.target.value } }))} className={inputClass} /></div>
            <div><label className={labelClass}>الصينية (30)</label><input type="number" step="0.1" value={settings.sellingPrices.tray} onChange={e => setSettings(p => ({ ...p, sellingPrices: { ...p.sellingPrices, tray: +e.target.value } }))} className={inputClass} /></div>
            <div><label className={labelClass}>بيض مخصب</label><input type="number" step="0.1" value={settings.sellingPrices.fertilizedEgg} onChange={e => setSettings(p => ({ ...p, sellingPrices: { ...p.sellingPrices, fertilizedEgg: +e.target.value } }))} className={inputClass} /></div>
            <div><label className={labelClass}>كتكوت</label><input type="number" step="0.1" value={settings.sellingPrices.chick} onChange={e => setSettings(p => ({ ...p, sellingPrices: { ...p.sellingPrices, chick: +e.target.value } }))} className={inputClass} /></div>
            <div><label className={labelClass}>دجاجة مستبعدة</label><input type="number" step="0.1" value={settings.sellingPrices.culledHen} onChange={e => setSettings(p => ({ ...p, sellingPrices: { ...p.sellingPrices, culledHen: +e.target.value } }))} className={inputClass} /></div>
            <div><label className={labelClass}>ذكر</label><input type="number" step="0.1" value={settings.sellingPrices.maleBroiler} onChange={e => setSettings(p => ({ ...p, sellingPrices: { ...p.sellingPrices, maleBroiler: +e.target.value } }))} className={inputClass} /></div>
            <div><label className={labelClass}>سماد (كيس)</label><input type="number" step="0.1" value={settings.sellingPrices.manure} onChange={e => setSettings(p => ({ ...p, sellingPrices: { ...p.sellingPrices, manure: +e.target.value } }))} className={inputClass} /></div>
            <div><label className={labelClass}>سعر السوق (جاهزة)</label><input type="number" step="0.1" value={settings.marketReadyHenPrice} onChange={e => setSettings(p => ({ ...p, marketReadyHenPrice: +e.target.value }))} className={inputClass} /></div>
          </div>
        </Card>

        {/* الأهداف */}
        <Card className="p-5">
          <h3 className="font-bold text-slate-800 mb-4">🎯 نسب الأهداف المعيارية (%)</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div><label className={labelClass}>نسبة الإخصاب</label><input type="number" value={settings.targetRates.fertility} onChange={e => setSettings(p => ({ ...p, targetRates: { ...p.targetRates, fertility: +e.target.value } }))} className={inputClass} /></div>
            <div><label className={labelClass}>نسبة الفقس</label><input type="number" value={settings.targetRates.hatch} onChange={e => setSettings(p => ({ ...p, targetRates: { ...p.targetRates, hatch: +e.target.value } }))} className={inputClass} /></div>
            <div><label className={labelClass}>نسبة الإنتاج</label><input type="number" value={settings.targetRates.production} onChange={e => setSettings(p => ({ ...p, targetRates: { ...p.targetRates, production: +e.target.value } }))} className={inputClass} /></div>
            <div><label className={labelClass}>الحد الأقصى للنفوق</label><input type="number" value={settings.targetRates.maxMortality} onChange={e => setSettings(p => ({ ...p, targetRates: { ...p.targetRates, maxMortality: +e.target.value } }))} className={inputClass} /></div>
          </div>
        </Card>

        {/* التربية والعملة */}
        <Card className="p-5">
          <h3 className="font-bold text-slate-800 mb-4">🏠 التربية والعملة</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div><label className={labelClass}>كثافة التربية (دجاجة/م²)</label><input type="number" step="0.1" value={settings.housingDensity} onChange={e => setSettings(p => ({ ...p, housingDensity: +e.target.value }))} className={inputClass} /></div>
            <div><label className={labelClass}>العملة</label><input type="text" value={settings.currency} onChange={e => setSettings(p => ({ ...p, currency: e.target.value }))} className={inputClass} /></div>
            <div><label className={labelClass}>رمز العملة</label><input type="text" value={settings.currencySymbol} onChange={e => setSettings(p => ({ ...p, currencySymbol: e.target.value }))} className={inputClass} /></div>
          </div>
        </Card>

        {/* Save Button */}
        <button onClick={save} className="w-full py-3 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 transition text-lg">
          💾 حفظ الإعدادات
        </button>

        {/* Data Management */}
        <Card className="p-5">
          <h3 className="font-bold text-slate-800 mb-4">📦 إدارة البيانات</h3>
          <div className="flex flex-wrap gap-3">
            <button onClick={() => setShowLoadRealConfirm(true)} className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700 transition">
              <RefreshCw className="w-5 h-5" />
              تطبيق بيانات المزرعة الحقيقية
            </button>
            <button onClick={exportBackup} className="flex items-center gap-2 px-5 py-2.5 bg-emerald-600 text-white rounded-xl font-medium hover:bg-emerald-700 transition">
              <Download className="w-5 h-5" />
              تصدير نسخة احتياطية (JSON)
            </button>
            <label className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700 transition cursor-pointer">
              <Upload className="w-5 h-5" />
              استيراد نسخة
              <input type="file" accept=".json" className="hidden" onChange={e => { if (e.target.files?.[0]) importBackup(e.target.files[0]); }} />
            </label>
            <button onClick={() => setShowReset(true)} className="flex items-center gap-2 px-5 py-2.5 bg-red-500 text-white rounded-xl font-medium hover:bg-red-600 transition">
              <RotateCcw className="w-5 h-5" />
              إعادة تعيين
            </button>
          </div>
          {importStatus && (
            <p className="mt-3 text-sm font-medium">{importStatus}</p>
          )}
        </Card>

        {/* أمان الحساب وتغيير كلمة المرور */}
        <Card className="p-5">
          <h3 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
            <Shield className="w-5 h-5 text-blue-600" />
            أمان الحساب وكلمة المرور
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            <div>
              <label className={labelClass}>كلمة المرور الحالية</label>
              <input
                type="password"
                dir="ltr"
                value={currentPassword}
                onChange={e => setCurrentPassword(e.target.value)}
                className={inputClass}
                placeholder="••••••••"
              />
            </div>
            <div>
              <label className={labelClass}>كلمة المرور الجديدة</label>
              <input
                type="password"
                dir="ltr"
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                className={inputClass}
                placeholder="8 أحرف على الأقل"
              />
            </div>
            <div>
              <label className={labelClass}>تأكيد كلمة المرور الجديدة</label>
              <input
                type="password"
                dir="ltr"
                value={confirmNewPassword}
                onChange={e => setConfirmNewPassword(e.target.value)}
                className={inputClass}
                placeholder="••••••••"
              />
            </div>
          </div>
          <button
            type="button"
            disabled={updatingPassword}
            onClick={handleChangePassword}
            className="px-5 py-2.5 bg-slate-800 text-white rounded-xl font-medium hover:bg-slate-900 disabled:bg-slate-400 transition text-sm"
          >
            {updatingPassword ? 'جاري التحديث...' : 'تحديث كلمة المرور 🔒'}
          </button>
          {passwordStatus && (
            <p className="mt-3 text-sm font-medium">{passwordStatus}</p>
          )}
        </Card>
      </div>

      <ConfirmDialog isOpen={showReset} onClose={() => setShowReset(false)} onConfirm={resetDefaults} title="إعادة تعيين الإعدادات" message="سيتم إعادة جميع الإعدادات إلى القيم الافتراضية. هل أنت متأكد؟" confirmLabel="إعادة تعيين" confirmColor="red" />
      <ConfirmDialog
        isOpen={showLoadRealConfirm}
        onClose={() => setShowLoadRealConfirm(false)}
        onConfirm={loadRealData}
        title="تأكيد تصفير واستعادة البيانات الافتراضية"
        message="تحذير: هذا الإجراء سيقوم بمسح سجلات الإنتاج اليومي والمبيعات والمصاريف والفقاسة والتربية الحالية واستبدالها بالبيانات الأولية للمزرعة. هل أنت متأكد من المتابعة؟"
        confirmLabel="نعم، تصفير وإعادة التحميل"
        confirmColor="red"
      />
      <ToastBanner toast={toast} onClose={dismissToast} />
      {busy && <span className="sr-only">جاري التنفيذ</span>}
    </AppShell>
  );
}
