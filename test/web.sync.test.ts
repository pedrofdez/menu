import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSync, type Request, type Response } from '../web/sync.ts';
import { markEaten, setOption, type WeekDoc } from '../core/week.ts';
import { setAtHome, type PantryDoc } from '../core/pantry.ts';
import { FRIDAY, MONDAY, WEEK, freshWeek, pantryWith } from './helpers.ts';

const EARLY = '2026-12-11T08:00:00.000Z';
const LATE = '2026-12-11T20:00:00.000Z';

interface Harness {
  sync: ReturnType<typeof createSync>;
  calls: { method: string; path: string; body?: unknown }[];
  local: { weekKey: string; week: WeekDoc; pantry: PantryDoc };
}

function harness(reply: (method: string, path: string, body: unknown, n: number) => Response): Harness {
  const local = { weekKey: WEEK, week: freshWeek(), pantry: pantryWith('pollo') };
  const calls: Harness['calls'] = [];
  const request: Request = async (method, path, body) => {
    calls.push({ method, path, body });
    return reply(method, path, body, calls.length);
  };
  const sync = createSync({
    request,
    read: () => local,
    write: (patch) => Object.assign(local, patch),
    delay: 10,
  });
  return { sync, calls, local };
}

test('a push sends the document with the revision it was based on', async () => {
  const h = harness(() => ({ status: 200, body: { rev: 1 } }));
  h.sync.push();
  await h.sync.flush();
  assert.deepEqual(h.calls.map((c) => `${c.method} ${c.path}`), [
    `PUT /api/week/${WEEK}`,
    'PUT /api/pantry',
  ]);
  assert.equal((h.calls[0]?.body as { baseRev: number }).baseRev, 0, 'nothing known yet');
  assert.equal(h.sync.state(), 'idle');

  h.sync.push();
  await h.sync.flush();
  assert.equal((h.calls[2]?.body as { baseRev: number }).baseRev, 1, 'the revision the server gave');
});

test('a pull merges the server copy into the phone', async () => {
  const remote = markEaten(freshWeek(), MONDAY, 'comida', LATE);
  const h = harness((method, path) => {
    if (path === '/api/pantry') return { status: 200, body: { doc: pantryWith('ternera'), rev: 4 } };
    return { status: 200, body: { doc: remote, rev: 7 } };
  });
  h.local.week = markEaten(h.local.week, FRIDAY, 'cena', EARLY);

  await h.sync.pull();
  assert.ok(h.local.week.eaten[`${MONDAY}:comida`], 'what the server had');
  assert.ok(h.local.week.eaten[`${FRIDAY}:cena`], 'and what the phone had');
  assert.deepEqual(h.local.pantry.have, ['pollo', 'ternera']);

  h.sync.push();
  await h.sync.flush();
  assert.equal((h.calls[2]?.body as { baseRev: number }).baseRev, 7, 'pushes against what it pulled');
});

test('nothing on the server yet is not an error', async () => {
  const h = harness(() => ({ status: 404, body: { error: 'no week yet' } }));
  await h.sync.pull();
  assert.equal(h.sync.state(), 'idle');
  assert.deepEqual(h.local.week, freshWeek(), 'the phone copy is untouched');
});

test('a stale revision is merged and pushed again', async () => {
  const remote = setOption(freshWeek(), MONDAY, 'breakfast', 'C', LATE);
  let pushes = 0;
  const h = harness((method, path, body) => {
    if (method !== 'PUT') return { status: 404, body: null };
    if (path !== `/api/week/${WEEK}`) return { status: 200, body: { rev: 1 } };
    pushes += 1;
    if (pushes === 1) return { status: 409, body: { doc: remote, rev: 9 } };
    return { status: 200, body: { rev: 10 } };
  });
  h.local.week = markEaten(h.local.week, FRIDAY, 'cena', EARLY);

  h.sync.push();
  await h.sync.flush();

  assert.equal(pushes, 2, 'it tried again after merging');
  assert.ok(h.local.week.eaten[`${FRIDAY}:cena`], 'the local change survived');
  assert.equal(h.local.week.options[MONDAY]?.breakfast, 'C', 'and so did the server one');
  const retried = h.calls.find((c, i) => i > 0 && c.path === `/api/week/${WEEK}`);
  assert.equal((retried?.body as { baseRev: number }).baseRev, 9);
  assert.equal(h.sync.state(), 'idle');
});

test('no signal means offline, and the change is kept for later', async () => {
  let online = false;
  const h = harness(() => {
    if (!online) throw new Error('network down');
    return { status: 200, body: { rev: 3 } };
  });
  h.sync.push();
  await h.sync.flush();
  assert.equal(h.sync.state(), 'offline');

  online = true;
  h.sync.push();
  await h.sync.flush();
  assert.equal(h.sync.state(), 'idle', 'back online, the change goes up');
});

test('a 401 stops the pushing and asks for Face ID', async () => {
  const h = harness(() => ({ status: 401, body: { error: 'sign in first' } }));
  h.sync.push();
  await h.sync.flush();
  assert.equal(h.sync.state(), 'needs-auth');
  const before = h.calls.length;
  h.sync.push();
  await h.sync.flush();
  assert.equal(h.calls.length, before, 'and it stops trying until he signs in');
});

test('a run of changes is one push', async () => {
  const h = harness(() => ({ status: 200, body: { rev: 1 } }));
  h.sync.push();
  h.sync.push();
  h.sync.push();
  await h.sync.flush();
  assert.equal(h.calls.length, 2, 'one week push and one pantry push');
});
