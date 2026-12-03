import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import {
  AUTH_COOKIE_NAME,
  authCookieOptions,
  createAuthToken,
  hashPassword,
  serializeUser,
} from '@/lib/auth';
import { getDefaultModel } from '@/lib/models';
import { ensureDb } from '@/lib/ensure-db';
import { publicApiErrorDetail } from '@/lib/api-errors';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

    const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const rawName = typeof body.name === 'string' ? body.name.trim() : '';

    if (!rawEmail || !password) {
      return NextResponse.json(
        { detail: 'Email and password are required' },
        { status: 400 }
      );
    }

    if (!EMAIL_REGEX.test(rawEmail) || rawEmail.length > 254) {
      return NextResponse.json(
        { detail: 'Please enter a valid email address' },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { detail: 'Password must be at least 6 characters long' },
        { status: 400 }
      );
    }

    if (password.length > 128) {
      return NextResponse.json(
        { detail: 'Password must be at most 128 characters long' },
        { status: 400 }
      );
    }

    const existingUser = await db.user.findUnique({
      where: { email: rawEmail },
      select: { id: true },
    });

    if (existingUser) {
      return NextResponse.json(
        { detail: 'An account with this email already exists' },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(password);
    const displayName = (rawName || rawEmail.split('@')[0]).slice(0, 80);

    const user = await db.user.create({
      data: {
        email: rawEmail,
        name: displayName,
        passwordHash,
        settings: {
          create: {
            aiProvider: 'openrouter',
            aiModel: getDefaultModel(),
            temperature: 0.7,
            maxTokens: 1000,
            systemPrompt:
              'You are NOVA AI, a professional general-purpose AI assistant. Answer clearly, explain technical topics accurately, write and debug code, summarize documents, and follow user instructions. Admit uncertainty instead of inventing facts.',
          },
        },
      },
      select: {
        id: true,
        email: true,
        name: true,
        createdAt: true,
      },
    });

    const token = createAuthToken(user.id);
    const payload = {
      access_token: token,
      token_type: 'bearer',
      user: serializeUser(user),
    };

    const response = NextResponse.json(payload, { status: 201 });
    response.cookies.set(AUTH_COOKIE_NAME, token, authCookieOptions(request));
    return response;
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      return NextResponse.json(
        { detail: 'An account with this email already exists' },
        { status: 409 }
      );
    }

    console.error('Registration error:', error);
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
