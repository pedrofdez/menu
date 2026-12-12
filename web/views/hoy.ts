// Hoy: the five meals of the day, the one you are on shown large
// (redesign-handover.md §6, which replaces PLAN.md 8.4 for the look).

import { html, nothing, type TemplateResult } from 'lit-html';
import { linesByGroup, type Line, type Option, type PlateShares } from '../../core/plan.ts';
import { formatLong } from '../../core/dates.ts';
import {
  MEAL_NAMES,
  type Meal,
  dayOrder,
  dishFor,
  isEarlyTraining,
  isEaten,
  optionFor,
  setEarlyTraining,
  setOption,
  supplementsTaken,
  toggleSupplement,
} from '../../core/week.ts';
import { set, updateWeek, type State } from '../store.ts';
import { groupDots, plate, plateLabel } from '../ui/plate.ts';
import { hasPhoto, photoAlt, photoSrc } from '../ui/photo.ts';
import { linkRow, tabs, toggleList, toggleSwitch } from '../ui/controls.ts';
import { iconRecipe, iconSwap } from '../ui/icons.ts';
import { GROUP_LABEL, lineText, minutesText } from '../ui/format.ts';

const COLOUR_VAR = { protein: '--protein', carb: '--carb', veg: '--veg', fat: '--fat' } as const;

interface MealView {
  name: string;
  shares: PlateShares;
  lines: Line[];
  sub: string;
  dish: string | null;     // dish id, for the recipe link
  minutes: number | null;
  /** What to show a picture of: the dish, or the meal for the fixed ones. */
  photo: string | null;
  /** The recipe of the dish, so the link can say how long it is. */
  steps: number;
}

/** What a given meal of a given day is: a dish, an A/B/C option or the merienda. */
export function mealView(state: State, meal: Meal): MealView {
  const { plan, week, today } = state;
  if (meal === 'desayuno' || meal === 'almuerzo') {
    const kind = meal === 'desayuno' ? 'breakfast' : 'snack';
    const options: Option[] = meal === 'desayuno' ? plan.breakfast : plan.snack;
    const id = optionFor(week, today, kind);
    const option = options.find((o) => o.id === id) ?? (options[0] as Option);
    return {
      name: option.name,
      shares: option.plate,
      lines: option.lines,
      sub: meal === 'desayuno' ? 'Con café con o sin leche, o infusión' : 'Elige una opción',
      dish: null,
      minutes: null,
      photo: meal,
      steps: 0,
    };
  }
  if (meal === 'merienda') {
    return {
      name: 'Yogur de proteína y fruta',
      shares: { veg: 50, protein: 50 },
      lines: plan.merienda,
      sub: 'A media tarde',
      dish: null,
      minutes: null,
      photo: 'merienda',
      steps: 0,
    };
  }
  const dish = dishFor(plan, week, today, meal);
  if (!dish) {
    return {
      name: 'Sin plan', shares: {}, lines: [], sub: 'Eliges tú',
      dish: null, minutes: null, photo: null, steps: 0,
    };
  }
  if (dish.id === 'libre') {
    return {
      name: 'Libre', shares: {}, lines: [], sub: 'La cena que te apetezca',
      dish: dish.id, minutes: null, photo: null, steps: 0,
    };
  }
  const extra = meal === 'comida' ? 'Con una pieza de fruta' : 'Con yogur griego y fruta';
  return {
    name: dish.name,
    shares: dish.plate,
    lines: [...dish.lines, ...plan.extras[meal]],
    sub: extra,
    dish: dish.id,
    minutes: dish.minutes,
    photo: dish.id,
    steps: dish.recipe.length,
  };
}

/** "Comida de hoy · 35 min", or what stands in for the minutes. */
function heroMeta(state: State, meal: Meal, view: MealView): string {
  const name = isEaten(state.week, state.today, meal)
    ? `${MEAL_NAMES[meal]}, hecho`
    : meal === 'almuerzo' && isEarlyTraining(state.week, state.today)
      ? 'Almuerzo antes de entrenar'
      : `${MEAL_NAMES[meal]} de hoy`;
  if (view.minutes !== null) return `${name} · ${minutesText(view.minutes)}`;
  if (meal === 'almuerzo') return `${name} · a media mañana`;
  return name;
}

function mealTabs(state: State, order: Meal[], selected: Meal, dark: boolean): TemplateResult {
  return tabs(
    order.map((meal) => ({
      id: meal,
      label: MEAL_NAMES[meal],
      done: isEaten(state.week, state.today, meal),
    })),
    selected,
    (meal) => set({ meal }),
    { dark, spread: true, ariaLabel: 'Elige la comida del día' },
  );
}

function ingredientRows(state: State, lines: Line[]): TemplateResult {
  return html`
    ${linesByGroup(state.plan, lines).map(
      (entry) => html`
        <div class="ing-row">
          <span class="dot" style="background:var(${COLOUR_VAR[entry.group]})"></span>
          <span class="ing-row__group">${GROUP_LABEL[entry.group]}</span>
          <span class="ing-row__value">
            ${entry.lines.map((line) => lineText(state.plan, line)).join(', ')}
          </span>
        </div>
      `,
    )}
  `;
}

function optionTabs(state: State, meal: Meal): TemplateResult {
  const kind = meal === 'desayuno' ? 'breakfast' : 'snack';
  const options = meal === 'desayuno' ? state.plan.breakfast : state.plan.snack;
  return html`
    <div style="padding-top:10px">
      ${tabs(
        options.map((option) => ({ id: option.id, label: option.short })),
        optionFor(state.week, state.today, kind),
        (id) => updateWeek((week) => setOption(week, state.today, kind, id)),
        { ariaLabel: meal === 'desayuno' ? 'Elige el desayuno' : 'Elige el almuerzo' },
      )}
    </div>
  `;
}

function tuDia(state: State): TemplateResult {
  const early = isEarlyTraining(state.week, state.today);
  const taken = supplementsTaken(state.week, state.today);
  return html`
    <div class="section"><span>Tu día</span></div>
    <div class="row">
      <span class="row__main">
        <span class="row__title">Entreno temprano</span>
        <span class="row__sub">
          ${early
            ? 'Almuerzo antes de entrenar, desayuno después'
            : 'Desayuno primero y almuerzo a media mañana'}
        </span>
      </span>
      ${toggleSwitch(early, (on) => updateWeek((week) => setEarlyTraining(week, state.today, on)), 'Entreno temprano')}
    </div>
    <div style="padding:10px 0 0">
      <div class="row__title">Suplementos</div>
      <div class="row__sub">Con una comida principal</div>
      ${toggleList(
        state.plan.supplements.map((supplement) => ({
          id: supplement.id,
          label: supplement.name,
          on: taken.includes(supplement.id),
          onToggle: () => updateWeek((week) => toggleSupplement(week, state.today, supplement.id)),
        })),
        3,
      )}
    </div>
  `;
}

export function hoy(state: State): TemplateResult {
  const order = dayOrder(state.today, state.week);
  const selected = order.includes(state.meal) ? state.meal : (order[0] as Meal);
  const view = mealView(state, selected);
  const photoId = hasPhoto(view.photo) ? view.photo : null;

  const title = html`
    <div class="hero__title">
      <div>
        <div class="meta">${groupDots(view.shares)}<span>${heroMeta(state, selected, view)}</span></div>
        <h2 class="hero__name">${view.name}</h2>
        <p class="hero__sub">${view.sub}</p>
      </div>
      ${view.dish && view.dish !== 'libre'
        ? html`
            <a class="icon-btn" href="#/semana" aria-label="Cambiar el plato">${iconSwap()}</a>
          `
        : nothing}
    </div>
  `;

  return html`
    <section class="screen ${photoId ? 'screen--photo' : ''}">
      ${photoId !== null
        ? html`
            <div class="hero">
              <img class="hero__photo" src="${photoSrc(photoId)}"
                   alt="${photoAlt(photoId, view.name)}" decoding="async" />
              <div class="hero__shade"></div>
              <div class="hero__top">
                <p class="screen__date">${formatLong(state.today)}</p>
                <h1 class="screen__title">Hoy</h1>
                <div class="hero__tabs">${mealTabs(state, order, selected, true)}</div>
              </div>
            </div>
          `
        : html`
            <p class="screen__date">${formatLong(state.today)}</p>
            <h1 class="screen__title">Hoy</h1>
            <div class="hero__tabs">${mealTabs(state, order, selected, false)}</div>
            ${Object.keys(view.shares).length > 0
              ? html`
                  <div class="hero hero--plate">
                    ${plate({ size: 200, shares: view.shares, label: plateLabel(view.name) })}
                  </div>
                `
              : nothing}
          `}

      ${title}
      ${selected === 'desayuno' || selected === 'almuerzo' ? optionTabs(state, selected) : nothing}
      ${view.lines.length > 0 ? ingredientRows(state, view.lines) : nothing}
      ${view.dish && view.dish !== 'libre'
        ? linkRow(iconRecipe(), 'Ver receta', `${view.steps} pasos`, `#/plato/${view.dish}/${state.today}`)
        : nothing}
      ${tuDia(state)}
    </section>
  `;
}
