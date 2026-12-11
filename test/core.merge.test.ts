// Two copies of the week, one on the phone and one on the server, have to come
// back together without losing a change (PLAN.md sections 7 and 12).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  markEaten,
  mergeWeek,
  moveDish,
  setCartDays,
  setEarlyTraining,
  setOption,
  setSwap,
  toggleSupplement,
  unmarkEaten,
} from '../core/week.ts';
import { mergePantry, setAtHome } from '../core/pantry.ts';
import { FRIDAY, MONDAY, freshWeek, pantryWith } from './helpers.ts';

const EARLY = '2026-12-11T08:00:00.000Z';
const LATE = '2026-12-11T20:00:00.000Z';

test('two edits to different days both survive', () => {
  const start = freshWeek();
  const phone = markEaten(start, MONDAY, 'comida', EARLY);
  const server = markEaten(start, '2026-12-08', 'cena', EARLY);
  const merged = mergeWeek(phone, server);
  assert.ok(merged.eaten[`${MONDAY}:comida`], 'the phone edit');
  assert.ok(merged.eaten['2026-12-08:cena'], 'the server edit');
});

test('the newer change to the same key wins', () => {
  const start = freshWeek();
  const phone = setOption(start, FRIDAY, 'breakfast', 'C', LATE);
  const server = setOption(start, FRIDAY, 'breakfast', 'B', EARLY);
  assert.equal(mergeWeek(phone, server).options[FRIDAY]?.breakfast, 'C');
  assert.equal(mergeWeek(server, phone).options[FRIDAY]?.breakfast, 'C', 'whichever way round');
});

test('a newer undo beats an older change', () => {
  const eaten = markEaten(freshWeek(), FRIDAY, 'cena', EARLY);
  const undone = unmarkEaten(eaten, FRIDAY, 'cena', LATE);
  assert.equal(mergeWeek(undone, eaten).eaten[`${FRIDAY}:cena`], undefined);
  assert.equal(mergeWeek(eaten, undone).eaten[`${FRIDAY}:cena`], undefined);
});

test('moves on different days both survive', () => {
  const start = freshWeek();
  const phone = moveDish(start, 'comida', 3, 2, EARLY);     // ñoquis to Wednesday
  const server = moveDish(start, 'cena', 6, 0, EARLY);      // Sunday dinner to Monday
  const merged = mergeWeek(phone, server);
  assert.equal(merged.days[2]?.comida, 'noquis-pisto');
  assert.equal(merged.days[3]?.comida, 'lomo-patata-judia');
  assert.equal(merged.days[0]?.cena, 'noquis-pavo');
  assert.equal(merged.days[6]?.cena, 'arroz-cubana');
});

test('swaps, supplements, early training and the cart all merge', () => {
  const start = freshWeek();
  let phone = setSwap(start, FRIDAY, 'comida', 'ternera', 'pollo', LATE);
  phone = toggleSupplement(phone, FRIDAY, 'creatina', LATE);
  let server = setEarlyTraining(start, FRIDAY, true, EARLY);
  server = setCartDays(server, ['2026-12-12', '2026-12-13'], EARLY);

  const merged = mergeWeek(phone, server);
  assert.deepEqual(merged.swaps[`${FRIDAY}:comida`], { ternera: 'pollo' });
  assert.deepEqual(merged.supplements[FRIDAY], ['creatina']);
  assert.equal(merged.earlyTraining[FRIDAY], true);
  assert.deepEqual(merged.cart.days, ['2026-12-12', '2026-12-13']);
});

test('the merge keeps the latest stamp per key, so merging twice is stable', () => {
  const start = freshWeek();
  const phone = markEaten(start, MONDAY, 'comida', LATE);
  const server = markEaten(start, '2026-12-09', 'comida', EARLY);
  const once = mergeWeek(phone, server);
  const twice = mergeWeek(once, server);
  assert.deepEqual(twice, once);
  assert.equal(once.updated[`eaten.${MONDAY}:comida`], LATE);
});

test('a document with no stamps at all loses nothing', () => {
  const plain = { ...freshWeek(), updated: {} };
  const withEaten = { ...plain, eaten: { [`${FRIDAY}:cena`]: { at: EARLY } } };
  assert.ok(mergeWeek(plain, withEaten).eaten[`${FRIDAY}:cena`]);
  assert.ok(mergeWeek(withEaten, plain).eaten[`${FRIDAY}:cena`]);
});

test('the pantry merges ingredient by ingredient', () => {
  const start = pantryWith('pollo');
  const phone = setAtHome(start, 'boniato', true, LATE);
  const server = setAtHome(start, 'ternera', true, EARLY);
  assert.deepEqual(mergePantry(phone, server).have, ['boniato', 'pollo', 'ternera']);

  // Taking something out later beats putting it in earlier.
  const added = setAtHome(start, 'merluza', true, EARLY);
  const removed = setAtHome(added, 'merluza', false, LATE);
  assert.ok(!mergePantry(removed, added).have.includes('merluza'));
  assert.ok(!mergePantry(added, removed).have.includes('merluza'));
});
