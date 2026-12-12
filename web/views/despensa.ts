// Despensa: what is at home, and what that means for the week (PLAN.md 8.4).

import { html, nothing, type TemplateResult } from 'lit-html';
import type { Dish } from '../../core/plan.ts';
import {
  cookable,
  despensaSummary,
  pantrySections,
  relevantIngredients,
  togglePantry,
} from '../../core/pantry.ts';
import { remaining } from '../../core/week.ts';
import { updatePantry, type State } from '../store.ts';
import { plate, plateLabel } from '../ui/plate.ts';
import { hasPhoto, thumb } from '../ui/photo.ts';
import { iconCheck, iconPlus, iconSwap } from '../ui/icons.ts';

function dishChip(state: State, dish: Dish): TemplateResult {
  const status = cookable(state.plan, dish, state.pantry);
  const badge =
    status.kind === 'ready'
      ? html`<span class="dish-chip__badge dish-chip__badge--ready">${iconCheck()}</span>`
      : status.kind === 'oneSwap'
        ? html`<span class="dish-chip__badge dish-chip__badge--swap">${iconSwap()}</span>`
        : nothing;
  return html`
    <a class="dish-chip" href="#/plato/${dish.id}">
      ${hasPhoto(dish.id)
        ? thumb({ id: dish.id, name: dish.name, size: 56 })
        : plate({ size: 52, shares: dish.plate, label: plateLabel(dish.name) })}
      ${badge}
      <span class="dish-chip__name">${dish.name}</span>
    </a>
  `;
}

export function despensa(state: State): TemplateResult {
  const left = remaining(state.plan, state.week, state.weekKey);
  const dishes = [...left.comida, ...left.cena]
    .map((cell) => cell.dish)
    .filter((dish): dish is Dish => dish !== null && dish.lines.length > 0);
  const sections = pantrySections(state.plan, relevantIngredients(state.plan, dishes), state.pantry);

  return html`
    <section class="screen">
      <h1 class="screen__title">¿Qué hay en casa?</h1>
      <p class="screen__sub">${despensaSummary(state.plan, dishes, state.pantry)}</p>

      <div class="panel panel--grid">
        <div class="dishes">${dishes.map((dish) => dishChip(state, dish))}</div>
      </div>

      <div class="actions">
        <a class="btn--primary" href="#/compra">Ver la lista de la compra</a>
      </div>

      ${sections.map(
        (section) => html`
          <h2 class="section-h">
            ${section.name}
            <span class="section-h__count">
              ${section.missing === 0 ? 'Todo en casa' : `Faltan ${section.missing}`}
            </span>
          </h2>
          <div class="panel panel--plain">
            <div class="pills">
              ${section.chips.map(
                (chip) => html`
                  <button class="pill ${chip.atHome ? 'pill--have' : 'pill--dashed'}" type="button"
                          aria-pressed="${chip.atHome}"
                          @click=${() => updatePantry((pantry) => togglePantry(pantry, chip.ingredient))}>
                    ${chip.atHome ? iconCheck() : iconPlus()}${chip.name}
                  </button>
                `,
              )}
            </div>
          </div>
        `,
      )}
    </section>
  `;
}
