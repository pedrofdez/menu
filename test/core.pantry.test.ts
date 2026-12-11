import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cookable,
  cookableText,
  despensaSummary,
  emptyPantry,
  hasAtHome,
  isStaple,
  neededLines,
  pantrySections,
  relevantIngredients,
  setAtHome,
  togglePantry,
} from '../core/pantry.ts';
import { dish, ingredient } from '../core/plan.ts';
import { AT, pantryWith, plan } from './helpers.ts';

const contramuslo = dish(plan, 'contramuslo-boniato');
const caprese = dish(plan, 'pasta-caprese');

test('the pantry is a list of what is at home', () => {
  let pantry = emptyPantry();
  assert.ok(!hasAtHome(pantry, 'pollo'));
  pantry = setAtHome(pantry, 'pollo', true, AT);
  assert.ok(hasAtHome(pantry, 'pollo'));
  assert.equal(pantry.updated['pollo'], AT);
  pantry = setAtHome(pantry, 'pollo', true, AT);
  assert.deepEqual(pantry.have, ['pollo'], 'no duplicates');
  pantry = togglePantry(pantry, 'pollo', AT);
  assert.deepEqual(pantry.have, []);
});

test('spices and AOVE are cupboard staples, a fresh sauce is not', () => {
  assert.ok(isStaple(ingredient(plan, 'aove')));
  assert.ok(isStaple(ingredient(plan, 'oregano')));
  assert.ok(isStaple(ingredient(plan, 'salsa-tomate')));
  assert.ok(!isStaple(ingredient(plan, 'tzatziki')), 'bought fresh, in the dairy aisle');
  assert.ok(!isStaple(ingredient(plan, 'albahaca')));
  assert.ok(!isStaple(ingredient(plan, 'ternera')));
  // The staples drop out of what a dish needs in the house.
  assert.deepEqual(
    neededLines(plan, dish(plan, 'bolonesa')).map((l) => l.ingredient),
    ['pasta-trigo-sarraceno', 'ternera', 'verduras'],
  );
});

test('a dish is ready when everything it needs is at home', () => {
  const pantry = pantryWith('pollo', 'boniato', 'trigueros');
  assert.deepEqual(cookable(plan, contramuslo, pantry), { kind: 'ready' });
  assert.equal(cookableText(plan, contramuslo, pantry), 'Tienes todo lo que necesitas');
});

test('one missing ingredient with a swap at home is "one swap away"', () => {
  const pantry = pantryWith('pollo', 'trigueros', 'patata');
  const state = cookable(plan, contramuslo, pantry);
  assert.equal(state.kind, 'oneSwap');
  if (state.kind !== 'oneSwap') return;
  assert.equal(state.line.ingredient, 'boniato');
  assert.equal(state.option.ingredient, 'patata');
  assert.equal(state.option.qty, 160);
  assert.equal(cookableText(plan, contramuslo, pantry), 'Cambia el boniato por 160 g de patata');
});

test('one missing ingredient with nothing to swap it for is missing', () => {
  const pantry = pantryWith('pollo', 'boniato');
  const state = cookable(plan, contramuslo, pantry);
  assert.equal(state.kind, 'missing');
  if (state.kind !== 'missing') return;
  assert.deepEqual(state.items.map((i) => i.id), ['trigueros']);
  assert.equal(cookableText(plan, contramuslo, pantry), 'Te faltan espárragos trigueros');
});

test('two or more missing ingredients are counted, never swapped', () => {
  const pantry = pantryWith('pollo', 'patata', 'noquis');
  const state = cookable(plan, caprese, pantry);
  assert.equal(state.kind, 'missing');
  assert.equal(cookableText(plan, caprese, pantry), 'Te faltan 5 cosas');
  assert.equal(cookableText(plan, caprese, emptyPantry()), 'Te faltan 5 cosas');
});

test('the Despensa sentence counts what can be cooked now and with one change', () => {
  const dishes = [contramuslo, caprese, dish(plan, 'poke-bowl')];
  assert.equal(
    despensaSummary(plan, dishes, pantryWith('pollo', 'boniato', 'trigueros', 'patata')),
    'Con lo que tienes puedes cocinar 1 de los platos que quedan.',
  );
  assert.equal(
    despensaSummary(plan, dishes, emptyPantry()),
    'Con lo que tienes no puedes hacer ninguno de los platos que quedan.',
  );
  const almost = pantryWith(
    'pollo', 'boniato', 'trigueros',           // contramuslo: ready
    'pasta-trigo-sarraceno', 'cherry', 'mozzarella-perlitas', 'albahaca', 'patata', // caprese: ternera missing, patata is no help
  );
  assert.match(despensaSummary(plan, dishes, almost), /^Con lo que tienes puedes cocinar 1 /);
});

test('the Despensa panels are Proteínas, Hidratos, Lácteos and Otros', () => {
  const ids = relevantIngredients(plan, [contramuslo]);
  assert.ok(ids.includes('pollo'));
  assert.ok(ids.includes('pan-trigo-sarraceno'), 'the daily meals count too');
  assert.ok(!ids.includes('aove'), 'staples are not tracked');
  const sections = pantrySections(plan, ids, pantryWith('pollo'));
  assert.deepEqual(sections.map((s) => s.name), ['Proteínas', 'Hidratos', 'Lácteos', 'Otros']);
  const proteins = sections[0];
  assert.ok(proteins);
  assert.equal(proteins.chips[0]?.ingredient, 'pollo', 'what is at home comes first');
  assert.equal(proteins.chips[0]?.atHome, true);
  assert.equal(proteins.missing, proteins.chips.filter((c) => !c.atHome).length);
  assert.ok(proteins.missing > 0);
  for (const section of sections) {
    for (const chip of section.chips) {
      assert.ok(!isStaple(ingredient(plan, chip.ingredient)));
    }
  }
});

test('eggs count as protein, havarti as dairy', () => {
  const sections = pantrySections(plan, ['huevo', 'havarti', 'patata', 'albahaca'], emptyPantry());
  const find = (id: string) => sections.find((s) => s.chips.some((c) => c.ingredient === id))?.name;
  assert.equal(find('huevo'), 'Proteínas');
  assert.equal(find('havarti'), 'Lácteos');
  assert.equal(find('patata'), 'Hidratos');
  assert.equal(find('albahaca'), 'Otros');
});
