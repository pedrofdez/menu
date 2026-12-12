// The meals of the day, opened from the pill at the top of Hoy
// (hoy-header-handover.md §2). Tapping one goes to it.

import { html, nothing, type TemplateResult } from 'lit-html';
import { MEAL_NAMES, type Meal, dayOrder, isEaten } from '../../core/week.ts';
import { formatShort } from '../../core/dates.ts';
import { set, type State } from '../store.ts';
import { sheet } from '../ui/sheet.ts';
import { mealView } from './hoy.ts';

export function comidas(state: State): TemplateResult {
  const order = dayOrder(state.today, state.week);
  const body = html`
    <p class="screen__date">${formatShort(state.today, state.today)}</p>
    <h2 class="sheet__title">Las comidas de hoy</h2>

    <div style="margin-top:8px">
      ${order.map((meal: Meal) => {
        const view = mealView(state, meal);
        const eaten = isEaten(state.week, state.today, meal);
        return html`
          <button class="row" type="button" aria-pressed="${String(meal === state.meal)}"
                  @click=${() => set({ meal, sheet: null })}>
            <span class="row__main">
              <span class="row__title">${MEAL_NAMES[meal]}</span>
              <span class="row__sub">${view.name}</span>
            </span>
            ${eaten
              ? html`<span class="row__right" style="color:var(--ok-text)">Hecho</span>`
              : nothing}
            ${meal === state.meal
              ? html`<span class="row__right" style="color:var(--text)">Aquí</span>`
              : nothing}
          </button>
        `;
      })}
    </div>
  `;
  return sheet('Las comidas de hoy', body, () => set({ sheet: null }));
}
