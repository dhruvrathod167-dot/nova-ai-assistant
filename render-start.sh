#!/usr/bin/env node

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 10000;
// Always bind 0.0.0.0 — never use OS process.env.HOSTNAME (Linux container ID breaks Render proxy).
const HOST = '0.0.0.0';
const root = __dirname;

console.log(`[NOVA AI] Starting server on ${HOST}:${PORT}`);
console.log(`[NOVA AI] NODE_ENV: ${process.env.NODE_ENV}`);
console.log(`[NOVA AI] OPENROUTER_API_KEY configured: ${Boolean(process.env.OPENROUTER_API_KEY && process.env.OPENROUTER_API_KEY.trim())}`);

const serverPath = path.join(root, '.next', 'standalone', 'server.js');
if (!fs.existsSync(serverPath)) {
  console.error('[NOVA AI] Error: Standalone server not found at:', serverPath);
  console.error('[NOVA AI] Please run "npm run build" first.');
  process.exit(1);
}

// Guard against a corrupt non-SQLite stub (e.g. a 1-byte "\n" file) without
// ever touching a real SQLite database containing existing user/chat data.
function guardAgainstCorruptStub(filePath) {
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
        console.warn(`[NOVA AI] Removing invalid non-SQLite stub at ${filePath} (${stat.size} bytes)`);
        fs.unlinkSync(filePath);
      }
    }
  } catch (err) {
    console.warn('[NOVA AI] Could not check SQLite file header:', err.message);
  }
}

// Prefer Render persistent disk; never use a relative SQLite path in production.
const RENDER_DB_DIR = '/var/data';
const RENDER_DB_PATH = path.join(RENDER_DB_DIR, 'nova.db');
const LOCAL_DB_PATH = path.join(root, 'prisma', 'dev.db');

let dbFilePath;
if (fs.existsSync(RENDER_DB_DIR)) {
  dbFilePath = RENDER_DB_PATH;
  console.log(`[NOVA AI] Using Render disk database: ${dbFilePath}`);
} else {
  const prismaDir = path.dirname(LOCAL_DB_PATH);
  if (!fs.existsSync(prismaDir)) {
    fs.mkdirSync(prismaDir, { recursive: true });
  }
  dbFilePath = LOCAL_DB_PATH;
  console.log(`[NOVA AI] Using local/app database: ${dbFilePath}`);
}

guardAgainstCorruptStub(dbFilePath);

const DATABASE_URL = `file:${dbFilePath}`;
process.env.DATABASE_URL = DATABASE_URL;
console.log(`[NOVA AI] DATABASE_URL=${DATABASE_URL}`);

const standaloneDir = path.join(root, '.next', 'standalone');

function copyRecursiveIfNeeded(src, dest) {
  try {
    if (!fs.existsSync(src)) return;
    fs.cpSync(src, dest, { recursive: true, force: true });
  } catch (err) {
    console.warn(`[NOVA AI] Warning copying ${src}:`, err.message);
  }
}

// Standalone server needs static assets + prisma schema beside server.js
copyRecursiveIfNeeded(
  path.join(root, '.next', 'static'),
  path.join(standaloneDir, '.next', 'static')
);
copyRecursiveIfNeeded(path.join(root, 'public'), path.join(standaloneDir, 'public'));

try {
  const standalonePrismaDir = path.join(standaloneDir, 'prisma');
  if (!fs.existsSync(standalonePrismaDir)) {
    fs.mkdirSync(standalonePrismaDir, { recursive: true });
  }
  const schemaSource = path.join(root, 'prisma', 'schema.prisma');
  if (fs.existsSync(schemaSource)) {
    fs.copyFileSync(schemaSource, path.join(standalonePrismaDir, 'schema.prisma'));
  }
} catch (err) {
  console.warn('[NOVA AI] Warning copying Prisma schema:', err.message);
}

console.log(`[NOVA AI] Launching standalone server from ${standaloneDir}`);
const child = spawn('node', [serverPath], {
  cwd: standaloneDir,
  env: {
    ...process.env,
    PORT: String(PORT),
    HOSTNAME: HOST,
    NODE_ENV: 'production',
    DATABASE_URL,
    // Force same-origin frontend behavior if anything still reads this at runtime
    NEXT_PUBLIC_API_URL: '',
  },
  stdio: 'inherit',
});

child.on('error', (err) => {
  console.error('[NOVA AI] Failed to spawn standalone server:', err);
  process.exit(1);
});

child.on('exit', (code) => process.exit(code || 0));

process.on('SIGTERM', () => {
  console.log('[NOVA AI] Received SIGTERM, shutting down...');
  child.kill('SIGTERM');
});

process.on('SIGINT', () => {
  console.log('[NOVA AI] Received SIGINT, shutting down...');
  child.kill('SIGINT');
});
