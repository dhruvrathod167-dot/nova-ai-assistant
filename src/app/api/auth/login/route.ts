import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  AUTH_COOKIE_NAME,
  authCookieOptions,
  createAuthToken,
  hashPassword,
  serializeUser,
  verifyPassword,
} from '@/lib/auth';
import { ensureDb } from '@/lib/ensure-db';
import { publicApiErrorDetail } from '@/lib/api-errors';

export async function POST(request: NextRequest) {
  try {
    await ensureDb();

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { detail: 'Invalid request payload' },
        { status: 400 }
      );
    }

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      return NextResponse.json(
        { detail: 'Email and password are required' },
        { status: 400 }
      );
    }

    const user = await db.user.findUnique({
      where: { email },
    });

    if (!user) {
      return NextResponse.json(
        { detail: 'Invalid email or password' },
        { status: 401 }
      );
    }

    const { valid, needsRehash } = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      return NextResponse.json(
        { detail: 'Invalid email or password' },
        { status: 401 }
      );
    }

    // Transparently upgrade legacy unhashed passwords on successful sign in
    if (needsRehash) {
      try {
        const upgradedHash = await hashPassword(password);
        await db.user.update({
          where: { id: user.id },
          data: { passwordHash: upgradedHash },
        });
      } catch (rehashErr) {
        console.warn('Password rehash skipped:', rehashErr);
      }
    }

    const token = createAuthToken(user.id);
    const payload = {
      access_token: token,
      token_type: 'bearer',
      user: serializeUser(user),
    };

    const response = NextResponse.json(payload);
    response.cookies.set(AUTH_COOKIE_NAME, token, authCookieOptions(request));
    return response;
  } catch (error) {
    console.error('Login error:', error);
    const message = error instanceof Error ? error.message : 'Internal server error';
    return NextResponse.json(
      {
        detail: publicApiErrorDetail(error),
        error: process.env.NODE_ENV === 'production' ? undefined : message,
      },
      { status: 500 }
    );
  }
}
