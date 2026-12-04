import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  applySessionCookie,
  hashPassword,
  normalizeUsername,
  validateCredentialsInput,
} from '@/lib/auth-server';
import { signSessionToken } from '@/lib/auth-token';

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as {
      username?: unknown;
      displayName?: unknown;
      password?: unknown;
    } | null;

    const rawUsername = typeof body?.username === 'string' ? body.username : '';
    const rawDisplayName = typeof body?.displayName === 'string' ? body.displayName.trim() : '';
    const rawPassword = typeof body?.password === 'string' ? body.password : '';

    const validationError = validateCredentialsInput(rawUsername, rawPassword);
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    const username = normalizeUsername(rawUsername);
    const displayName = rawDisplayName.slice(0, 60) || 'المدير العام';
    const passwordHash = hashPassword(rawPassword);

    const createdUser = await prisma.$transaction(async (tx) => {
      const existingCount = await tx.user.count();
      if (existingCount > 0) {
        return null;
      }
      return tx.user.create({
        data: {
          username,
          displayName,
          passwordHash,
          role: 'admin',
          tokenVersion: 1,
          isActive: true,
        },
        select: {
          id: true,
          username: true,
          displayName: true,
          role: true,
          tokenVersion: true,
        },
      });
    });

    if (!createdUser) {
      return NextResponse.json(
        { error: 'تم إعداد حساب المدير مسبقاً. يرجى تسجيل الدخول.' },
        { status: 403 }
      );
    }

    const token = await signSessionToken({
      sub: createdUser.id,
      usr: createdUser.username,
      role: createdUser.role,
      name: createdUser.displayName,
      tv: createdUser.tokenVersion,
    });

    const response = NextResponse.json(
      {
        user: {
          id: createdUser.id,
          username: createdUser.username,
          displayName: createdUser.displayName,
          role: createdUser.role,
        },
      },
      { status: 201 }
    );
    applySessionCookie(response, token, request);
    return response;
  } catch {
    return NextResponse.json(
      { error: 'حدث خطأ أثناء تهيئة حساب المدير' },
      { status: 500 }
    );
  }
}
