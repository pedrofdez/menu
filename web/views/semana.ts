// Semana: the week as a strip of markers, then the dishes still to cook
// (redesign-handover.md §6).

import { html, nothing, type TemplateResult } from 'lit-html';
import type { Dish } from '../../core/plan.ts';
import { DAY_INITIALS, dayOfMonth, formatWeekRange } from '../../core/dates.ts';
import { type Cell, remaining, remainingCount, weekGrid } from '../../core/week.ts';
import { cookable, cookableText } from '../../core/pantry.ts';
import { openSheet, set, type DishFilter, type State } from '../store.ts';
import { groupDots } from '../ui/plate.ts';
import { tabs } from '../ui/controls.ts';
import { iconCheck, iconMove } from '../ui/icons.ts';
import { minutesText } from '../ui/format.ts';

const FILTERS: { id: DishFilter; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'puedo', label: 'Puedo hacer ya' },
  { id: 'rapidos', label: 'Rápidos' },
];

export function matchesFilter(state: State, cell: Cell): boolean {
  if (!cell.dish || cell.isLibre) return state.filter === 'todos';
  if (state.filter === 'rapidos') return cell.dish.minutes <= 20;
  if (state.filter === 'puedo') {
    const state_ = cookable(state.plan, cell.dish, state.pantry);
    return state_.kind === 'ready' || state_.kind === 'oneSwap';
  }
  return true;
}

/** One meal of one day: eaten, still to cook, or a night off. */
function mark(cell: Cell | undefined): TemplateResult {
  if (!cell || cell.isLibre) return html`<span class="mark mark--libre"></span>`;
  if (cell.eaten) return html`<span class="mark mark--done">${iconCheck()}</span>`;
  return html`<span class="mark mark--planned"></span>`;
}

function weekStrip(state: State): TemplateResult {
  const cells = weekGrid(state.plan, state.week, state.weekKey);
  return html`
    <div class="week">
      ${DAY_INITIALS.map((initial, day) => {
        const column = cells.filter((cell) => cell.day === day);
        const date = column[0]?.date ?? '';
        return html`
          <div class="week__col ${date === state.today ? 'week__col--today' : ''}">
            <span class="week__initial">${initial}</span>
            <span class="week__num">${date ? dayOfMonth(date) : ''}</span>
            ${mark(column.find((cell) => cell.slot === 'comida'))}
            ${mark(column.find((cell) => cell.slot === 'cena'))}
          </div>
        `;
      })}
    </div>
    <p class="caption">Arriba comida, abajo cena. Mueve un plato a otro día cuando quieras.</p>
  `;
}

function dishRow(state: State, cell: Cell): TemplateResult {
  const dish = cell.dish as Dish;
  const isToday = cell.date === state.today;
  return html`
    <div class="row">
      <a class="row__main" href="#/plato/${dish.id}/${cell.date}">
        <span class="row__title" style="font-size:16px">
          ${dish.name}${isToday ? html`<span class="tag">Hoy</span>` : nothing}
        </span>
        <span class="meta" style="margin-top:3px">
          ${groupDots(dish.plate)}
          <span>${minutesText(dish.minutes)} · ${cookableText(state.plan, dish, state.pantry)}</span>
        </span>
      </a>
      <button class="icon-btn" type="button" aria-label="Mover ${dish.name.toLowerCase()} a otro día"
              @click=${() => openSheet({ kind: 'mover', slot: cell.slot, day: cell.day })}>
        ${iconMove()}
      </button>
    </div>
  `;
}

export function semana(state: State): TemplateResult {
  const left = remaining(state.plan, state.week, state.weekKey);
  const count = remainingCount(state.plan, state.week, state.weekKey);
  const sections: { title: string; cells: Cell[] }[] = [
    { title: 'Comidas', cells: left.comida },
    { title: 'Cenas', cells: left.cena },
  ];

  return html`
    <section class="screen">
      <p class="screen__date">${formatWeekRange(state.weekKey)}</p>
      <h1 class="screen__title">
        ${count === 1 ? 'Te queda 1 plato' : `Te quedan ${count} platos`}
      </h1>

      ${weekStrip(state)}

      <div style="padding-top:16px">
        ${tabs(FILTERS, state.filter, (id) => set({ filter: id }), { ariaLabel: 'Filtrar los platos' })}
      </div>

      ${sections.map((section) => {
        const visible = section.cells.filter((cell) => matchesFilter(state, cell));
        return html`
          <div class="section">
            <span>${section.title}</span>
            <span class="section__count">${visible.length} por hacer</span>
          </div>
          ${visible.length === 0
            ? html`<p class="empty">Nada por aquí con este filtro.</p>`
            : visible.map((cell) => dishRow(state, cell))}
        `;
      })}
    </section>
  `;
}
