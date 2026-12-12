// Despensa: what is at home, and which dishes that already covers
// (redesign-handover.md §6). Each dish is a row filled as far as its
// ingredients reach.

import { html, type TemplateResult } from 'lit-html';
import type { Dish } from '../../core/plan.ts';
import {
  cookable,
  coverage,
  pantrySections,
  relevantIngredients,
  togglePantry,
} from '../../core/pantry.ts';
import { swapSentence } from '../../core/swaps.ts';
import { remaining } from '../../core/week.ts';
import { shoppingList, defaultCartDays } from '../../core/shopping.ts';
import { updatePantry, type State } from '../store.ts';
import { linkRow, toggleList } from '../ui/controls.ts';
import { iconBag } from '../ui/icons.ts';

interface Status {
  dish: Dish;
  /** 0–100: how much of the dish is already at home. */
  pct: number;
  ok: boolean;
  note: string;
}

export function statusOf(state: State, dish: Dish): Status {
  const { have, total } = coverage(state.plan, dish, state.pantry);
  const pct = total === 0 ? 100 : Math.round((have / total) * 100);
  const state_ = cookable(state.plan, dish, state.pantry);
  if (state_.kind === 'ready') return { dish, pct: 100, ok: true, note: 'Lo tienes todo' };
  // One swap away is as good as ready, as long as it says which swap.
  if (state_.kind === 'oneSwap') {
    return { dish, pct: 100, ok: true, note: swapSentence(state.plan, state_.line, state_.option) };
  }
  const missing = total - have;
  return { dish, pct, ok: false, note: missing === 1 ? 'Falta 1' : `Faltan ${missing}` };
}

function statusRow(status: Status): TemplateResult {
  const fill = status.ok
    ? ''
    : `background:linear-gradient(to right, var(--warn-fill) ${status.pct}%, var(--fill) ${status.pct}%)`;
  return html`
    <a class="status-row ${status.ok ? 'status-row--ok' : 'status-row--part'}"
       href="#/plato/${status.dish.id}" style="${fill}">
      <span class="status-row__name">${status.dish.name}</span>
      <span class="status-row__note">${status.note}</span>
    </a>
  `;
}

export function despensa(state: State): TemplateResult {
  const left = remaining(state.plan, state.week, state.weekKey);
  const dishes = [...left.comida, ...left.cena]
    .map((cell) => cell.dish)
    .filter((dish): dish is Dish => dish !== null && dish.lines.length > 0);
  const sections = pantrySections(state.plan, relevantIngredients(state.plan, dishes), state.pantry);

  // Ready first, then the ones closest to being ready.
  const rows = dishes.map((dish) => statusOf(state, dish)).sort((a, b) => b.pct - a.pct);
  const ready = rows.filter((row) => row.ok).length;

  const days = state.week.cart.days.length > 0 ? state.week.cart.days : defaultCartDays(state.today);
  const list = shoppingList(state.plan, state.week, days, state.pantry, state.today, state.weekKey);

  return html`
    <section class="screen">
      <p class="screen__date">Despensa</p>
      <h1 class="screen__title">
        ${ready === 0
          ? 'No puedes hacer ninguno todavía'
          : ready === 1
            ? 'Puedes hacer 1 plato ya'
            : `Puedes hacer ${ready} platos ya`}
      </h1>

      <div class="status-list" style="margin-top:14px">${rows.map((row) => statusRow(row))}</div>

      ${linkRow(iconBag(), 'Ver la lista de la compra', `${list.total} cosas`, '#/compra')}

      ${sections.map(
        (section) => html`
          <div class="section">
            <span>${section.name}</span>
            <span class="section__count">
              ${section.missing === 0 ? 'Todo en casa' : `Faltan ${section.missing}`}
            </span>
          </div>
          ${toggleList(
            section.chips.map((chip) => ({
              id: chip.ingredient,
              label: chip.name,
              on: chip.atHome,
              onToggle: () => updatePantry((pantry) => togglePantry(pantry, chip.ingredient)),
            })),
          )}
        `,
      )}
    </section>
  `;
}
