import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canSwap, convert, swapOptions, swapRuleText, swapSentence } from '../core/swaps.ts';
import { ingredient } from '../core/plan.ts';
import { emptyPantry } from '../core/pantry.ts';
import { lineOf, pantryWith, plan } from './helpers.ts';

const names = (options: { ingredient: string }[]) => options.map((o) => o.ingredient).sort();

test('tubers convert by the ratio printed in the plan', () => {
  assert.equal(convert(200, 'patata', 'noquis', plan), 100);
  assert.equal(convert(200, 'patata', 'boniato', plan), 150);
  assert.equal(convert(120, 'boniato', 'patata', plan), 160);
  assert.equal(convert(120, 'boniato', 'noquis', plan), 80);
  assert.equal(convert(100, 'noquis', 'patata', plan), 200);
});

test('cereals convert one to one', () => {
  assert.equal(convert(80, 'arroz-basmati', 'pasta-trigo-sarraceno', plan), 80);
  assert.equal(convert(80, 'pasta-trigo-sarraceno', 'quinoa', plan), 80);
  assert.equal(convert(60, 'arroz-basmati', 'cuscus', plan), 60);
});

test('meats convert one to one and white fish takes 50 g more', () => {
  assert.equal(convert(150, 'ternera', 'pollo', plan), 150);
  assert.equal(convert(150, 'ternera', 'salmon', plan), 150);
  assert.equal(convert(150, 'ternera', 'merluza', plan), 200);
  assert.equal(convert(230, 'dorada', 'merluza', plan), 230);
  assert.equal(convert(230, 'dorada', 'pollo', plan), 180);
  assert.equal(convert(200, 'merluza', 'pavo', plan), 150);
});

test('fish stay in their family, and nothing crosses a swap class', () => {
  assert.equal(convert(150, 'salmon', 'merluza', plan), null, 'oily for white');
  assert.equal(convert(230, 'dorada', 'salmon', plan), null, 'white for oily');
  assert.equal(convert(150, 'salmon', 'caballa', plan), 150, 'oily for oily');
  assert.equal(convert(150, 'ternera', 'patata', plan), null, 'protein for tuber');
  assert.equal(convert(80, 'arroz-basmati', 'patata', plan), null, 'cereal for tuber');
  assert.equal(convert(150, 'ternera', 'huevo', plan), null, 'huevo swaps nothing');
  assert.ok(!canSwap(ingredient(plan, 'salmon'), ingredient(plan, 'salmon')), 'not itself');
});

test('vegetables stay al gusto', () => {
  assert.equal(convert(null, 'judia-verde', 'trigueros', plan), null);
  const options = swapOptions(plan, lineOf('lomo-patata-judia', 'judia-verde'), emptyPantry());
  assert.ok(options.length > 0);
  for (const option of options) {
    assert.equal(option.qty, null, `${option.ingredient} should stay al gusto`);
    assert.equal(option.unit, 'free');
  }
});

test('salmón offers oily fish and meats, never white fish', () => {
  const options = swapOptions(plan, lineOf('salmon-caprese', 'salmon'), emptyPantry());
  assert.deepEqual(names(options), ['atun-fresco', 'caballa', 'lomo', 'pavo', 'pollo', 'ternera']);
  for (const option of options) assert.equal(option.qty, 150);
});

test('merluza offers white fish at the same weight and meat with 50 g less', () => {
  const line = { ingredient: 'merluza', qty: 200, unit: 'g' as const };
  const options = swapOptions(plan, line, emptyPantry());
  const byId = new Map(options.map((o) => [o.ingredient, o]));
  assert.equal(byId.get('dorada')?.qty, 200);
  assert.equal(byId.get('bacalao')?.qty, 200);
  assert.equal(byId.get('pollo')?.qty, 150);
  assert.equal(byId.get('pollo')?.delta, -50);
  assert.equal(byId.get('salmon'), undefined, 'oily fish is not an option for white fish');
});

test('the dorada of Tuesday can become any meat, 50 g less', () => {
  const options = swapOptions(plan, lineOf('dorada-tzatziki', 'dorada'), emptyPantry());
  const byId = new Map(options.map((o) => [o.ingredient, o]));
  assert.equal(byId.get('merluza')?.qty, 230);
  assert.equal(byId.get('pollo')?.qty, 180);
  assert.equal(byId.get('salmon'), undefined);
});

test('what is at home comes first in the sheet', () => {
  const options = swapOptions(plan, lineOf('contramuslo-boniato', 'boniato'), pantryWith('patata'));
  assert.equal(options[0]?.ingredient, 'patata');
  assert.equal(options[0]?.atHome, true);
  assert.equal(options[0]?.qty, 160);
  assert.equal(options[1]?.atHome, false);
});

test('ingredients outside a swap class offer nothing', () => {
  assert.deepEqual(swapOptions(plan, lineOf('poke-bowl', 'huevo'), emptyPantry()), []);
  assert.deepEqual(swapOptions(plan, lineOf('poke-bowl', 'garbanzo'), emptyPantry()), []);
});

test('the gluten-free flag travels with the option', () => {
  const options = swapOptions(plan, lineOf('bolonesa', 'pasta-trigo-sarraceno'), emptyPantry());
  const byId = new Map(options.map((o) => [o.ingredient, o]));
  assert.equal(byId.get('quinoa')?.glutenFree, true);
  assert.equal(byId.get('cuscus')?.glutenFree, false);
});

test('the rule text and the button copy are the plan in words', () => {
  assert.equal(
    swapRuleText(plan, lineOf('pasta-caprese', 'ternera')),
    'Tu plan permite otra proteína en la misma cantidad. Si es pescado blanco, 50 g más.',
  );
  assert.match(swapRuleText(plan, lineOf('salmon-caprese', 'salmon')), /pescado azul/);
  assert.equal(
    swapRuleText(plan, lineOf('contramuslo-boniato', 'boniato')),
    '200 g de patata son 100 g de ñoquis o 150 g de boniato.',
  );
  const line = lineOf('contramuslo-boniato', 'boniato');
  const patata = swapOptions(plan, line, pantryWith('patata'))[0];
  assert.ok(patata);
  assert.equal(swapSentence(plan, line, patata), 'Cambia el boniato por 160 g de patata');
});
