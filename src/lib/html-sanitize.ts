// ============================================================
// أدوات ترميز النصوص وتعقيم HTML ضد ثغرات XSS في التقارير والوثائق
// ============================================================

import DOMPurify from 'dompurify';

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '`': '&#96;',
};

export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"'`]/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}

export function sanitizeFilename(raw: string): string {
  return raw.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').trim() || 'document';
}

const ALLOWED_TAGS = [
  'div', 'p', 'span', 'strong', 'b', 'em', 'i', 'u',
  'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li',
  'table', 'thead', 'tbody', 'tr', 'th', 'td', 'br', 'hr',
];

const ALLOWED_ATTR = ['style', 'class', 'dir', 'lang', 'colspan', 'rowspan'];

export function sanitizeCooperativeHtml(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== 'string') return '';

  if (typeof window !== 'undefined' && typeof DOMPurify?.sanitize === 'function') {
    return DOMPurify.sanitize(rawHtml, {
      ALLOWED_TAGS,
      ALLOWED_ATTR,
      FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input', 'svg', 'math'],
      FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'href', 'src'],
    });
  }

  // Strict SSR fallback: strip scripts/styles and all HTML tags, then escape remaining text
  const stripped = rawHtml
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return escapeHtml(stripped);
}

export function extractPlainTextFromHtml(rawHtml: string): string {
  const safeHtml = sanitizeCooperativeHtml(rawHtml);
  if (typeof window !== 'undefined' && typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(safeHtml, 'text/html');
    return doc.body.textContent || '';
  }
  return safeHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}
