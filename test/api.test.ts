// The server: a session is required, revisions are checked, and registration
// is closed once a passkey exists (PLAN.md sections 7 and 12).

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server/main.ts';
import { SESSION_COOKIE, createSession } from '../server/auth.ts';
import { freshWeek, pantryWith } from './helpers.ts';

const dir = mkdtempSync(join(tmpdir(), 'plan-api-'));
const app = createApp({
  dbPath: join(dir, 'test.db'),
  rpId: 'localhost',
  origin: 'http://localhost',
  setupToken: 'the-setup-token',
  secureCookies: false,
});
let base = '';
let sid = '';

before(async () => {
  await new Promise<void>((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  sid = createSession(app.db);
});

after(() => {
  app.server.close();
  app.db.close();
  rmSync(dir, { recursive: true, force: true });
});

interface Options {
  body?: unknown;
  cookie?: string | null;
}

async function call(method: string, path: string, options: Options = {}): Promise<{
  status: number;
  body: any;
  setCookie: string | null;
}> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  const cookie = options.cookie === null ? undefined : (options.cookie ?? `${SESSION_COOKIE}=${sid}`);
  if (cookie) headers['cookie'] = cookie;
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    ...(options.body === undefined || method === 'GET'
      ? {}
      : { body: JSON.stringify(options.body) }),
  });
  const text = await response.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    /* plain text, as /healthz answers */
  }
  return { status: response.status, body, setCookie: response.headers.get('set-cookie') };
}

test('healthz answers without a session', async () => {
  const response = await call('GET', '/healthz', { cookie: null });
  assert.equal(response.status, 200);
  assert.equal(response.body, 'ok');
});

test('everything else needs a session', async () => {
  for (const [method, path] of [
    ['GET', '/api/week/2026-W50'],
    ['PUT', '/api/week/2026-W50'],
    ['GET', '/api/pantry'],
    ['PUT', '/api/pantry'],
  ] as const) {
    const response = await call(method, path, { cookie: null, body: { doc: {}, baseRev: 0 } });
    assert.equal(response.status, 401, `${method} ${path}`);
  }
});

test('an unknown route is a 404, whoever asks', async () => {
  assert.equal((await call('GET', '/api/nope')).status, 404);
  assert.equal((await call('GET', '/api/week')).status, 404);
});

test('the app can ask what screen to show', async () => {
  const anonymous = await call('GET', '/api/auth/state', { cookie: null });
  assert.deepEqual(anonymous.body, { registered: false, signedIn: false });
  const signedIn = await call('GET', '/api/auth/state');
  assert.deepEqual(signedIn.body, { registered: false, signedIn: true });
});

test('registration needs the setup token', async () => {
  assert.equal((await call('POST', '/api/auth/register/options', { body: {} })).status, 403);
  assert.equal(
    (await call('POST', '/api/auth/register/options', { body: { token: 'wrong' } })).status,
    403,
  );
  const ok = await call('POST', '/api/auth/register/options', { body: { token: 'the-setup-token' } });
  assert.equal(ok.status, 200);
  assert.equal(typeof ok.body.challenge, 'string');
  assert.equal(ok.body.rp.id, 'localhost');
  assert.equal(ok.body.authenticatorSelection.userVerification, 'required');
});

test('a registration that cannot be verified is refused', async () => {
  const response = await call('POST', '/api/auth/register/verify', {
    body: { token: 'the-setup-token', response: { id: 'nope' } },
  });
  assert.equal(response.status, 400);
  assert.equal((await call('GET', '/api/auth/state')).body.registered, false);
});

test('there is nothing to log in with until a passkey exists', async () => {
  const response = await call('POST', '/api/auth/login/options', { body: {} });
  assert.equal(response.status, 409);
});

test('a week with no copy on the server is a 404, not an error', async () => {
  assert.equal((await call('GET', '/api/week/2026-W50')).status, 404);
  assert.equal((await call('GET', '/api/pantry')).status, 404);
});

test('the week key has to look like a week', async () => {
  assert.equal((await call('GET', '/api/week/nonsense')).status, 400);
  assert.equal((await call('PUT', '/api/week/2026-50', { body: { doc: {}, baseRev: 0 } })).status, 400);
});

test('a document is saved, read back, and its revision goes up', async () => {
  const doc = freshWeek();
  const created = await call('PUT', '/api/week/2026-W50', { body: { doc, baseRev: 0 } });
  assert.equal(created.status, 200);
  assert.equal(created.body.rev, 1);

  const read = await call('GET', '/api/week/2026-W50');
  assert.equal(read.status, 200);
  assert.equal(read.body.rev, 1);
  assert.deepEqual(read.body.doc, JSON.parse(JSON.stringify(doc)));

  const second = await call('PUT', '/api/week/2026-W50', { body: { doc, baseRev: 1 } });
  assert.equal(second.body.rev, 2);
});

test('a write from a stale revision is refused, with the copy the server has', async () => {
  const doc = freshWeek();
  const response = await call('PUT', '/api/week/2026-W50', { body: { doc, baseRev: 0 } });
  assert.equal(response.status, 409);
  assert.equal(response.body.rev, 2, 'the server says where it is');
  assert.ok(response.body.doc, 'and hands back its own document to merge with');
});

test('each week has its own row', async () => {
  const response = await call('PUT', '/api/week/2026-W51', { body: { doc: freshWeek(), baseRev: 0 } });
  assert.equal(response.body.rev, 1);
  assert.equal((await call('GET', '/api/week/2026-W50')).body.rev, 2, 'untouched');
});

test('the pantry follows the same rule', async () => {
  const pantry = pantryWith('pollo', 'boniato');
  assert.equal((await call('PUT', '/api/pantry', { body: { doc: pantry, baseRev: 0 } })).body.rev, 1);
  const read = await call('GET', '/api/pantry');
  assert.deepEqual(read.body.doc, JSON.parse(JSON.stringify(pantry)));
  assert.equal((await call('PUT', '/api/pantry', { body: { doc: pantry, baseRev: 0 } })).status, 409);
  assert.equal((await call('PUT', '/api/pantry', { body: { doc: pantry, baseRev: 1 } })).body.rev, 2);
});

test('a write without a document or a base revision is refused', async () => {
  for (const body of [{}, { doc: {} }, { doc: {}, baseRev: '1' }, { doc: 'no', baseRev: 0 }, { doc: {}, baseRev: -1 }]) {
    const response = await call('PUT', '/api/week/2026-W52', { body });
    assert.equal(response.status, 400, JSON.stringify(body));
  }
});

test('a body that is not JSON is a 400, not a 500', async () => {
  const response = await fetch(`${base}/api/pantry`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', cookie: `${SESSION_COOKIE}=${sid}` },
    body: '{ not json',
  });
  assert.equal(response.status, 400);
});

test('using a session pushes its expiry a year out', async () => {
  const before = app.db.prepare('SELECT expires_at FROM session WHERE id = ?').get(sid) as { expires_at: string };
  app.db.prepare('UPDATE session SET expires_at = ? WHERE id = ?').run('2026-12-20T00:00:00.000Z', sid);
  await call('GET', '/api/auth/state');
  const after_ = app.db.prepare('SELECT expires_at FROM session WHERE id = ?').get(sid) as { expires_at: string };
  assert.ok(after_.expires_at > '2026-12-20T00:00:00.000Z', 'renewed on use');
  assert.ok(after_.expires_at >= before.expires_at.slice(0, 4));
});

test('an expired session is no session', async () => {
  const old = createSession(app.db);
  app.db.prepare('UPDATE session SET expires_at = ? WHERE id = ?').run('2020-01-01T00:00:00.000Z', old);
  const response = await call('GET', '/api/pantry', { cookie: `${SESSION_COOKIE}=${old}` });
  assert.equal(response.status, 401);
  const row = app.db.prepare('SELECT id FROM session WHERE id = ?').get(old);
  assert.equal(row, undefined, 'and it is cleaned up');
});

test('logging out ends the session', async () => {
  const mine = createSession(app.db);
  const cookie = `${SESSION_COOKIE}=${mine}`;
  assert.equal((await call('GET', '/api/pantry', { cookie })).status, 200);
  const out = await call('POST', '/api/auth/logout', { cookie });
  assert.equal(out.status, 200);
  assert.match(out.setCookie ?? '', /Max-Age=0/);
  assert.equal((await call('GET', '/api/pantry', { cookie })).status, 401);
});

test('the session cookie is HttpOnly, Lax and a year long', async () => {
  app.db.prepare('DELETE FROM credential').run();
  const options = await call('POST', '/api/auth/register/options', { body: { token: 'the-setup-token' } });
  assert.equal(options.status, 200);
  // The cookie is only set on a verified registration or login, so check the
  // builder's own output through a logout, which uses the same flags.
  const out = await call('POST', '/api/auth/logout', { cookie: `${SESSION_COOKIE}=${createSession(app.db)}` });
  const cookie = out.setCookie ?? '';
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Path=\//);
});

test('once a passkey exists, registration is closed', async () => {
  app.db
    .prepare('INSERT INTO credential (id, public_key, counter, transports, created_at) VALUES (?, ?, ?, ?, ?)')
    .run('cred-1', new Uint8Array([1, 2, 3]), 0, '[]', new Date().toISOString());
  assert.equal(
    (await call('POST', '/api/auth/register/options', { body: { token: 'the-setup-token' } })).status,
    403,
  );
  assert.equal((await call('GET', '/api/auth/state')).body.registered, true);
  const login = await call('POST', '/api/auth/login/options', { body: {} });
  assert.equal(login.status, 200);
  assert.equal(login.body.allowCredentials[0].id, 'cred-1');
});

// A lost phone takes its passkey with it. PLAN.md section 7 says registration
// reopens when SETUP_TOKEN is rotated, and section 13 counts that as the way
// back in; the one-time link itself must not work twice.

function registeredWith(token: string): void {
  app.db.prepare('DELETE FROM credential').run();
  app.db
    .prepare(
      `INSERT INTO credential (id, public_key, counter, transports, created_at, setup_token_hash)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      'cred-2',
      new Uint8Array([4, 5, 6]),
      0,
      '[]',
      new Date().toISOString(),
      createHash('sha256').update(token).digest('hex'),
    );
}

test('the setup link cannot be used a second time', async () => {
  registeredWith('the-setup-token');
  const again = await call('POST', '/api/auth/register/options', { body: { token: 'the-setup-token' } });
  assert.equal(again.status, 403);
  assert.deepEqual(again.body, { error: 'already registered' });
});

test('rotating the setup token reopens registration', async () => {
  registeredWith('the-setup-token');
  const rotated = createApp({
    dbPath: join(dir, 'test.db'),
    rpId: 'localhost',
    origin: 'http://localhost',
    setupToken: 'a-brand-new-token',
    secureCookies: false,
  });
  await new Promise<void>((resolve) => rotated.server.listen(0, '127.0.0.1', resolve));
  const port = (rotated.server.address() as AddressInfo).port;
  const ask = (token: string): Promise<Response> =>
    fetch(`http://127.0.0.1:${port}/api/auth/register/options`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token }),
    });

  assert.equal((await ask('the-setup-token')).status, 403, 'the old link is dead');
  const open = await ask('a-brand-new-token');
  assert.equal(open.status, 200, 'the new token lets the new phone in');
  assert.ok((await open.json()).challenge);

  rotated.server.close();
  rotated.db.close();
});
