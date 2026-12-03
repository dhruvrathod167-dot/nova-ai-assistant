import { PrismaClient } from '@prisma/client';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Remove a corrupt non-SQLite stub (e.g. a 1-byte "\n" file) so SQLite/Prisma
 * can initialize a real database file. Never touches real SQLite databases.
 */
function guardAgainstCorruptStub(filePath: string) {
  try {
    if (!fs.existsSync(filePath)) return;
    const stat = fs.statSync(filePath);
    if (stat.size > 0 && stat.size < 100) {
      const fd = fs.openSync(filePath, 'r');
      const buf = Buffer.alloc(16);
      const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
      fs.closeSync(fd);
      const header = buf.subarray(0, bytesRead).toString('utf8');
      if (!header.startsWith('SQLite format 3')) {
        console.warn(`[db] Removing invalid non-SQLite stub at ${filePath} (${stat.size} bytes)`);
        fs.unlinkSync(filePath);
      }
    }
  } catch (err) {
    console.warn('[db] Could not inspect SQLite file header:', err);
  }
}

function findRepoRoot(): string {
  const cwd = process.cwd();
  // Under Next.js standalone, process.cwd() is <repo>/.next/standalone
  const twoUp = path.resolve(/*turbopackIgnore: true*/ cwd, '..', '..');
  if (
    cwd.endsWith(`${path.sep}.next${path.sep}standalone`) &&
    fs.existsSync(/*turbopackIgnore: true*/ path.join(twoUp, 'package.json'))
  ) {
    return twoUp;
  }
  if (fs.existsSync(/*turbopackIgnore: true*/ path.join(cwd, 'prisma', 'schema.prisma'))) {
    return cwd;
  }
  if (fs.existsSync(/*turbopackIgnore: true*/ path.join(twoUp, 'prisma', 'schema.prisma'))) {
    return twoUp;
  }
  return cwd;
}

/**
 * Resolve SQLite DATABASE_URL to an absolute file path.
 * Relative URLs break under Next.js standalone (cwd = .next/standalone).
 */
function resolveDatabaseUrl(): string {
  const raw = process.env.DATABASE_URL?.trim();

  if (raw && !raw.startsWith('file:')) {
    return raw;
  }

  // On Render with a persistent disk mounted at /var/data, always prefer /var/data/nova.db
  if (fs.existsSync('/var/data') && (!raw || !raw.includes('/var/data/'))) {
    const renderDbPath = '/var/data/nova.db';
    guardAgainstCorruptStub(renderDbPath);
    return `file:${renderDbPath}`;
  }

  let filePath: string;
  if (raw?.startsWith('file:')) {
    let parsed = raw.slice('file:'.length);
    if (parsed.startsWith('///')) {
      parsed = parsed.slice(2);
    }

    const isAbsolute =
      path.isAbsolute(parsed) ||
      parsed.startsWith('/var/') ||
      /^[A-Za-z]:[\\/]/.test(parsed);

    if (isAbsolute) {
      filePath = parsed;
    } else {
      const root = findRepoRoot();
      filePath = path.resolve(/*turbopackIgnore: true*/ root, parsed.replace(/^\.\//, ''));
    }
  } else {
    const root = findRepoRoot();
    filePath = path.resolve(/*turbopackIgnore: true*/ root, 'prisma', 'dev.db');
  }

  const parent = path.dirname(filePath);
  if (!fs.existsSync(parent)) {
    try {
      fs.mkdirSync(parent, { recursive: true });
    } catch {
      if (fs.existsSync('/var/data')) {
        guardAgainstCorruptStub('/var/data/nova.db');
        return 'file:/var/data/nova.db';
      }
      // If a non-existent protected path (e.g. /var/data without a disk) cannot
      // be created, fall back to a writable app-local SQLite database.
      const fallbackPath = path.resolve(/*turbopackIgnore: true*/ findRepoRoot(), 'prisma', 'dev.db');
      fs.mkdirSync(path.dirname(fallbackPath), { recursive: true });
      filePath = fallbackPath;
    }
  }

  guardAgainstCorruptStub(filePath);
  return `file:${filePath}`;
}

const databaseUrl = resolveDatabaseUrl();
process.env.DATABASE_URL = databaseUrl;

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: {
      db: { url: databaseUrl },
    },
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db;
