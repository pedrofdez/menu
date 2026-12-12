// The shared controls of the v3 design (redesign-handover.md §4 and §8): the
// state a screen reader sees, and the gradient that shows how much of a dish is
// already at home.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkRow, tabs, toggleList } from '../web/ui/controls.ts';
import { iconBag } from '../web/ui/icons.ts';
import { despensa, statusOf } from '../web/views/despensa.ts';
import { emptyPantry } from '../core/pantry.ts';
import { dish } from '../core/plan.ts';
import { FRIDAY, WEEK, freshWeek, pantryWith, plan } from './helpers.ts';
import type { State } from '../web/store.ts';
import { renderToText, visibleText } from './render.ts';

function state(over: Partial<State> = {}): State {
  return {
    plan,
    week: freshWeek(),
    weekKey: WEEK,
    pantry: emptyPantry(),
    today: FRIDAY,
    route: { name: 'despensa' },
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

test('tabs mark the chosen one, and only that one', () => {
  const html = renderToText(
    tabs(
      [
        { id: 'todos', label: 'Todos' },
        { id: 'puedo', label: 'Puedo hacer ya' },
      ],
      'puedo',
      () => {},
      { ariaLabel: 'Filtrar' },
    ),
  );
  assert.equal(html.match(/aria-pressed="true"/g)?.length, 1);
  assert.equal(html.match(/aria-pressed="false"/g)?.length, 1);
  assert.match(html, /aria-label="Filtrar"/);
  assert.doesNotMatch(html, /class="segmented/, 'the segmented control is gone');
});

test('a meal already eaten is struck through, and the dark tabs go over the photo', () => {
  const html = renderToText(
    tabs(
      [
        { id: 'comida', label: 'Comida', done: true },
        { id: 'cena', label: 'Cena' },
      ],
      'cena',
      () => {},
      { dark: true, spread: true },
    ),
  );
  assert.match(html, /tabs--dark/);
  assert.match(html, /tabs--spread/);
  assert.match(html, /tabs__tab--done[^>]*>Comida|tabs__tab tabs__tab--done/);
});

test('a toggle says whether it is at home, with a tick or a plus', () => {
  const html = renderToText(
    toggleList([
      { id: 'pollo', label: 'Pollo', on: true, onToggle: () => {} },
      { id: 'dorada', label: 'Dorada', on: false, onToggle: () => {} },
    ]),
  );
  assert.equal(html.match(/aria-pressed="true"/g)?.length, 1);
  assert.match(visibleText(html), /Pollo.*Dorada/);
  assert.doesNotMatch(html, /class="pill/, 'the pills are gone');
  assert.match(renderToText(toggleList([], 3)), /toggles--3/);
});

test('a link row says where it goes and how much is there', () => {
  const html = renderToText(linkRow(iconBag(), 'Ver la lista de la compra', '21 cosas', '#/compra'));
  assert.match(html, /href="#\/compra"/);
  assert.match(visibleText(html), /Ver la lista de la compra 21 cosas/);
  assert.doesNotMatch(html, /btn--primary/, 'no standalone black button inside the content');
});

test('a dish row is filled as far as its ingredients reach', () => {
  const caprese = dish(plan, 'pasta-caprese');
  const nothingAtHome = statusOf(state(), caprese);
  assert.equal(nothingAtHome.pct, 0);
  assert.equal(nothingAtHome.ok, false);

  const half = statusOf(state({ pantry: pantryWith('ternera', 'pasta-trigo-sarraceno') }), caprese);
  assert.ok(half.pct > 0 && half.pct < 100, `expected a part-filled row, got ${half.pct}%`);
  assert.match(half.note, /Faltan? \d+/);

  const ready = statusOf(state({ pantry: pantryWith('pollo', 'boniato', 'trigueros') }),
    dish(plan, 'contramuslo-boniato'));
  assert.deepEqual([ready.pct, ready.ok, ready.note], [100, true, 'Lo tienes todo']);
});

test('the part-filled rows carry that percentage as a gradient', () => {
  const html = renderToText(despensa(state({ pantry: pantryWith('ternera', 'pasta-trigo-sarraceno') })));
  const stops = [...html.matchAll(/linear-gradient\(to right, var\(--warn-fill\) (\d+)%/g)].map(
    (match) => Number(match[1]),
  );
  assert.ok(stops.length > 0, 'expected at least one part-filled row');
  assert.ok(
    stops.every((stop) => stop >= 0 && stop < 100),
    `a part-filled row cannot be full: ${stops.join(', ')}`,
  );
  assert.ok(stops.some((stop) => stop > 0), 'the pantry covers part of a dish, so one row is filled');
});
