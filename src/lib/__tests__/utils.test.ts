import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addDays,
  addWeeks,
  daysBetween,
  formatCurrency,
  formatPercent,
  getDaysUntilWeek,
  getDynamicAgeWeeks,
  getFeedPhase,
  getFeedPhaseName,
  getIncubatorDay,
  getIncubatorPhase,
  getMonthKey,
  getRearingWeek,
  getStatusColor,
  todayISO,
} from '../utils';

describe('utils — العمر الديناميكي والوقت والمراحل', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe('getDynamicAgeWeeks & getDaysUntilWeek', () => {
    it('يثبّت العمر في اليوم المرجعي ثم يتقدم تلقائياً أسبوعاً كل 7 أيام', () => {
      vi.stubGlobal('window', {});

      // يوم المرجع: 2026-11-27 بعمر 18 أسبوع (دفعة ATK-2611)
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-11-27T10:00:00Z'));
      expect(getDynamicAgeWeeks(18, '2026-11-27', '2026-07-24')).toBe(18);
      expect(getDaysUntilWeek(21, 18, '2026-11-27', '2026-07-24')).toBe(21);

      // بعد 6 أيام: لا يزال 18 أسبوعاً والمتبقي 15 يوماً
      vi.setSystemTime(new Date('2026-12-03T10:00:00Z'));
      expect(getDynamicAgeWeeks(18, '2026-11-27')).toBe(18);
      expect(getDaysUntilWeek(21, 18, '2026-11-27')).toBe(15);

      // بعد 7 أيام: يصبح 19 أسبوعاً والمتبقي 14 يوماً
      vi.setSystemTime(new Date('2026-12-04T10:00:00Z'));
      expect(getDynamicAgeWeeks(18, '2026-11-27')).toBe(19);
      expect(getDaysUntilWeek(21, 18, '2026-11-27')).toBe(14);

      // بعد 21 يوماً: يبلغ الأسبوع 21 والمتبقي 0 يوم
      vi.setSystemTime(new Date('2026-12-18T10:00:00Z'));
      expect(getDynamicAgeWeeks(18, '2026-11-27')).toBe(21);
      expect(getDaysUntilWeek(21, 18, '2026-11-27')).toBe(0);

      // بعد 28 يوماً: يتقدم إلى 22 أسبوعاً والمتبقي يبقى 0
      vi.setSystemTime(new Date('2026-12-25T10:00:00Z'));
      expect(getDynamicAgeWeeks(18, '2026-11-27')).toBe(22);
      expect(getDaysUntilWeek(21, 18, '2026-11-27')).toBe(0);
    });

    it('يحسب العمر الابتدائي 0 (كتاكيت حديثة الفقس) ويتقدم أسبوعياً بدقة في /flock و/rearing', () => {
      vi.stubGlobal('window', {});
      vi.useFakeTimers();

      // يوم الفقس 2026-12-09 (عمر 0 أسبوع، متبقي 147 يوماً للأسبوع 21)
      vi.setSystemTime(new Date('2026-12-09T10:00:00Z'));
      expect(getDynamicAgeWeeks(0, '2026-12-09')).toBe(0);
      expect(getDynamicAgeWeeks(0, '2026-12-09', '2026-12-09')).toBe(0);
      expect(getDaysUntilWeek(21, 0, '2026-12-09')).toBe(147);
      expect(getRearingWeek('2026-12-09', 0)).toBe(0);

      // بعد 6 أيام (2026-12-15): لا يزال 0 أسبوع والمتبقي 141 يوماً
      vi.setSystemTime(new Date('2026-12-15T10:00:00Z'));
      expect(getDynamicAgeWeeks(0, '2026-12-09')).toBe(0);
      expect(getDaysUntilWeek(21, 0, '2026-12-09')).toBe(141);

      // بعد 7 أيام (2026-12-16): يصبح 1 أسبوع والمتبقي 140 يوماً
      vi.setSystemTime(new Date('2026-12-16T10:00:00Z'));
      expect(getDynamicAgeWeeks(0, '2026-12-09')).toBe(1);
      expect(getDaysUntilWeek(21, 0, '2026-12-09')).toBe(140);

      // بعد 147 يوماً (21 أسبوعاً): يبلغ الأسبوع 21 والمتبقي 0 يوم
      vi.setSystemTime(new Date('2027-05-05T10:00:00Z'));
      expect(getDynamicAgeWeeks(0, '2026-12-09')).toBe(21);
      expect(getDaysUntilWeek(21, 0, '2026-12-09')).toBe(0);
    });

    it('يرجع لحساب تاريخ البداية عند غياب العمر الأساسي', () => {
      vi.stubGlobal('window', {});
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-11-27T12:00:00Z'));

      // بدأ قبل 21 يوماً -> الأسبوع 3 -> متبقي (21 - 3) * 7 = 126 يوماً
      expect(getDynamicAgeWeeks(null, null, '2026-11-06')).toBe(3);
      expect(getDaysUntilWeek(21, null, null, '2026-11-06')).toBe(126);
    });

    it('يدعم التواريخ بصيغة Date في المرجع ويعود إلى السلوك الافتراضي عند غياب window', () => {
      expect(todayISO()).toBe('2026-01-01');

      vi.stubGlobal('window', {});
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-11T08:00:00Z'));
      expect(getDynamicAgeWeeks(18, new Date('2026-11-27T00:00:00Z'))).toBe(20);
      expect(getRearingWeek('2026-11-01', 15)).toBe(15);
    });
  });

  describe('مراحل العلف والفقاسة', () => {
    it('يحدد المرحلة الغذائية واسمها بدقة حسب الأسبوع', () => {
      expect(getFeedPhase(1)).toBe('starter');
      expect(getFeedPhase(6)).toBe('starter');
      expect(getFeedPhase(7)).toBe('grower');
      expect(getFeedPhase(18)).toBe('grower');
      expect(getFeedPhase(19)).toBe('preLayer');
      expect(getFeedPhase(21)).toBe('preLayer');

      expect(getFeedPhaseName('starter')).toBe('بادي');
      expect(getFeedPhaseName('grower')).toBe('نامي');
      expect(getFeedPhaseName('preLayer')).toBe('ما قبل البيض');
    });

    it('يحسب يوم الفقاسة ومرحلتها بدقة', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-11-27T12:00:00'));

      expect(getIncubatorDay('2026-11-27')).toBe(1);
      expect(getIncubatorDay('2026-11-21')).toBe(7);
      expect(getIncubatorDay('2026-11-10')).toBe(18);
      expect(getIncubatorDay('2026-11-07')).toBe(21);

      expect(getIncubatorPhase(1)).toBe('phase1');
      expect(getIncubatorPhase(18)).toBe('phase1');
      expect(getIncubatorPhase(19)).toBe('phase2');
      expect(getIncubatorPhase(21)).toBe('phase2');
      expect(getIncubatorPhase(22)).toBe('hatched');
    });
  });

  describe('التواريخ والألوان والتنسيق', () => {
    it('يحسب الفوارق والإضافات التاريخية بدقة', () => {
      expect(daysBetween('2026-11-01', '2026-11-22')).toBe(21);
      expect(addDays('2026-11-27', 7)).toBe('2026-12-04');
      expect(addWeeks('2026-11-27', 3)).toBe('2026-12-18');
      expect(getMonthKey('2026-11-27')).toBe('2026-11');
    });

    it('يحدد لون المؤشر سواء للأعلى أفضل أو للأدنى أفضل (مثل النفوق)', () => {
      expect(getStatusColor(96, 100)).toBe('green');
      expect(getStatusColor(85, 100)).toBe('yellow');
      expect(getStatusColor(70, 100)).toBe('red');

      // الأدنى أفضل (مثلاً نسبة نفوق: الهدف 5%)
      expect(getStatusColor(4, 5, true)).toBe('green');
      expect(getStatusColor(6, 5, true)).toBe('yellow');
      expect(getStatusColor(8, 5, true)).toBe('red');
    });

    it('ينسّق الأرقام والعملة والنسب مع القيم الفارغة والسالبة بشكل آمن', () => {
      expect(formatPercent(75.24)).toBe('75.2%');
      expect(formatPercent(null)).toBe('0.0%');
      expect(formatCurrency(null)).toMatch(/0[.,]00/);
      expect(formatCurrency(null)).toContain('د.م');
      expect(formatCurrency(100, 'MAD')).toContain('MAD');
    });
  });
});
