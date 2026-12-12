// The screen for a route, the sheet over it and the tab bar. Kept apart from
// app.ts, which owns the DOM, so the whole tree can be rendered in a test.

import { html, type TemplateResult } from 'lit-html';
import type { State } from '../store.ts';
import { tabbar } from '../ui/controls.ts';
import { hoy } from './hoy.ts';
import { semana } from './semana.ts';
import { plato } from './plato.ts';
import { despensa } from './despensa.ts';
import { compra } from './compra.ts';
import { cambio } from './cambio.ts';
import { mover } from './mover.ts';
import { comidas } from './comidas.ts';
import { setup } from './setup.ts';

function missing(title: string, text: string): TemplateResult {
  return html`
    <section class="screen">
      <h1 class="screen__title">${title}</h1>
      <div class="panel panel--plain"><p class="row__sub" style="margin:0">${text}</p></div>
    </section>
  `;
}

function screenFor(state: State): TemplateResult {
  const route = state.route;
  switch (route.name) {
    case 'semana':
      return semana(state);
    case 'despensa':
      return despensa(state);
    case 'compra':
      return compra(state);
    case 'plato': {
      const dish = state.plan.dishes.find((d) => d.id === route.dish);
      return dish ? plato(state, dish) : missing('Plato', 'Ese plato no está en el plan.');
    }
    default:
      return hoy(state);
  }
}

function sheetFor(state: State): TemplateResult | typeof nothing_ {
  if (!state.sheet) return nothing_;
  if (state.sheet.kind === 'cambio') return cambio(state, state.sheet);
  if (state.sheet.kind === 'comidas') return comidas(state);
  return mover(state, state.sheet);
}

const nothing_ = html``;

/** The whole screen for the current route, the sheet over it, and the tab bar. */
export function view(state: State): TemplateResult {
  // Until he has a passkey on this device, that is the whole app.
  if (state.auth === 'setup' || state.auth === 'login') return setup(state);
  const screen = screenFor(state);
  const sheet = sheetFor(state);
  // Plato is pushed over the others and carries its own bottom bar, so the tab
  // bar would sit on top of it.
  const bar = state.route.name === 'plato' ? nothing_ : tabbar(state.route.name);
  return html`${screen}${bar}${sheet}`;
}
