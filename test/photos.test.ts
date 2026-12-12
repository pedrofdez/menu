// One photo per dish, named after it: Hoy asks for /photos/<dish id>.jpg, and
// the three fixed meals use the meal's own name. Nothing else is allowed in
// there, so a renamed dish cannot quietly orphan its photo, and web/ui/photo.ts
// (which cannot list a directory) cannot drift from what was committed.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { loadPlan } from '../core/plan.ts';
import { hasPhoto, photoSrc } from '../web/ui/photo.ts';

const plan = loadPlan(
  JSON.parse(readFileSync(new URL('../data/plan-nov26.json', import.meta.url), 'utf8')),
);
const dir = new URL('../web/photos/', import.meta.url);
const files = readdirSync(dir).filter((name) => name.endsWith('.jpg')).sort();
const MEALS = ['desayuno', 'almuerzo', 'comida', 'merienda', 'cena'];

test('every photo is named after the dish or the meal it shows', () => {
  const known = new Set([...plan.dishes.map((dish) => dish.id), ...MEALS]);
  assert.ok(files.length > 0, 'web/photos is empty');
  for (const file of files) {
    assert.match(file, /^[a-z0-9-]+\.jpg$/, `${file}: lowercase, kebab-case, .jpg`);
    assert.ok(known.has(file.replace(/\.jpg$/, '')), `${file} matches no dish id and no meal`);
  }
});

test('the app knows exactly the photos that exist', () => {
  const have = new Set(files.map((file) => file.replace(/\.jpg$/, '')));
  for (const id of [...plan.dishes.map((dish) => dish.id), ...MEALS]) {
    assert.equal(hasPhoto(id), have.has(id), `web/ui/photo.ts disagrees about ${id}`);
  }
  assert.equal(hasPhoto('nothing-like-this'), false);
  assert.equal(photoSrc('bolonesa'), '/photos/bolonesa.jpg');
});

test('the photos are JPEGs a phone can open on mobile data', () => {
  for (const file of files) {
    const head = [...readFileSync(new URL(file, dir)).subarray(0, 3)];
    assert.deepEqual(head, [0xff, 0xd8, 0xff], `${file} is not a JPEG`);
    assert.ok(statSync(new URL(file, dir)).size < 400_000, `${file} is too heavy for a header`);
  }
});

test('every dish has its photo', () => {
  const have = new Set(files.map((file) => file.replace(/\.jpg$/, '')));
  const missing = plan.dishes
    .filter((dish) => dish.id !== 'libre' && !have.has(dish.id))
    .map((dish) => dish.id);
  // 'libre' is a night off, so it is the only one that never gets one.
  assert.deepEqual(missing, [], 'a dish with no photo falls back to the plate circle');
});
