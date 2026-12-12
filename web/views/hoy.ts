// Hoy: the five meals of the day (PLAN.md 8.4).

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
import { macroBar, plate, plateLabel } from '../ui/plate.ts';
import { hasPhoto, header, thumb } from '../ui/photo.ts';
import { pill, segmented, toggleSwitch } from '../ui/controls.ts';
import { iconSwap } from '../ui/icons.ts';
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
      sub: meal === 'desayuno' ? 'Con café con o sin leche, o infusión' : 'A media mañana',
      dish: null,
      minutes: null,
      photo: meal,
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
    };
  }
  const dish = dishFor(plan, week, today, meal);
  if (!dish) {
    return {
      name: 'Sin plan', shares: {}, lines: [], sub: 'Eliges tú',
      dish: null, minutes: null, photo: null,
    };
  }
  if (dish.id === 'libre') {
    return {
      name: 'Libre', shares: {}, lines: [], sub: 'La cena que te apetezca',
      dish: dish.id, minutes: null, photo: null,
    };
  }
  const extra = meal === 'comida' ? 'con una pieza de fruta' : 'con yogur griego y fruta';
  return {
    name: dish.name,
    shares: dish.plate,
    lines: [...dish.lines, ...plan.extras[meal]],
    sub: `${minutesText(dish.minutes)}, ${extra}`,
    dish: dish.id,
    minutes: dish.minutes,
    photo: dish.id,
  };
}

function heroLabel(state: State, meal: Meal): string {
  if (isEaten(state.week, state.today, meal)) return `${MEAL_NAMES[meal]}, hecho`;
  if (meal === 'almuerzo' && isEarlyTraining(state.week, state.today)) return 'Almuerzo antes de entrenar';
  return `${MEAL_NAMES[meal]} de hoy`;
}

function legend(state: State, lines: Line[]): TemplateResult {
  const groups = linesByGroup(state.plan, lines);
  return html`
    <dl class="legend">
      ${groups.map(
        (entry) => html`
          <div class="legend__item">
            <span class="legend__dot" style="background:var(${COLOUR_VAR[entry.group]})"></span>
            <div>
              <dt class="legend__label">${GROUP_LABEL[entry.group]}</dt>
              <dd class="legend__value" style="margin:0">
                ${entry.lines.map((line) => lineText(state.plan, line)).join(', ')}
              </dd>
            </div>
          </div>
        `,
      )}
    </dl>
  `;
}

function optionPicker(state: State, meal: Meal): TemplateResult {
  const kind = meal === 'desayuno' ? 'breakfast' : 'snack';
  const options = meal === 'desayuno' ? state.plan.breakfast : state.plan.snack;
  return segmented(
    options.map((option) => ({ id: option.id, label: option.short })),
    optionFor(state.week, state.today, kind),
    (id) => updateWeek((week) => setOption(week, state.today, kind, id)),
    meal === 'desayuno' ? 'Elige el desayuno' : 'Elige el almuerzo',
  );
}

function supplements(state: State): TemplateResult {
  const taken = supplementsTaken(state.week, state.today);
  return html`
    <div class="row" style="align-items:flex-start;flex-direction:column;gap:2px">
      <div class="row__title">Suplementos</div>
      <div class="row__sub">Con una comida principal</div>
      <div class="pills">
        ${state.plan.supplements.map((supplement) =>
          pill(supplement.name, taken.includes(supplement.id), () =>
            updateWeek((week) => toggleSupplement(week, state.today, supplement.id)),
          ),
        )}
      </div>
    </div>
  `;
}

export function hoy(state: State): TemplateResult {
  const order = dayOrder(state.today, state.week);
  const selected = order.includes(state.meal) ? state.meal : (order[0] as Meal);
  const view = mealView(state, selected);
  const early = isEarlyTraining(state.week, state.today);

  return html`
    <section class="screen">
      <p class="screen__date">${formatLong(state.today)}</p>
      <h1 class="screen__title">Hoy</h1>

      <div class="plates-row">
        ${order.map((meal) => {
          const mini = mealView(state, meal);
          return html`
            <button class="plate-cell ${meal === selected ? 'plate-cell--on' : ''}" type="button"
                    @click=${() => set({ meal })}>
              ${hasPhoto(mini.photo)
                ? thumb({
                    id: mini.photo,
                    name: mini.name,
                    size: 56,
                    round: true,
                    selected: meal === selected,
                    eaten: isEaten(state.week, state.today, meal),
                  })
                : plate({
                    size: 56,
                    shares: mini.shares,
                    selected: meal === selected,
                    eaten: isEaten(state.week, state.today, meal),
                    libre: mini.name === 'Libre',
                    label: plateLabel(mini.name),
                  })}
              <span class="plate-cell__label">${MEAL_NAMES[meal]}</span>
            </button>
          `;
        })}
      </div>

      <div class="hero">
        ${hasPhoto(view.photo)
          ? html`
              ${header(view.photo, view.name, isEaten(state.week, state.today, selected))}
              ${macroBar(view.shares, `Reparto de ${view.name.toLowerCase()}`)}
            `
          : plate({
              size: 232,
              shares: view.shares,
              eaten: isEaten(state.week, state.today, selected),
              libre: view.name === 'Libre',
              label: plateLabel(view.name),
            })}
        <p class="hero__label">${heroLabel(state, selected)}</p>
        <h2 class="hero__name">${view.name}</h2>
        <p class="hero__sub">${view.sub}</p>
      </div>

      ${selected === 'desayuno' || selected === 'almuerzo' ? optionPicker(state, selected) : nothing}
      ${view.lines.length > 0 ? legend(state, view.lines) : nothing}

      ${view.dish && view.dish !== 'libre'
        ? html`
            <div class="actions">
              <a class="btn--primary" href="#/plato/${view.dish}/${state.today}">Ver receta</a>
              <a class="btn--icon" href="#/semana" aria-label="Cambiar el plato">${iconSwap()}</a>
            </div>
          `
        : nothing}

      <div class="panel">
        <div class="row">
          <div class="row__main">
            <div class="row__title">Entreno temprano</div>
            <div class="row__sub">
              ${early
                ? 'Almuerzo antes de entrenar, desayuno después'
                : 'Desayuno primero y almuerzo a media mañana'}
            </div>
          </div>
          ${toggleSwitch(early, (on) => updateWeek((week) => setEarlyTraining(week, state.today, on)), 'Entreno temprano')}
        </div>
        ${supplements(state)}
      </div>
    </section>
  `;
}
