import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { ensureDb } from '@/lib/ensure-db';
import { resolveOpenRouterApiKey } from '@/lib/models';

export async function GET() {
  const timestamp = new Date().toISOString();
  let database: 'ok' | 'error' = 'ok';
  let databaseError: string | undefined;
  let userCount: number | undefined;

  try {
    await ensureDb();
    userCount = await db.user.count();
  } catch (error) {
    database = 'error';
    databaseError = error instanceof Error ? error.message : 'Unknown database error';
    console.error('Health DB check failed:', error);
  }

  const healthy = database === 'ok';

  const openrouter = resolveOpenRouterApiKey();
  return NextResponse.json(
    {
      status: healthy ? 'ok' : 'degraded',
      timestamp,
      message: healthy ? 'Service is healthy' : 'Service is up but database is unavailable',
      database,
      openrouter_configured: Boolean(openrouter.key),
      openrouter_key_source: openrouter.source,
      database_url_scheme: process.env.DATABASE_URL?.startsWith('file:')
        ? 'sqlite-file'
        : process.env.DATABASE_URL
          ? 'other'
          : 'unset',
      user_count: userCount,
      ...(databaseError ? { database_error: databaseError } : {}),
    },
    { status: healthy ? 200 : 503 }
  );
}
