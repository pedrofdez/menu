import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AISLE_NAMES,
  atHomeSummary,
  cartKey,
  formatAmount,
  shoppingList,
  type ListLine,
} from '../core/shopping.ts';
import { markEaten, setOption, setSwap, toggleCartItem } from '../core/week.ts';
import { weekDays } from '../core/dates.ts';
import { emptyPantry } from '../core/pantry.ts';
import { AT, MONDAY, WEEK, freshWeek, pantryWith, plan } from './helpers.ts';

const ALL_WEEK = weekDays(WEEK);

function flatten(sections: { lines: ListLine[] }[]): Map<string, ListLine> {
  const out = new Map<string, ListLine>();
  for (const section of sections) for (const line of section.lines) out.set(line.key, line);
  return out;
}

function listFor(days: string[], options: {
  week?: ReturnType<typeof freshWeek>;
  pantry?: ReturnType<typeof pantryWith>;
  today?: string;
} = {}) {
  return shoppingList(
    plan,
    options.week ?? freshWeek(),
    days,
    options.pantry ?? emptyPantry(),
    options.today ?? MONDAY,
    WEEK,
  );
}

test('amounts of the same ingredient are added up across the week', () => {
  const lines = flatten(listFor(ALL_WEEK).toBuy);
  // Boniato: 120 g on Saturday (contramuslo) + 100 g on Thursday (salmón caprese).
  assert.equal(lines.get('boniato:g')?.qty, 220);
  // Patata: 150 g Wednesday + 120 g Tuesday + 100 g Friday.
  assert.equal(lines.get('patata:g')?.qty, 370);
  assert.equal(lines.get('ternera:g')?.qty, 300, 'boloñesa + caprese');
  assert.equal(lines.get('pollo:g')?.qty, 450, 'mostaza + contramuslo + burger');
});

test('each line says what it is for', () => {
  const lines = flatten(listFor(ALL_WEEK).toBuy);
  assert.deepEqual(lines.get('boniato:g')?.forWhat, [
    'Contramuslo de pollo y boniato del sábado',
    'Salmón caprese del jueves',
  ]);
  assert.deepEqual(lines.get('pan-trigo-sarraceno:g')?.forWhat, ['Burger cabra del viernes', 'Desayunos']);
});

test('the daily meals are counted in pieces, and the free dinner adds nothing', () => {
  const lines = flatten(listFor(ALL_WEEK).toBuy);
  // Fruit: 7 meriendas + 7 comidas + 6 cenas (Saturday's dinner is libre).
  assert.equal(lines.get('fruta:ud')?.qty, 20);
  assert.equal(lines.get('yogur-griego:g')?.qty, 750, '125 g on six nights');
  assert.equal(lines.get('yogur-proteina:ud')?.qty, 7, 'one every merienda');
  assert.equal(lines.get('huevo:ud')?.qty, 6, 'ñoquis 2, cubana 2, poke 1, burger 1');
});

test('cupboard staples stay off the list, fresh sauces stay on it', () => {
  const lines = flatten(listFor(ALL_WEEK).toBuy);
  for (const staple of ['aove:free', 'oregano:free', 'salsa-tomate:free', 'comino:free', 'miel:free']) {
    assert.equal(lines.get(staple), undefined, `${staple} should not be on the list`);
  }
  assert.ok(lines.get('tzatziki:free'), 'tzatziki is bought');
  assert.ok(lines.get('albahaca:free'), 'albahaca is bought');
  assert.equal(formatAmount(lines.get('tzatziki:free') as ListLine), '1 tarrina');
  assert.equal(formatAmount(lines.get('verduras:free') as ListLine), '1 bandeja');
});

test('what is already eaten is not bought again', () => {
  let week = freshWeek();
  week = markEaten(week, MONDAY, 'desayuno', AT);
  const list = listFor([MONDAY], { week });
  const lines = flatten(list.toBuy);
  assert.equal(lines.get('pan-trigo-sarraceno:g'), undefined, "Monday's breakfast is done");
  assert.equal(lines.get('pavo-fiambre:g'), undefined);
  assert.ok(lines.get('arroz-integral:g'), 'but dinner is still to cook');
  assert.match(list.note, /Los de hoy ya están hechos\.$/);
});

test('days before today are dropped', () => {
  const list = listFor(ALL_WEEK, { today: '2026-12-12' });
  assert.deepEqual(list.days, ['2026-12-12', '2026-12-13']);
  const lines = flatten(list.toBuy);
  assert.equal(lines.get('ternera:g'), undefined, 'the boloñesa was on Monday');
  assert.equal(lines.get('boniato:g')?.qty, 120, "only Saturday's");
});

test('a swap changes the list for that day only', () => {
  const week = setSwap(freshWeek(), '2026-12-12', 'comida', 'boniato', 'patata', AT);
  const lines = flatten(listFor(ALL_WEEK, { week }).toBuy);
  assert.equal(lines.get('boniato:g')?.qty, 100, "Thursday's salmón still needs it");
  assert.equal(lines.get('patata:g')?.qty, 530, '370 + 160 for the swap');
});

test('the chosen breakfast and almuerzo are the ones bought', () => {
  let week = setOption(freshWeek(), MONDAY, 'breakfast', 'C', AT);
  week = setOption(week, MONDAY, 'snack', 'B', AT);
  const list = listFor(ALL_WEEK, { week });
  const lines = flatten(list.toBuy);
  assert.equal(lines.get('copos-avena:g')?.qty, 350, 'porridge for seven days');
  assert.equal(lines.get('pan-trigo-sarraceno:g')?.qty, 80, 'only the burger needs bread now');
  assert.equal(lines.get('nueces:g')?.qty, 140, 'the yogur almuerzo');
  assert.equal(lines.get('yogur-griego:g')?.qty, 750 + 150 * 7);
  assert.equal(list.note, 'Incluye 7 desayunos de porridge y 7 almuerzos de yogur.');
});

test('next week falls back to the dishes the plan prints', () => {
  const lines = flatten(listFor([MONDAY, '2026-12-14']).toBuy);
  assert.equal(lines.get('ternera:g')?.qty, 300, 'two Mondays of boloñesa');
  assert.equal(lines.get('fruta:ud')?.qty, 6, 'three pieces on each of the two days');
});

test('the list is split into what to buy and what is already at home', () => {
  const list = listFor(ALL_WEEK, { pantry: pantryWith('ternera', 'pollo', 'huevo') });
  assert.deepEqual(list.atHome.map((l) => l.ingredient), ['huevo', 'pollo', 'ternera']);
  assert.equal(flatten(list.toBuy).get('ternera:g'), undefined);
  assert.equal(list.total, flatten(list.toBuy).size);
  assert.equal(
    atHomeSummary(list.atHome),
    '3 cosas ya en casa — Huevos, pollo y ternera.',
  );
  assert.equal(
    atHomeSummary([...list.atHome, ...list.atHome, ...list.atHome]),
    '9 cosas ya en casa — Huevos, pollo, ternera y 6 más.',
  );
});

test('the list is grouped by supermarket section, in the order of the shop', () => {
  const list = listFor(ALL_WEEK);
  const names = list.toBuy.map((s) => s.name);
  assert.deepEqual(names, ['Carne y pescado', 'Fruta y verdura', 'Lácteos', 'Panadería', 'Despensa']);
  assert.equal(AISLE_NAMES['meat-fish'], 'Carne y pescado');
  for (const section of list.toBuy) {
    const sorted = [...section.lines].sort((a, b) => a.name.localeCompare(b.name, 'es'));
    assert.deepEqual(section.lines.map((l) => l.name), sorted.map((l) => l.name));
    for (const line of section.lines) assert.equal(line.aisle, section.aisle);
  }
});

test('the title and the progress read as in the mockup', () => {
  const list = listFor(['2026-12-07', '2026-12-08', '2026-12-09']);
  assert.equal(list.title, 'Para hoy, mañana y miércoles');
  assert.equal(listFor([]).title, 'Elige los días');
  assert.equal(list.checked, 0);
  const week = toggleCartItem(toggleCartItem(freshWeek(), cartKey('boniato', 'g'), AT), 'pollo:g', AT);
  const ticked = listFor(ALL_WEEK, { week });
  assert.equal(ticked.checked, 2);
  assert.equal(flatten(ticked.toBuy).get('boniato:g')?.checked, true);
});

test('amounts read the way they are bought', () => {
  const line = (over: Partial<ListLine>): ListLine => ({
    ingredient: 'x', name: 'X', group: 'carb', aisle: 'pantry',
    qty: 100, unit: 'g', forWhat: [], key: 'x:g', checked: false, ...over,
  });
  assert.equal(formatAmount(line({})), '100 g');
  assert.equal(formatAmount(line({ qty: 300, unit: 'ml' })), '300 ml');
  assert.equal(formatAmount(line({ qty: 2, unit: 'ud' })), '2 ud');
  assert.equal(formatAmount(line({ qty: 1.5, unit: 'ud' })), '2 ud', 'half an avocado twice is one to buy');
  assert.equal(formatAmount(line({ qty: null, unit: 'free' })), 'al gusto');
  assert.equal(formatAmount(line({ qty: null, unit: 'free', buyUnit: 'manojo' })), '1 manojo');
});
