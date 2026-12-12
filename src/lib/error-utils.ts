// ============================================================
// أدوات استخلاص رسائل الأخطاء الواضحة للمستخدم
// ============================================================

export function extractErrorMessage(
  err: unknown,
  fallback: string = 'حدث خطأ غير متوقع، يرجى المحاولة مجدداً'
): string {
  if (!err) return fallback;
  if (typeof err === 'string') {
    const cleaned = err.replace(/^API Error:\s*/i, '').trim();
    return cleaned || fallback;
  }
  if (err instanceof Error) {
    const cleaned = err.message.replace(/^API Error:\s*/i, '').trim();
    return cleaned || fallback;
  }
  if (typeof err === 'object' && 'message' in err) {
    const raw = String((err as { message?: unknown }).message ?? '').replace(/^API Error:\s*/i, '').trim();
    return raw || fallback;
  }
  return fallback;
}
