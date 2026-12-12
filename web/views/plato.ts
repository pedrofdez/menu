// Plato: one dish, its ingredients and the suggested recipe, in the same
// system as the rest (redesign-handover.md §6).

import { html, nothing, type TemplateResult } from 'lit-html';
import { type Dish, type Line, ingredient } from '../../core/plan.ts';
import { dayName } from '../../core/dates.ts';
import { type Meal, isEaten, markEaten, swapsFor, unmarkEaten, weekGrid } from '../../core/week.ts';
import { openSheet, updateWeek, type State } from '../store.ts';
import { groupDots } from '../ui/plate.ts';
import { iconBack, iconSwap } from '../ui/icons.ts';
import { GROUP_LABEL, lineAmount, minutesText } from '../ui/format.ts';
import { convert } from '../../core/swaps.ts';

const COLOUR_VAR = {
  protein: '--protein', carb: '--carb', veg: '--veg', fat: '--fat', extra: '--extra',
} as const;

/** The day and meal this dish is being looked at for. */
export function contextFor(state: State, dish: Dish, date: string | null): { date: string; meal: Meal } {
  const meal: Meal = dish.slot;
  if (date) return { date, meal };
  const cell = weekGrid(state.plan, state.week, state.weekKey).find(
    (c) => c.dishId === dish.id && !c.eaten,
  );
  return { date: cell?.date ?? state.today, meal };
}

/** The lines of the dish with the day's swaps applied. */
export function appliedLines(state: State, dish: Dish, date: string, meal: Meal): Line[] {
  const swaps = swapsFor(state.week, date, meal);
  return dish.lines.map((line) => {
    const to = swaps[line.ingredient];
    if (!to) return line;
    const qty = line.unit === 'free' ? null : convert(line.qty, line.ingredient, to, state.plan);
    return { ...line, ingredient: to, qty };
  });
}

function ingredientRow(
  state: State,
  dish: Dish,
  line: Line,
  original: string,
  date: string,
  meal: Meal,
): TemplateResult {
  const ing = ingredient(state.plan, line.ingredient);
  const label = ing.group === 'extra' ? '' : GROUP_LABEL[ing.group];
  const sub = [label, line.note].filter(Boolean).join(' · ');
  return html`
    <div class="row">
      <span class="dot" style="background:var(${COLOUR_VAR[ing.group]});margin-top:0"></span>
      <span class="row__main">
        <span class="row__title">${ing.name}</span>
        ${sub ? html`<span class="row__sub">${sub}</span>` : nothing}
      </span>
      <span class="row__qty">${lineAmount(line)}</span>
      ${ing.swap
        ? html`
            <button class="icon-btn" type="button" aria-label="Cambiar ${ing.name.toLowerCase()}"
                    @click=${() => openSheet({ kind: 'cambio', date, meal, dish: dish.id, ingredient: original })}>
              ${iconSwap()}
            </button>
          `
        : nothing}
    </div>
  `;
}

export function plato(state: State, dish: Dish): TemplateResult {
  const route = state.route;
  const { date, meal } = contextFor(state, dish, route.name === 'plato' ? route.date : null);
  const lines = appliedLines(state, dish, date, meal);
  const eaten = isEaten(state.week, date, meal);
  const glutenFree = lines.some((line) => ingredient(state.plan, line.ingredient).glutenFree);
  const extra = meal === 'comida' ? 'con una pieza de fruta' : 'con yogur griego y fruta';
  const when = date === state.today ? 'de hoy' : `del ${dayName(date)}`;

  return html`
    <section class="screen screen--plato">
      <button class="icon-btn" type="button" aria-label="Volver" @click=${() => history.back()}>
        ${iconBack()}
      </button>

      <h1 class="screen__title" style="margin-top:16px">${dish.name}</h1>
      <div class="meta" style="margin-top:8px">
        ${groupDots(dish.plate)}
        <span>
          ${meal === 'comida' ? 'Comida' : 'Cena'} ${when}${eaten ? ', hecha' : ''} ·
          ${minutesText(dish.minutes)}, ${extra}
        </span>
      </div>

      <div class="section">
        <span>Ingredientes</span>
        <span class="section__count">Pesos en seco y pelados</span>
      </div>
      ${lines.map((line, i) =>
        ingredientRow(state, dish, line, dish.lines[i]?.ingredient ?? line.ingredient, date, meal),
      )}
      ${glutenFree
        ? html`<p class="footnote">* Sin gluten: trigo sarraceno, arroz, maíz, avena sin gluten, quinoa y harinas de legumbres 100 %.</p>`
        : nothing}

      <div class="section">
        <span>Cómo se hace</span>
        <span class="section__count">Receta sugerida</span>
      </div>
      <ol class="steps">
        ${dish.recipe.map(
          (step, i) => html`
            <li class="step"><span class="step__n">${i + 1}</span><span>${step}</span></li>
          `,
        )}
      </ol>

      <div class="bottombar">
        <button class="btn ${eaten ? 'btn--quiet' : ''}" type="button"
                @click=${() =>
                  updateWeek((week) =>
                    eaten ? unmarkEaten(week, date, meal) : markEaten(week, date, meal),
                  )}>
          ${eaten ? 'Hecho' : `Marcar como ${meal}`}
        </button>
        <a class="icon-btn" href="#/semana" aria-label="Cambiar el plato">${iconSwap()}</a>
      </div>
    </section>
  `;
}
