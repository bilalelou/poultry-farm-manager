// ============================================================
// أدوات توقيع والتحقق من رموز الجلسة عبر Web Crypto HMAC-SHA256
// متوافقة مع Proxy/Middleware وبيئة Node.js وVitest دون اعتماديات خارجية
// ============================================================

export const SESSION_COOKIE_NAME = 'poultry_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 أيام

export interface SessionPayload {
  sub: number;
  usr: string;
  role: string;
  name: string;
  tv: number;
  iat: number;
  exp: number;
}

const globalForAuthSecret = globalThis as unknown as {
  __poultryDevAuthSecret?: string;
};

function getAuthSecret(): string | null {
  const configured = process.env.AUTH_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (process.env.NODE_ENV === 'production') {
    // في بيئة الإنتاج نرفض العمل دون سر مصادقة مهيأ في متغيرات البيئة
    return null;
  }
  if (!globalForAuthSecret.__poultryDevAuthSecret) {
    const random = new Uint8Array(32);
    crypto.getRandomValues(random);
    globalForAuthSecret.__poultryDevAuthSecret = Array.from(random, (b) =>
      b.toString(16).padStart(2, '0')
    ).join('');
  }
  return globalForAuthSecret.__poultryDevAuthSecret;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64url: string): Uint8Array | null {
  if (!b64url || !/^[A-Za-z0-9_-]+$/.test(b64url)) return null;
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64url.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  const keyBytes = new TextEncoder().encode(secret);
  return crypto.subtle.importKey(
    'raw',
    toArrayBuffer(keyBytes),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signSessionToken(
  claims: Omit<SessionPayload, 'iat' | 'exp'>,
  ttlSeconds: number = SESSION_TTL_SECONDS
): Promise<string> {
  const secret = getAuthSecret();
  if (!secret) {
    throw new Error('AUTH_SECRET is missing or too short in production environment');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload: SessionPayload = {
    ...claims,
    iat: nowSec,
    exp: nowSec + Math.max(60, Math.floor(ttlSeconds)),
  };

  const payloadBytes = new TextEncoder().encode(JSON.stringify(fullPayload));
  const encodedPayload = bytesToBase64Url(payloadBytes);
  const signingInput = new TextEncoder().encode(encodedPayload);

  const key = await importHmacKey(secret);
  const signatureBuffer = await crypto.subtle.sign('HMAC', key, toArrayBuffer(signingInput));
  const encodedSignature = bytesToBase64Url(new Uint8Array(signatureBuffer));

  return `${encodedPayload}.${encodedSignature}`;
}

export async function verifySessionToken(
  token: string | undefined | null
): Promise<SessionPayload | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, encodedSignature] = parts;
  if (!encodedPayload || !encodedSignature) return null;

  const secret = getAuthSecret();
  if (!secret) return null;

  const sigBytes = base64UrlToBytes(encodedSignature);
  const payloadBytes = base64UrlToBytes(encodedPayload);
  if (!sigBytes || !payloadBytes) return null;

  try {
    const key = await importHmacKey(secret);
    const signingInput = new TextEncoder().encode(encodedPayload);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      toArrayBuffer(sigBytes),
      toArrayBuffer(signingInput)
    );
    if (!valid) return null;

    const decodedText = new TextDecoder().decode(payloadBytes);
    const parsed = JSON.parse(decodedText) as Partial<SessionPayload>;
    if (
      !parsed ||
      typeof parsed.sub !== 'number' ||
      !Number.isInteger(parsed.sub) ||
      parsed.sub <= 0 ||
      typeof parsed.usr !== 'string' ||
      typeof parsed.role !== 'string' ||
      typeof parsed.tv !== 'number' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (parsed.exp <= nowSec) return null;

    return {
      sub: parsed.sub,
      usr: parsed.usr,
      role: parsed.role,
      name: typeof parsed.name === 'string' ? parsed.name : parsed.usr,
      tv: parsed.tv,
      iat: typeof parsed.iat === 'number' ? parsed.iat : 0,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function getSafeRedirectPath(raw: string | null | undefined, fallback: string = '/dashboard'): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return fallback;
  }
  if (trimmed === '/login' || trimmed.startsWith('/login?') || trimmed.startsWith('/api/')) {
    return fallback;
  }
  return trimmed;
}
