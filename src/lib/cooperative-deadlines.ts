// ============================================================
// حساب العد التنازلي لمهلة 60 يوماً الخاصة بشهادة المصادقة على التسمية (ODCO)
// ============================================================

export const NAME_CERT_VALIDITY_DAYS = 60;
const MS_PER_DAY = 86_400_000;

export interface NameCertCountdown {
  issueDate: string;
  deadlineDate: string;
  totalDays: number;
  elapsedDays: number;
  elapsedCapped: number;
  remainingDays: number;
  remainingHours: number;
  remainingMinutes: number;
  remainingSeconds: number;
  progressPercent: number;
  isExpired: boolean;
  isUrgent: boolean;
  overdueDays: number;
}

function parseIsoDateParts(raw: string | null | undefined): [number, number, number] | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return [year, month, day];
}

export function computeNameCertCountdown(
  issueDateRaw: string | null | undefined,
  now: Date = new Date(),
  validityDays: number = NAME_CERT_VALIDITY_DAYS
): NameCertCountdown | null {
  const parts = parseIsoDateParts(issueDateRaw);
  if (!parts) return null;

  const [y, m, d] = parts;
  const totalDays = Math.max(1, Math.floor(validityDays));
  const issueUtcMs = Date.UTC(y, m - 1, d);
  const deadlineUtcMs = issueUtcMs + totalDays * MS_PER_DAY;
  const deadlineObj = new Date(deadlineUtcMs);
  const deadlineYear = deadlineObj.getUTCFullYear();
  const deadlineMonth = deadlineObj.getUTCMonth();
  const deadlineDay = deadlineObj.getUTCDate();
  const deadlineDate = `${deadlineYear}-${String(deadlineMonth + 1).padStart(2, '0')}-${String(deadlineDay).padStart(2, '0')}`;

  const todayUtcMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const rawElapsedDays = Math.floor((todayUtcMs - issueUtcMs) / MS_PER_DAY);
  const elapsedDays = Math.max(0, rawElapsedDays);
  const elapsedCapped = Math.min(totalDays, elapsedDays);

  const deadlineLocalEndMs = new Date(
    deadlineYear,
    deadlineMonth,
    deadlineDay,
    23,
    59,
    59,
    999
  ).getTime();
  const diffMs = deadlineLocalEndMs - now.getTime();
  const isExpired = diffMs < 0;

  if (isExpired) {
    const overdueDays = Math.max(1, elapsedDays - totalDays);
    return {
      issueDate: issueDateRaw!.trim(),
      deadlineDate,
      totalDays,
      elapsedDays,
      elapsedCapped: totalDays,
      remainingDays: 0,
      remainingHours: 0,
      remainingMinutes: 0,
      remainingSeconds: 0,
      progressPercent: 100,
      isExpired: true,
      isUrgent: false,
      overdueDays,
    };
  }

  const totalRemainingSec = Math.floor(diffMs / 1000);
  const remainingDays = Math.floor(totalRemainingSec / 86400);
  const remainingHours = Math.floor((totalRemainingSec % 86400) / 3600);
  const remainingMinutes = Math.floor((totalRemainingSec % 3600) / 60);
  const remainingSeconds = totalRemainingSec % 60;
  const progressPercent = Math.min(100, Math.round((elapsedCapped / totalDays) * 100));

  return {
    issueDate: issueDateRaw!.trim(),
    deadlineDate,
    totalDays,
    elapsedDays,
    elapsedCapped,
    remainingDays,
    remainingHours,
    remainingMinutes,
    remainingSeconds,
    progressPercent,
    isExpired: false,
    isUrgent: remainingDays <= 10,
    overdueDays: 0,
  };
}

