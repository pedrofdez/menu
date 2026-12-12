// Plato: one dish, its ingredients and the suggested recipe (PLAN.md 8.4).

import { html, nothing, type TemplateResult } from 'lit-html';
import { type Dish, type Line, ingredient } from '../../core/plan.ts';
import { dayName } from '../../core/dates.ts';
import { type Meal, isEaten, markEaten, swapsFor, unmarkEaten, weekGrid } from '../../core/week.ts';
import { openSheet, updateWeek, type State } from '../store.ts';
import { macroBar, plate, plateLabel } from '../ui/plate.ts';
import { hasPhoto, header } from '../ui/photo.ts';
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
    <div class="row ing">
      <span class="ing__dot" style="background:var(${COLOUR_VAR[ing.group]})"></span>
      <div class="row__main">
        <div class="row__title">${ing.name}</div>
        ${sub ? html`<div class="row__sub">${sub}</div>` : nothing}
      </div>
      <span class="ing__qty">${lineAmount(line)}</span>
      ${ing.swap
        ? html`
            <button class="ing__swap" type="button" aria-label="Cambiar ${ing.name.toLowerCase()}"
                    @click=${() => openSheet({ kind: 'cambio', date, meal, dish: dish.id, ingredient: original })}>
              <span>${iconSwap()}</span>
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

  const picture = hasPhoto(dish.id);

  return html`
    <section class="screen screen--plato ${picture ? 'screen--photo' : ''}">
      ${picture
        ? html`
            <div class="plato-hero">
              ${header(dish.id, dish.name, eaten)}
              <button class="btn--back btn--back--float" type="button" aria-label="Volver"
                      @click=${() => history.back()}>
                ${iconBack()}
              </button>
            </div>
          `
        : html`
            <button class="btn--back" type="button" aria-label="Volver" @click=${() => history.back()}>
              ${iconBack()}
            </button>
          `}

      <div class="hero">
        ${picture
          ? macroBar(dish.plate, `Reparto de ${dish.name.toLowerCase()}`)
          : plate({ size: 256, shares: dish.plate, eaten, label: plateLabel(dish.name) })}
        <p class="hero__label">${meal === 'comida' ? 'Comida' : 'Cena'} ${when}${eaten ? ', hecha' : ''}</p>
        <h1 class="hero__name" style="font-size:40px">${dish.name}</h1>
        <p class="hero__sub">${minutesText(dish.minutes)}, ${extra}</p>
      </div>

      <h2 class="section-h">
        Ingredientes
        <span class="section-h__count">Pesos en seco y pelados</span>
      </h2>
      <div class="panel">
        ${lines.map((line, i) =>
          ingredientRow(state, dish, line, dish.lines[i]?.ingredient ?? line.ingredient, date, meal),
        )}
      </div>
      ${glutenFree
        ? html`<p class="footnote">* Sin gluten: trigo sarraceno, arroz, maíz, avena sin gluten, quinoa y harinas de legumbres 100 %.</p>`
        : nothing}

      <h2 class="section-h">
        Cómo se hace
        <span class="section-h__count">Receta sugerida</span>
      </h2>
      <ol class="panel panel--plain steps">
        ${dish.recipe.map(
          (step, i) => html`
            <li class="step"><span class="step__n">${i + 1}</span><span>${step}</span></li>
          `,
        )}
      </ol>

      <div class="bar bottombar">
        <button class="btn--primary" type="button"
                @click=${() =>
                  updateWeek((week) =>
                    eaten ? unmarkEaten(week, date, meal) : markEaten(week, date, meal),
                  )}>
          ${eaten ? 'Hecho' : `Marcar como ${meal}`}
        </button>
        <a class="btn--icon" href="#/semana" aria-label="Cambiar el plato">${iconSwap()}</a>
      </div>
    </section>
  `;
}
