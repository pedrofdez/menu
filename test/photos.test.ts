// One photo per dish, named after it: the app asks for /photos/<dish id>.jpg,
// and for /photos/thumbs/<dish id>.jpg where the picture is small. The three
// fixed meals use the meal's own name. Nothing else is allowed in there, so a
// renamed dish cannot quietly orphan its photo, and web/ui/photo.ts (which
// cannot list a directory) cannot drift from what was actually committed.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { loadPlan } from '../core/plan.ts';
import { hasPhoto, photoSrc } from '../web/ui/photo.ts';

const plan = loadPlan(
  JSON.parse(readFileSync(new URL('../data/plan-nov26.json', import.meta.url), 'utf8')),
);
const dir = new URL('../web/photos/', import.meta.url);
const thumbs = new URL('thumbs/', dir);
const jpegs = (at: URL): string[] =>
  readdirSync(at).filter((name) => name.endsWith('.jpg')).sort();

const files = jpegs(dir);
const MEALS = ['desayuno', 'almuerzo', 'comida', 'merienda', 'cena'];

test('every photo is named after the dish or the meal it shows', () => {
  const known = new Set([...plan.dishes.map((dish) => dish.id), ...MEALS]);
  assert.ok(files.length > 0, 'web/photos is empty');
  for (const file of files) {
    assert.match(file, /^[a-z0-9-]+\.jpg$/, `${file}: lowercase, kebab-case, .jpg`);
    assert.ok(known.has(file.replace(/\.jpg$/, '')), `${file} matches no dish id and no meal`);
  }
});

test('every photo has a thumbnail, and nothing else does', () => {
  assert.deepEqual(jpegs(thumbs), files);
});

test('the app knows exactly the photos that exist', () => {
  const have = new Set(files.map((file) => file.replace(/\.jpg$/, '')));
  for (const id of [...plan.dishes.map((dish) => dish.id), ...MEALS]) {
    assert.equal(hasPhoto(id), have.has(id), `web/ui/photo.ts disagrees about ${id}`);
  }
  assert.equal(hasPhoto('nothing-like-this'), false);
  assert.equal(photoSrc('bolonesa', 'full'), '/photos/bolonesa.jpg');
  assert.equal(photoSrc('bolonesa', 'thumb'), '/photos/thumbs/bolonesa.jpg');
});

test('the photos are JPEGs a phone can open on mobile data', () => {
  const jpeg = (at: URL, file: string): number => {
    const head = [...readFileSync(new URL(file, at)).subarray(0, 3)];
    assert.deepEqual(head, [0xff, 0xd8, 0xff], `${file} is not a JPEG`);
    return statSync(new URL(file, at)).size;
  };
  for (const file of files) {
    assert.ok(jpeg(dir, file) < 400_000, `${file} is too heavy for a header`);
    assert.ok(jpeg(thumbs, file) < 60_000, `thumbs/${file} is too heavy for a list`);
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
