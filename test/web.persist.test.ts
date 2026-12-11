import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSaver, loadSaved, PANTRY_SLOT, weekSlot, type Backend } from '../web/persist.ts';
import { markEaten, toggleSupplement } from '../core/week.ts';
import { setAtHome } from '../core/pantry.ts';
import { AT, FRIDAY, WEEK, freshWeek, pantryWith } from './helpers.ts';

function fakeBackend(): Backend & { store: Map<string, unknown>; writes: number } {
  const store = new Map<string, unknown>();
  const backend = {
    store,
    writes: 0,
    async get<T>(key: string): Promise<T | undefined> {
      return store.get(key) as T | undefined;
    },
    async set(key: string, value: unknown): Promise<void> {
      backend.writes += 1;
      store.set(key, value);
    },
  };
  return backend;
}

test('nothing saved yet means nothing comes back', async () => {
  const saved = await loadSaved(fakeBackend(), WEEK);
  assert.equal(saved.week, undefined);
  assert.equal(saved.pantry, undefined);
});

test('the week and the pantry come back under their own keys', async () => {
  const backend = fakeBackend();
  const week = markEaten(freshWeek(), FRIDAY, 'comida', AT);
  const pantry = pantryWith('pollo');
  backend.store.set(weekSlot(WEEK), week);
  backend.store.set(PANTRY_SLOT, pantry);

  const saved = await loadSaved(backend, WEEK);
  assert.deepEqual(saved.week, week);
  assert.deepEqual(saved.pantry, pantry);
  assert.equal((await loadSaved(backend, '2026-W51')).week, undefined, 'each week has its own slot');
});

test('a run of taps is one write, not five', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const backend = fakeBackend();
  const saver = createSaver(backend, 400);

  let week = freshWeek();
  for (const id of ['creatina', 'magnesio', 'd3k2']) {
    week = toggleSupplement(week, FRIDAY, id, AT);
    saver.save(WEEK, week, null);
  }
  assert.equal(backend.writes, 0, 'nothing written while he is still tapping');
  assert.ok(saver.pending());

  t.mock.timers.tick(399);
  assert.equal(backend.writes, 0);
  t.mock.timers.tick(2);
  await saver.flush();

  assert.equal(backend.writes, 1, 'one write for the three taps');
  assert.deepEqual(backend.store.get(weekSlot(WEEK)), week);
});

test('the week and the pantry are written together but kept apart', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const backend = fakeBackend();
  const saver = createSaver(backend, 400);
  const week = markEaten(freshWeek(), FRIDAY, 'cena', AT);
  const pantry = setAtHome(pantryWith('pollo'), 'boniato', true, AT);

  saver.save(WEEK, week, pantry);
  t.mock.timers.tick(401);
  await saver.flush();

  assert.equal(backend.writes, 2);
  assert.deepEqual(backend.store.get(weekSlot(WEEK)), week);
  assert.deepEqual(backend.store.get(PANTRY_SLOT), pantry);
});

test('flush writes immediately, and leaves nothing pending', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const backend = fakeBackend();
  const saver = createSaver(backend, 10_000);
  saver.save(WEEK, freshWeek(), null);
  await saver.flush();
  assert.equal(backend.writes, 1, 'a long pause does not delay a flush');
  assert.ok(!saver.pending());
  await saver.flush();
  assert.equal(backend.writes, 1, 'and flushing again writes nothing');
});
