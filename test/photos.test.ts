// One photo per dish, named after it: the app finds a picture at
// /photos/<dish id>.jpg, and the three that show a whole meal at
// /photos/<meal>.jpg. Nothing else is allowed in there, so a renamed dish
// cannot quietly orphan its photo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { loadPlan } from '../core/plan.ts';

const plan = loadPlan(
  JSON.parse(readFileSync(new URL('../data/plan-nov26.json', import.meta.url), 'utf8')),
);
const dir = new URL('../web/photos/', import.meta.url);
const files = readdirSync(dir).filter((name) => !name.startsWith('.'));
const MEALS = ['desayuno', 'almuerzo', 'comida', 'merienda', 'cena'];

test('every photo is named after the dish or the meal it shows', () => {
  const known = new Set([...plan.dishes.map((dish) => dish.id), ...MEALS]);
  assert.ok(files.length > 0, 'web/photos is empty');
  for (const file of files) {
    assert.match(file, /^[a-z0-9-]+\.jpg$/, `${file}: lowercase, kebab-case, .jpg`);
    assert.ok(known.has(file.replace(/\.jpg$/, '')), `${file} matches no dish id and no meal`);
  }
});

test('the photos are JPEGs a phone can open on mobile data', () => {
  for (const file of files) {
    const bytes = statSync(new URL(file, dir)).size;
    assert.ok(bytes < 400_000, `${file} is ${Math.round(bytes / 1024)} kB, too heavy`);
    const head = [...readFileSync(new URL(file, dir)).subarray(0, 3)];
    assert.deepEqual(head, [0xff, 0xd8, 0xff], `${file} is not a JPEG`);
  }
});

test('the dishes still without a photo are the ones we know about', () => {
  const have = new Set(files.map((file) => file.replace(/\.jpg$/, '')));
  const missing = plan.dishes
    .filter((dish) => dish.id !== 'libre' && !have.has(dish.id))
    .map((dish) => dish.id);
  // 'libre' is a night off, so it never gets one.
  assert.deepEqual(missing, ['burger-cabra'], 'photo added? then shorten this list');
});
