import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { NextRequest } from 'next/server';
import { db } from '@/lib/db';

export const AUTH_COOKIE_NAME = 'nova_auth_token';

const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days
const BCRYPT_ROUNDS = 10;

const globalForAuth = globalThis as unknown as {
  novaJwtSecret?: string;
};

function resolveSecretFilePath(): string {
  const dbUrl = process.env.DATABASE_URL?.trim();
  if (dbUrl?.startsWith('file:')) {
    const filePath = dbUrl.slice('file:'.length).replace(/^\/\/\//, '/');
    const dir = path.dirname(path.resolve(filePath));
    if (fs.existsSync(dir)) {
      return path.join(dir, '.nova-jwt-secret');
    }
  }
  return path.resolve(process.cwd(), '.nova-jwt-secret');
}

function getAuthSecret(): string {
  const envSecret =
    process.env.NEXTAUTH_SECRET?.trim() ||
    process.env.AUTH_SECRET?.trim() ||
    process.env.JWT_SECRET?.trim();
  if (envSecret) {
    return envSecret;
  }

  if (globalForAuth.novaJwtSecret) {
    return globalForAuth.novaJwtSecret;
  }

  // Persist an auto-generated runtime secret next to the database when env var
  // is unset so no hardcoded secret ever lives in source code.
  const secretFile = resolveSecretFilePath();
  try {
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf8').trim();
      if (existing.length >= 32) {
        globalForAuth.novaJwtSecret = existing;
        return existing;
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.mkdirSync(path.dirname(secretFile), { recursive: true });
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    globalForAuth.novaJwtSecret = generated;
    return generated;
  } catch {
    const ephemeral = crypto.randomBytes(32).toString('hex');
    globalForAuth.novaJwtSecret = ephemeral;
    return ephemeral;
  }
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

/**
 * Verify a candidate password against a stored hash.
 * Supports standard bcrypt hashes and transparently flags legacy plain-text
 * records from earlier builds so login can upgrade them to bcrypt.
 */
export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<{ valid: boolean; needsRehash: boolean }> {
  if (!storedHash) {
    return { valid: false, needsRehash: false };
  }

  if (
    storedHash.startsWith('$2a$') ||
    storedHash.startsWith('$2b$') ||
    storedHash.startsWith('$2y$')
  ) {
    const valid = await bcrypt.compare(password, storedHash);
    return { valid, needsRehash: false };
  }

  // Legacy plain-text fallback — timing-safe digest comparison, upgrade on match
  const a = crypto.createHash('sha256').update(password, 'utf8').digest();
  const b = crypto.createHash('sha256').update(storedHash, 'utf8').digest();
  const valid = crypto.timingSafeEqual(a, b);
  return { valid, needsRehash: valid };
}

/** Create a signed HS256 JWT containing sub (userId), iat, and exp. */
export function createAuthToken(userId: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: userId,
      iat: now,
      exp: now + TOKEN_TTL_SECONDS,
    })
  );
  const signingInput = `${header}.${payload}`;
  const signature = crypto
    .createHmac('sha256', getAuthSecret())
    .update(signingInput)
    .digest('base64url');
  return `${signingInput}.${signature}`;
}

/** Verify HS256 JWT signature and expiration, returning userId (sub) or null. */
export function parseUserIdFromToken(token: string): string | null {
  if (!token || typeof token !== 'string') {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }

  const [headerPart, payloadPart, signaturePart] = parts;
  if (!headerPart || !payloadPart || !signaturePart) {
    return null;
  }

  try {
    const header = JSON.parse(base64UrlDecode(headerPart)) as { alg?: string };
    if (header.alg !== 'HS256') {
      return null;
    }

    const expectedSig = crypto
      .createHmac('sha256', getAuthSecret())
      .update(`${headerPart}.${payloadPart}`)
      .digest();
    const actualSig = Buffer.from(signaturePart, 'base64url');
    if (expectedSig.length !== actualSig.length) {
      return null;
    }
    if (!crypto.timingSafeEqual(expectedSig, actualSig)) {
      return null;
    }

    const payload = JSON.parse(base64UrlDecode(payloadPart)) as {
      sub?: unknown;
      exp?: unknown;
    };
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp <= now) {
      return null;
    }
    if (typeof payload.sub !== 'string' || !payload.sub) {
      return null;
    }
    return payload.sub;
  } catch {
    return null;
  }
}

export function getTokenFromRequest(request: NextRequest): string | null {
  const authHeader = request.headers.get('authorization');
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.substring(7).trim() || null;
  }

  const cookieToken = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  return cookieToken?.trim() || null;
}

export async function getUserFromRequest(request: NextRequest) {
  const token = getTokenFromRequest(request);
  if (!token) {
    return null;
  }

  const userId = parseUserIdFromToken(token);
  if (!userId) {
    return null;
  }

  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      createdAt: true,
    },
  });

  return user;
}

export function serializeUser(user: {
  id: string;
  email: string;
  name: string | null;
  createdAt?: Date;
}) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    is_active: true,
    created_at: user.createdAt ? user.createdAt.toISOString() : undefined,
  };
}

export function authCookieOptions(
  request?: NextRequest,
  maxAgeSeconds = TOKEN_TTL_SECONDS
) {
  const forwardedProto = request?.headers.get('x-forwarded-proto');
  const isHttps =
    forwardedProto === 'https' ||
    request?.nextUrl?.protocol === 'https:' ||
    (process.env.NODE_ENV === 'production' &&
      !process.env.NEXTAUTH_URL?.startsWith('http://localhost'));

  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: Boolean(isHttps),
    path: '/',
    maxAge: maxAgeSeconds,
  };
}
