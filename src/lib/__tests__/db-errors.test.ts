import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiHttpError, db, extractUserErrorMessage } from '../db';

describe('db & error-utils — منع إخفاء أخطاء الكتابة واستخراج الرسائل', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('ينظف سابقة API Error ويُرجع الرسالة الأصلية أو الافتراضية عند الفراغ', () => {
    expect(extractUserErrorMessage(new Error('API Error: الحقل غير صالح'))).toBe('الحقل غير صالح');
    expect(extractUserErrorMessage(new ApiHttpError('يوجد سجل مسبقاً', 409))).toBe('يوجد سجل مسبقاً');
    expect(extractUserErrorMessage(null, 'رسالة افتراضية')).toBe('رسالة افتراضية');
  });

  it('يرمي ApiHttpError عند فشل الكتابة في PostgreSQL بدل إرجاع نجاح وهمي', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        statusText: 'Bad Request',
        json: async () => ({ error: 'المبلغ يجب أن يكون أكبر من صفر' }),
      })
    );

    await expect(
      db.flockGroups.add({
        name: 'مجموعة اختبار',
        category: 'layers',
        breed: 'بلدي',
        headCount: 10,
        malesCount: 0,
        femalesCount: 10,
        ageWeeks: 20,
        healthStatus: 'ممتازة',
      })
    ).rejects.toThrow('المبلغ يجب أن يكون أكبر من صفر');

    await expect(db.investors.update(1, { name: 'اختبار' })).rejects.toThrow(ApiHttpError);
    await expect(db.payableDebts.delete(1)).rejects.toThrow('المبلغ يجب أن يكون أكبر من صفر');
  });

  it('يرمي خطأ الشبكة عند فشل الكتابة لعدم تضليل واجهة المستخدم', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await expect(
      db.cooperativeMembers.add({
        fullName: 'عضو اختبار',
        role: 'member',
        joinDate: '2026-12-10',
        sharesCount: 1,
        paidCapital: 100,
        status: 'active',
      })
    ).rejects.toThrow('Failed to fetch');
  });
});
