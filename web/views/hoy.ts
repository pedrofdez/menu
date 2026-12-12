// Hoy: the five meals of the day, the one you are on shown large
// (redesign-handover.md §6, which replaces PLAN.md 8.4 for the look).

import { html, nothing, type TemplateResult } from 'lit-html';
import { ref } from 'lit-html/directives/ref.js';
import { linesByGroup, type Line, type Option, type PlateShares } from '../../core/plan.ts';
import { formatShort } from '../../core/dates.ts';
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
import { getState, openSheet, set, updateWeek, type State } from '../store.ts';
import { groupDots, plate, plateLabel } from '../ui/plate.ts';
import { hasPhoto, photoAlt, photoSrc } from '../ui/photo.ts';
import { linkRow, tabs, toggleList, toggleSwitch } from '../ui/controls.ts';
import { iconChevronDown, iconRecipe, iconSwap } from '../ui/icons.ts';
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
  /** What the kicker says when there are no minutes to show. */
  kicker: string;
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
      kicker: meal === 'desayuno' ? 'Al levantarte' : 'A media mañana',
    };
  }
  if (meal === 'merienda') {
    return {
      name: 'Yogur de proteína y fruta',
      shares: { veg: 50, protein: 50 },
      lines: plan.merienda,
      sub: 'Yogur de proteína y una pieza de fruta',
      dish: null,
      minutes: null,
      photo: 'merienda',
      steps: 0,
      kicker: 'A media tarde',
    };
  }
  const dish = dishFor(plan, week, today, meal);
  if (!dish) {
    return {
      name: 'Sin plan', shares: {}, lines: [], sub: 'Eliges tú',
      dish: null, minutes: null, photo: null, steps: 0, kicker: 'Sin plan',
    };
  }
  if (dish.id === 'libre') {
    return {
      name: 'Libre', shares: {}, lines: [], sub: 'La cena que te apetezca',
      dish: dish.id, minutes: null, photo: null, steps: 0, kicker: 'Noche libre',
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
    kicker: minutesText(dish.minutes),
  };
}

/**
 * The kicker over the title. The pill already says which meal it is, so this
 * line carries the minutes, or whatever is special about today instead
 * (hoy-header-handover.md §5).
 */
function kicker(state: State, meal: Meal, view: MealView): string {
  if (isEaten(state.week, state.today, meal)) return 'Hecho';
  if (meal === 'almuerzo' && isEarlyTraining(state.week, state.today)) return 'Antes de entrenar';
  if (view.minutes !== null) return minutesText(view.minutes);
  return view.kicker;
}

// The track is a scroller, so its position lives in the DOM, not in the store.
// One Hoy screen exists at a time, so one reference is enough.
let track: HTMLElement | null = null;
let wanted = 0;
let settle: ReturnType<typeof setTimeout> | undefined;

function reduceMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function scrollToMeal(index: number, behavior: ScrollBehavior): void {
  if (!track) return;
  track.scrollTo({ left: index * track.clientWidth, behavior });
}

/**
 * Stable, so lit only calls it when the element itself comes or goes. lit
 * commits the reference before the fragment is in the page, where the track
 * has no width yet, so the first landing waits for a frame.
 */
const holdTrack = (element: Element | undefined): void => {
  track = (element as HTMLElement | undefined) ?? null;
  const mounted = track;
  if (!mounted || typeof requestAnimationFrame !== 'function') return;
  requestAnimationFrame(() => {
    if (track === mounted) scrollToMeal(wanted, 'instant');
  });
};

/**
 * The meal can change from anywhere — the pill's sheet, a hint, the keyboard —
 * and the track has to follow without fighting a swipe that is already on the
 * right page.
 */
function syncTrack(index: number): void {
  if (typeof requestAnimationFrame !== 'function') return;
  requestAnimationFrame(() => {
    if (!track || track.clientWidth === 0) return;
    if (Math.round(track.scrollLeft / track.clientWidth) === index) return;
    scrollToMeal(index, reduceMotion() ? 'instant' : 'smooth');
  });
}

/** Swiping is what changes the meal; the scroll position is the source. */
function mealFromScroll(order: Meal[]): void {
  if (!track || track.clientWidth === 0) return;
  const meal = order[Math.round(track.scrollLeft / track.clientWidth)];
  if (meal && meal !== getState().meal) set({ meal });
}

/** A hint, the keyboard or the sheet: the track follows through syncTrack. */
function goToMeal(meal: Meal): void {
  set({ meal, sheet: null });
}

function mealPill(state: State, meal: Meal): TemplateResult {
  return html`
    <button class="pill-glass" type="button" aria-haspopup="dialog"
            aria-label="Elegir comida, ahora ${MEAL_NAMES[meal].toLowerCase()}"
            @click=${() => openSheet({ kind: 'comidas' })}>
      <span class="pill-glass__meal">${MEAL_NAMES[meal]}</span>
      <span class="pill-glass__date">${formatShort(state.today, state.today)}</span>
      ${iconChevronDown()}
    </button>
  `;
}

function pager(order: Meal[], selected: Meal): TemplateResult {
  return html`
    <span class="pager" aria-hidden="true">
      ${order.map(
        (meal) => html`<span class="pager__dot ${meal === selected ? 'pager__dot--on' : ''}"></span>`,
      )}
    </span>
  `;
}

function hints(order: Meal[], index: number): TemplateResult {
  const before = order[index - 1];
  const after = order[index + 1];
  return html`
    <div class="hints">
      ${before
        ? html`<button type="button" @click=${() => goToMeal(before)}>← ${MEAL_NAMES[before]}</button>`
        : html`<span></span>`}
      ${after
        ? html`<button type="button" @click=${() => goToMeal(after)}>${MEAL_NAMES[after]} →</button>`
        : nothing}
    </div>
  `;
}

/** One meal of the day: its picture, the hints beside it, and its title. */
function mealPage(state: State, order: Meal[], meal: Meal, current: boolean): TemplateResult {
  const view = mealView(state, meal);
  const photoId = hasPhoto(view.photo) ? view.photo : null;
  return html`
    <article class="meal-page" aria-label="${MEAL_NAMES[meal]}">
      <div class="meal-page__media">
        ${photoId !== null
          ? html`
              <img class="meal-page__photo" src="${photoSrc(photoId)}"
                   alt="${photoAlt(photoId, view.name)}" decoding="async"
                   loading="${current ? 'eager' : 'lazy'}" />
            `
          : html`
              <div class="meal-page__plate">
                ${plate({
                  size: 190,
                  shares: view.shares,
                  libre: Object.keys(view.shares).length === 0,
                  label: plateLabel(view.name),
                })}
              </div>
            `}
        <!-- The dim is there to let white glass read over a picture. -->
        ${photoId !== null ? html`<div class="meal-page__dim"></div>` : nothing}
      </div>
      <div class="meal-page__text">
        ${hints(order, order.indexOf(meal))}
        <div class="meta">${groupDots(view.shares)}<span>${kicker(state, meal, view)}</span></div>
        <div class="hero__title">
          <div>
            <h2 class="hero__name">${view.name}</h2>
            <p class="hero__sub">${view.sub}</p>
          </div>
          ${view.dish && view.dish !== 'libre'
            ? html`<a class="icon-btn" href="#/semana" aria-label="Cambiar el plato">${iconSwap()}</a>`
            : nothing}
        </div>
      </div>
    </article>
  `;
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
  const index = order.indexOf(selected);
  wanted = index;
  syncTrack(index);

  const onKey = (event: KeyboardEvent): void => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    const next = order[index + step];
    if (step === 0 || !next) return;
    event.preventDefault();
    goToMeal(next);
  };

  return html`
    <section class="screen screen--photo">
      <h1 class="sr-only">Hoy</h1>

      <div class="head">
        <div class="meal-track" tabindex="0" aria-roledescription="carrusel"
             aria-label="Las comidas de hoy, desliza para cambiar"
             ${ref(holdTrack)}
             @scrollend=${() => mealFromScroll(order)}
             @scroll=${() => {
               // Safari has no scrollend yet: settle it by hand instead.
               if (typeof window !== 'undefined' && 'onscrollend' in window) return;
               clearTimeout(settle);
               settle = setTimeout(() => mealFromScroll(order), 120);
             }}
             @keydown=${onKey}>
          ${order.map((meal) => mealPage(state, order, meal, meal === selected))}
        </div>
        <div class="head__controls ${hasPhoto(view.photo) ? '' : 'head__controls--plain'}">
          ${mealPill(state, selected)}${pager(order, selected)}
        </div>
      </div>

      ${selected === 'desayuno' || selected === 'almuerzo' ? optionTabs(state, selected) : nothing}
      ${view.lines.length > 0 ? ingredientRows(state, view.lines) : nothing}
      ${view.dish && view.dish !== 'libre'
        ? linkRow(iconRecipe(), 'Ver receta', `${view.steps} pasos`, `#/plato/${view.dish}/${state.today}`)
        : nothing}
      ${tuDia(state)}
    </section>
  `;
}
