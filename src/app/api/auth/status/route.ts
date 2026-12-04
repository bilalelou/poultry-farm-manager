import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthenticatedUser } from '@/lib/auth-server';

export async function GET(request: Request) {
  try {
    const [userCount, currentUser] = await Promise.all([
      prisma.user.count(),
      getAuthenticatedUser(request),
    ]);

    return NextResponse.json({
      authenticated: Boolean(currentUser),
      setupRequired: userCount === 0,
      user: currentUser
        ? {
            id: currentUser.id,
            username: currentUser.username,
            displayName: currentUser.displayName,
            role: currentUser.role,
          }
        : null,
    });
  } catch {
    return NextResponse.json(
      { error: 'تعذر التحقق من حالة الجلسة' },
      { status: 500 }
    );
  }
}
