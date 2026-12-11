import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assignWeek,
  dayOrder,
  dishFor,
  dishWhen,
  isEarlyTraining,
  isEaten,
  markEaten,
  mealKey,
  moveDish,
  optionFor,
  remaining,
  remainingCount,
  setEarlyTraining,
  setOption,
  setSwap,
  supplementsTaken,
  swapsFor,
  toggleCartItem,
  toggleSupplement,
  unmarkEaten,
  weekGrid,
} from '../core/week.ts';
import { AT, FRIDAY, MONDAY, WEEK, freshWeek, plan } from './helpers.ts';

test('a new week puts every dish on the day the plan prints it', () => {
  const week = freshWeek();
  assert.equal(week.days.length, 7);
  assert.equal(week.days[0]?.comida, 'bolonesa');
  assert.equal(week.days[3]?.comida, 'noquis-pisto');
  assert.equal(week.days[4]?.cena, 'burger-cabra');
  assert.equal(week.days[5]?.cena, 'libre');
  assert.equal(week.days[6]?.comida, 'garbanzos-curry');
  assert.deepEqual(week.eaten, {});
  assert.deepEqual(week.cart, { days: [], checked: [] });
  assert.equal(week.updated['days'], AT);
});

test("moving Thursday's ñoquis to Wednesday puts Wednesday's lomo on Thursday", () => {
  const moved = moveDish(freshWeek(), 'comida', 3, 2, AT);
  assert.equal(moved.days[2]?.comida, 'noquis-pisto');
  assert.equal(moved.days[3]?.comida, 'lomo-patata-judia');
  // Dinners are untouched, and so is every other day.
  assert.equal(moved.days[2]?.cena, 'poke-bowl');
  assert.equal(moved.days[3]?.cena, 'salmon-caprese');
  assert.equal(moved.days[0]?.comida, 'bolonesa');
  assert.equal(moved.updated['days.2'], AT);
  assert.equal(moved.updated['days.3'], AT);
});

test('moving a dish never loses one, and a move onto itself changes nothing', () => {
  const week = freshWeek();
  assert.equal(moveDish(week, 'comida', 3, 3, AT), week);
  const moved = moveDish(week, 'cena', 5, 1, AT); // the free dinner to Tuesday
  assert.equal(moved.days[1]?.cena, 'libre');
  assert.equal(moved.days[5]?.cena, 'dorada-tzatziki');
  const ids = moved.days.flatMap((d) => [d.comida, d.cena]).filter(Boolean).sort();
  assert.equal(ids.length, 14);
  assert.equal(new Set(ids).size, 14);
});

test('marking a meal as eaten, and taking it back', () => {
  const week = markEaten(freshWeek(), FRIDAY, 'comida', AT);
  assert.ok(isEaten(week, FRIDAY, 'comida'));
  assert.equal(week.eaten[mealKey(FRIDAY, 'comida')]?.at, AT);
  assert.ok(!isEaten(week, FRIDAY, 'cena'));
  assert.ok(!isEaten(week, MONDAY, 'comida'));
  const back = unmarkEaten(week, FRIDAY, 'comida', AT);
  assert.ok(!isEaten(back, FRIDAY, 'comida'));
  assert.equal(unmarkEaten(back, FRIDAY, 'comida', AT), back, 'no-op when not eaten');
});

test('the week grid is 14 cells and "te quedan N platos" counts down', () => {
  let week = freshWeek();
  assert.equal(weekGrid(plan, week, WEEK).length, 14);
  assert.equal(remainingCount(plan, week, WEEK), 14);
  const dates = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'];
  for (const date of dates) {
    week = markEaten(week, date, 'comida', AT);
    week = markEaten(week, date, 'cena', AT);
  }
  assert.equal(remainingCount(plan, week, WEEK), 6, 'the mockup: Te quedan 6 platos');
  const left = remaining(plan, week, WEEK);
  assert.equal(left.comida.length, 3);
  assert.equal(left.cena.length, 3);
  assert.deepEqual(left.comida.map((c) => c.dishId), ['pasta-caprese', 'contramuslo-boniato', 'garbanzos-curry']);
  assert.equal(left.cena.some((c) => c.isLibre), true, 'the free dinner is still to come');
});

test('the grid knows the date, the dish and whether it has been eaten', () => {
  const week = markEaten(freshWeek(), FRIDAY, 'comida', AT);
  const cells = weekGrid(plan, week, WEEK);
  const friday = cells.find((c) => c.date === FRIDAY && c.slot === 'comida');
  assert.equal(friday?.day, 4);
  assert.equal(friday?.dish?.name, 'Pasta caprese');
  assert.equal(friday?.eaten, true);
  const saturdayCena = cells.find((c) => c.date === '2026-12-12' && c.slot === 'cena');
  assert.equal(saturdayCena?.isLibre, true);
  assert.equal(saturdayCena?.dish?.name, 'Libre');
});

test('dishFor follows the moves, not the plan', () => {
  const week = moveDish(freshWeek(), 'comida', 3, 2, AT);
  assert.equal(dishFor(plan, week, '2026-12-09', 'comida')?.id, 'noquis-pisto');
  assert.equal(dishFor(plan, week, '2026-12-10', 'comida')?.id, 'lomo-patata-judia');
  const dish = dishFor(plan, week, FRIDAY, 'comida');
  assert.ok(dish);
  assert.equal(dishWhen(dish, FRIDAY), 'Pasta caprese del viernes');
});

test('early training puts the almuerzo before the breakfast', () => {
  const week = freshWeek();
  assert.deepEqual(dayOrder(FRIDAY, week), ['desayuno', 'almuerzo', 'comida', 'merienda', 'cena']);
  const early = setEarlyTraining(week, FRIDAY, true, AT);
  assert.ok(isEarlyTraining(early, FRIDAY));
  assert.deepEqual(dayOrder(FRIDAY, early), ['almuerzo', 'desayuno', 'comida', 'merienda', 'cena']);
  assert.ok(!isEarlyTraining(early, MONDAY), 'only that day');
  assert.deepEqual(dayOrder(MONDAY, early), ['desayuno', 'almuerzo', 'comida', 'merienda', 'cena']);
});

test('breakfast and almuerzo default to the option chosen most recently', () => {
  let week = freshWeek();
  assert.equal(optionFor(week, FRIDAY, 'breakfast'), 'A', 'A until he picks one');
  week = setOption(week, MONDAY, 'breakfast', 'C', AT);
  assert.equal(optionFor(week, MONDAY, 'breakfast'), 'C');
  assert.equal(optionFor(week, FRIDAY, 'breakfast'), 'C', 'later days inherit it');
  assert.equal(optionFor(week, '2026-12-06', 'breakfast'), 'A', 'earlier days do not');
  week = setOption(week, '2026-12-09', 'snack', 'B', AT);
  assert.equal(optionFor(week, FRIDAY, 'snack'), 'B');
  assert.equal(optionFor(week, FRIDAY, 'breakfast'), 'C', 'the two are independent');
  assert.equal(week.updated[`options.${MONDAY}`], AT);
});

test('a swap applies to one meal of one day, and is kept when it is eaten', () => {
  let week = setSwap(freshWeek(), '2026-12-12', 'comida', 'boniato', 'patata', AT);
  assert.deepEqual(swapsFor(week, '2026-12-12', 'comida'), { boniato: 'patata' });
  assert.deepEqual(swapsFor(week, '2026-12-12', 'cena'), {}, 'the dinner is untouched');
  assert.deepEqual(swapsFor(week, FRIDAY, 'comida'), {}, 'other days are untouched');
  week = markEaten(week, '2026-12-12', 'comida', AT);
  assert.deepEqual(week.eaten['2026-12-12:comida']?.swaps, { boniato: 'patata' });
  // Taking the swap back removes the key instead of leaving an empty object.
  const cleared = setSwap(week, '2026-12-12', 'comida', 'boniato', null, AT);
  assert.equal(cleared.swaps['2026-12-12:comida'], undefined);
  assert.deepEqual(swapsFor(cleared, '2026-12-12', 'comida'), { boniato: 'patata' }, 'but what was eaten stands');
});

test('supplements and the cart are per day and per item', () => {
  let week = toggleSupplement(freshWeek(), FRIDAY, 'creatina', AT);
  week = toggleSupplement(week, FRIDAY, 'd3k2', AT);
  assert.deepEqual(supplementsTaken(week, FRIDAY).sort(), ['creatina', 'd3k2']);
  week = toggleSupplement(week, FRIDAY, 'creatina', AT);
  assert.deepEqual(supplementsTaken(week, FRIDAY), ['d3k2']);
  assert.deepEqual(supplementsTaken(week, MONDAY), []);
  week = toggleCartItem(week, 'boniato:g', AT);
  assert.deepEqual(week.cart.checked, ['boniato:g']);
  week = toggleCartItem(week, 'boniato:g', AT);
  assert.deepEqual(week.cart.checked, []);
});

test('every change records when it happened, for the merge in phase 4', () => {
  const week = markEaten(freshWeek(), FRIDAY, 'cena', '2026-12-11T21:00:00.000Z');
  assert.equal(week.updated[`eaten.${FRIDAY}:cena`], '2026-12-11T21:00:00.000Z');
  assert.equal(week.updated['days'], AT, 'untouched keys keep their own time');
});

test('the week document is never mutated in place', () => {
  const week = freshWeek();
  const snapshot = JSON.stringify(week);
  markEaten(week, FRIDAY, 'comida', AT);
  moveDish(week, 'comida', 0, 1, AT);
  setOption(week, FRIDAY, 'breakfast', 'B', AT);
  setSwap(week, FRIDAY, 'comida', 'ternera', 'pollo', AT);
  toggleSupplement(week, FRIDAY, 'creatina', AT);
  assert.equal(JSON.stringify(week), snapshot);
});
