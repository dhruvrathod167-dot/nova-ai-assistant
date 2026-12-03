const BASE = process.env.BASE_URL || 'http://localhost:3000';

async function req(method, path, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  try {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text.slice(0, 300) };
    }
    return { status: res.status, json };
  } finally {
    clearTimeout(timeout);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function main() {
  console.log('BASE', BASE);

  const health = await req('GET', '/api/health');
  console.log('GET /api/health', health.status, health.json);
  assert(health.status === 200, 'health should be 200');
  assert(health.json.database === 'ok', 'database should be ok');

  const email = `smoke_${Date.now()}@example.com`;
  const password = 'testpass123';

  const badLogin = await req('POST', '/api/auth/login', {
    body: { email, password: 'wrong-password' },
  });
  console.log('POST /api/auth/login (missing user)', badLogin.status, badLogin.json);
  assert(
    badLogin.status === 401 || badLogin.status === 500,
    'missing user should not succeed'
  );
  if (badLogin.status === 500) {
    throw new Error(`login returned 500: ${JSON.stringify(badLogin.json)}`);
  }

  const register = await req('POST', '/api/auth/register', {
    body: { email, password },
  });
  console.log('POST /api/auth/register', register.status, register.json);
  assert(register.status === 201 || register.status === 200, 'register should succeed');
  assert(typeof register.json.access_token === 'string', 'register must return access_token');

  const login = await req('POST', '/api/auth/login', {
    body: { email, password },
  });
  console.log('POST /api/auth/login', login.status, login.json);
  assert(login.status === 200, 'login should succeed');
  assert(typeof login.json.access_token === 'string', 'login must return access_token');

  const me = await req('GET', '/api/auth/me', { token: login.json.access_token });
  console.log('GET /api/auth/me', me.status, me.json);
  assert(me.status === 200, 'me should succeed with token');
  assert(me.json.email === email, 'me email should match');

  const invalid = await req('POST', '/api/auth/login', {
    body: { email, password: 'definitely-wrong' },
  });
  console.log('POST /api/auth/login (invalid)', invalid.status, invalid.json);
  assert(invalid.status === 401, 'invalid credentials should be 401');

  console.log('SMOKE OK');
}

main().catch((err) => {
  console.error('SMOKE FAILED', err);
  process.exit(1);
});
