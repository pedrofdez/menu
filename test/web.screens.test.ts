// The screens added in phase 3: Despensa, Compra, and the two sheets.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setCartDays, setSwap, toggleCartItem } from '../core/week.ts';
import { emptyPantry } from '../core/pantry.ts';
import { defaultCartDays } from '../core/shopping.ts';
import type { State } from '../web/store.ts';
import { view } from '../web/views/root.ts';
import { despensa } from '../web/views/despensa.ts';
import { compra } from '../web/views/compra.ts';
import { cambio } from '../web/views/cambio.ts';
import { mover } from '../web/views/mover.ts';
import { AT, FRIDAY, WEEK, freshWeek, pantryWith, plan } from './helpers.ts';
import { svgNestingProblems, visibleText } from './render.ts';

function state(over: Partial<State> = {}): State {
  return {
    plan,
    week: freshWeek(),
    weekKey: WEEK,
    pantry: emptyPantry(),
    today: FRIDAY,
    route: { name: 'hoy' },
    meal: 'comida',
    filter: 'todos',
    sheet: null,
    choice: null,
    auth: 'in',
    authBusy: false,
    authError: null,
    ...over,
  };
}

test('every route renders its own screen', () => {
  const routes: [State['route'], RegExp][] = [
    [{ name: 'hoy' }, /Pasta caprese/],
    [{ name: 'semana' }, /Te quedan 14 platos/],
    [{ name: 'despensa' }, /Puedes hacer|No puedes hacer ninguno/],
    [{ name: 'compra' }, /en el carro/],
    [{ name: 'plato', dish: 'bolonesa', date: null }, /Boloñesa/],
    [{ name: 'plato', dish: 'no-existe', date: null }, /no está en el plan/],
  ];
  for (const [route, expected] of routes) {
    assert.match(visibleText(view(state({ route }))), expected, JSON.stringify(route));
  }
});

test('the tab bar is on every screen except Plato, which has its own bar', () => {
  assert.match(visibleText(view(state({ route: { name: 'compra' } }))), /Hoy Semana Compra Despensa/);
  const plato = visibleText(view(state({ route: { name: 'plato', dish: 'bolonesa', date: null } })));
  assert.doesNotMatch(plato, /Hoy Semana Compra Despensa/);
  assert.match(plato, /Marcar como comida/);
});

test('Despensa ranks the dishes by what is at home, and lists the toggles', () => {
  const text = visibleText(despensa(state({ pantry: pantryWith('pollo', 'boniato', 'trigueros') })));
  assert.match(text, /Puedes hacer 1 plato ya/);
  // Ready first, then the closest to ready.
  assert.match(text, /Contramuslo de pollo y boniato Lo tienes todo/);
  assert.match(text, /Lo tienes todo.*Faltan/s, 'the ready dish is above the rest');
  assert.match(text, /Ver la lista de la compra/);
  assert.match(text, /Proteínas/);
  assert.match(text, /Hidratos/);
  assert.match(text, /Lácteos/);
  assert.match(text, /Otros/);
  assert.match(text, /Todo en casa|Faltan \d+/);
});

test('Compra defaults to today through Sunday', () => {
  assert.deepEqual(defaultCartDays(FRIDAY), ['2026-12-11', '2026-12-12', '2026-12-13']);
  assert.deepEqual(defaultCartDays('2026-12-13'), ['2026-12-13'], 'on Sunday, just today');
  assert.equal(defaultCartDays('2026-12-07').length, 7);

  const text = visibleText(compra(state()));
  assert.match(text, /Para hoy, mañana y domingo/);
  assert.match(text, /Esta semana/);
  assert.match(text, /Carne y pescado/);
  assert.match(text, /0 de \d+ en el carro/);
});

test('Compra follows the days chosen, and the ticks', () => {
  let week = setCartDays(freshWeek(), ['2026-12-12'], AT);
  const saturday = visibleText(compra(state({ week })));
  assert.match(saturday, /Para mañana/);
  assert.match(saturday, /Boniato/, "Saturday's contramuslo");
  assert.doesNotMatch(saturday, /Salmón/, "Thursday's dinner is in the past");

  week = toggleCartItem(week, 'boniato:g', AT);
  assert.match(visibleText(compra(state({ week }))), /1 de \d+ en el carro/);
});

test('Compra separates what is already at home', () => {
  const text = visibleText(compra(state({ pantry: pantryWith('pollo', 'boniato', 'huevo') })));
  assert.match(text, /ya en casa/);
  assert.match(text, /Revisa que te llegue/);
});

test('the strip reaches into next week', () => {
  const text = visibleText(compra(state({ today: '2026-12-11' })));
  assert.match(text, /Semana que viene/, 'the seven days from Friday cross into W51');
});

test('Cambio offers the planrules and applies to that day only', () => {
  const open = { kind: 'cambio', date: FRIDAY, meal: 'comida', dish: 'pasta-caprese', ingredient: 'ternera' } as const;
  const text = visibleText(cambio(state({ sheet: open }), open));
  assert.match(text, /Cambiar en pasta caprese/);
  assert.match(text, /Ternera/);
  assert.match(text, /Tu plan permite otra proteína en la misma cantidad/);
  assert.match(text, /Pollo/);
  assert.match(text, /Merluza/);
  assert.match(text, /200 g/, 'white fish takes 50 g more');
  assert.match(text, /No tienes/);
  assert.match(text, /Elige un cambio/, 'the button waits for a choice');

  const picked = visibleText(cambio(state({ sheet: open, choice: 'pollo' }), open));
  assert.match(picked, /Usar 150 g de pollo/);

  const withPantry = visibleText(cambio(state({ sheet: open, pantry: pantryWith('pollo') }), open));
  assert.match(withPantry, /En casa/);
});

test('Cambio preselects a swap already applied, and offers to undo it', () => {
  const open = { kind: 'cambio', date: '2026-12-12', meal: 'comida', dish: 'contramuslo-boniato', ingredient: 'boniato' } as const;
  const week = setSwap(freshWeek(), '2026-12-12', 'comida', 'boniato', 'patata', AT);
  const text = visibleText(cambio(state({ week, sheet: open }), open));
  assert.match(text, /Usar 160 g de patata/, 'the applied swap is the selected one');
  assert.match(text, /Volver a boniato/);
});

test('Mover lists the seven days and marks the current one', () => {
  const open = { kind: 'mover', slot: 'comida', day: 3 } as const;
  const text = visibleText(mover(state({ sheet: open }), open));
  assert.match(text, /Ñoquis con pisto y huevo/);
  assert.match(text, /Los dos días se intercambian/);
  assert.match(text, /Lunes Boloñesa/);
  assert.match(text, /Ahora/);
  assert.match(text, /Mover aquí/);
});

test('the new screens draw their SVG in the right namespace too', () => {
  const open = { kind: 'cambio', date: FRIDAY, meal: 'comida', dish: 'pasta-caprese', ingredient: 'ternera' } as const;
  for (const [name, tree] of [
    ['despensa', despensa(state())],
    ['compra', compra(state())],
    ['cambio', cambio(state({ sheet: open }), open)],
    ['mover', mover(state({ sheet: { kind: 'mover', slot: 'cena', day: 0 } }), { kind: 'mover', slot: 'cena', day: 0 })],
  ] as const) {
    assert.deepEqual(svgNestingProblems(tree), [], name);
  }
});
