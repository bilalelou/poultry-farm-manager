import { NextResponse, type NextRequest } from 'next/server';
import {
  getSafeRedirectPath,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from '@/lib/auth-token';

const PUBLIC_AUTH_API_ROUTES = new Set([
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/status',
  '/api/auth/setup',
]);

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (PUBLIC_AUTH_API_ROUTES.has(pathname)) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);

  if (pathname === '/login') {
    if (session) {
      const target = getSafeRedirectPath(request.nextUrl.searchParams.get('next'), '/dashboard');
      return NextResponse.redirect(new URL(target, request.url));
    }
    return NextResponse.next();
  }

  if (!session) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json(
        { error: 'غير مصرح — يرجى تسجيل الدخول أولاً', code: 'UNAUTHORIZED' },
        { status: 401 }
      );
    }

    const loginUrl = new URL('/login', request.url);
    const fullTarget = `${pathname}${search || ''}`;
    if (fullTarget && fullTarget !== '/') {
      loginUrl.searchParams.set('next', fullTarget);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|manifest\\.json|sw\\.js|offline\\.html|icon-192\\.png|icon-512\\.png|apple-touch-icon\\.png|file\\.svg|globe\\.svg|next\\.svg|vercel\\.svg|window\\.svg).*)',
  ],
};
