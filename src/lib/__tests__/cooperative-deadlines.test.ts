import { describe, expect, it } from 'vitest';
import { computeNameCertCountdown, NAME_CERT_VALIDITY_DAYS } from '../cooperative-deadlines';

describe('cooperative-deadlines — مهلة 60 يوماً لخطاب التسمية ODCO', () => {
  it('يحسب الأيام المنقضية والمتبقية والعد التنازلي بدقة من 2026-11-25 إلى 2026-12-04', () => {
    const now = new Date(2026, 11, 4, 14, 0, 0); // 4 دجنبر 2026، 14:00
    const res = computeNameCertCountdown('2026-11-25', now);

    expect(res).not.toBeNull();
    expect(res?.totalDays).toBe(NAME_CERT_VALIDITY_DAYS);
    expect(res?.deadlineDate).toBe('2027-01-24');
    expect(res?.elapsedDays).toBe(9);
    expect(res?.remainingDays).toBe(51);
    expect(res?.remainingHours).toBe(9);
    expect(res?.remainingMinutes).toBe(59);
    expect(res?.remainingSeconds).toBe(59);
    expect(res?.progressPercent).toBe(15);
    expect(res?.isExpired).toBe(false);
    expect(res?.isUrgent).toBe(false);
  });

  it('يرصد حالة الاستعجال قبل انتهاء المهلة بعشرة أيام أو أقل', () => {
    const urgentNow = new Date(2027, 0, 16, 10, 0, 0); // متبقي 8 أيام
    const res = computeNameCertCountdown('2026-11-25', urgentNow);
    expect(res?.isExpired).toBe(false);
    expect(res?.isUrgent).toBe(true);
    expect(res?.remainingDays).toBe(8);
    expect(res?.elapsedDays).toBe(52);
  });

  it('يرصد انتهاء مهلة 60 يوماً ويحسب أيام التجاوز', () => {
    const expiredNow = new Date(2027, 0, 27, 9, 0, 0); // 27 يناير 2027 (+3 أيام بعد 24 يناير)
    const res = computeNameCertCountdown('2026-11-25', expiredNow);
    expect(res?.isExpired).toBe(true);
    expect(res?.remainingDays).toBe(0);
    expect(res?.overdueDays).toBe(3);
    expect(res?.progressPercent).toBe(100);
  });

  it('يعيد null عند إدخال تاريخ غير صالح أو فارغ', () => {
    expect(computeNameCertCountdown('')).toBeNull();
    expect(computeNameCertCountdown('2026-02-31')).toBeNull();
    expect(computeNameCertCountdown('invalid')).toBeNull();
  });
});

