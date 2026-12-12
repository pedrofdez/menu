// Semana: the fourteen dishes of the week (PLAN.md 8.4).

import { html, nothing, type TemplateResult } from 'lit-html';
import type { Dish } from '../../core/plan.ts';
import { DAY_INITIALS, formatWeekRange } from '../../core/dates.ts';
import { type Cell, remaining, remainingCount, weekGrid } from '../../core/week.ts';
import { cookable, cookableText } from '../../core/pantry.ts';
import { openSheet, set, type DishFilter, type State } from '../store.ts';
import { plate, plateLabel } from '../ui/plate.ts';
import { hasPhoto, thumb } from '../ui/photo.ts';
import { segmented } from '../ui/controls.ts';
import { iconMove } from '../ui/icons.ts';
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

function statusLine(state: State, cell: Cell): TemplateResult {
  if (cell.isLibre) return html`<div class="status status--none">Sin plan, eliges tú</div>`;
  if (!cell.dish) return nothing as unknown as TemplateResult;
  const text = cookableText(state.plan, cell.dish, state.pantry);
  const kind = cookable(state.plan, cell.dish, state.pantry).kind;
  const cls = kind === 'ready' ? 'status--ready' : kind === 'oneSwap' ? 'status--swap' : 'status--none';
  return html`<div class="status ${cls}">${text}</div>`;
}

function dishRow(state: State, cell: Cell): TemplateResult {
  const dish = cell.dish as Dish;
  const isToday = cell.date === state.today;
  return html`
    <div class="row ing">
      <a class="row__link" href="#/plato/${dish.id}/${cell.date}">
        ${hasPhoto(dish.id)
          ? thumb({ id: dish.id, name: dish.name, size: 48, eaten: cell.eaten })
          : plate({
              size: 44,
              shares: dish.plate,
              libre: cell.isLibre,
              label: plateLabel(dish.name),
            })}
        <span class="row__main">
          <span class="row__title">
            ${dish.name}
            ${isToday ? html`<span class="tag">Hoy</span>` : nothing}
          </span>
          ${statusLine(state, cell)}
        </span>
        <span class="row__right">${cell.isLibre ? '' : minutesText(dish.minutes)}</span>
      </a>
      <button class="ing__swap" type="button" aria-label="Mover ${dish.name.toLowerCase()} a otro día"
              @click=${() => openSheet({ kind: 'mover', slot: cell.slot, day: cell.day })}>
        <span>${iconMove()}</span>
      </button>
    </div>
  `;
}

function grid(state: State): TemplateResult {
  const cells = weekGrid(state.plan, state.week, state.weekKey);
  return html`
    <div class="panel panel--grid">
      <div class="grid">
        ${DAY_INITIALS.map((initial, day) => {
          const column = cells.filter((cell) => cell.day === day);
          const date = column[0]?.date ?? '';
          const past = date < state.today;
          return html`
            <div class="grid__col ${date === state.today ? 'grid__col--today' : ''}">
              <span class="grid__head">${initial}</span>
              ${column.map((cell) =>
                html`
                  <span class="grid__cell">
                    ${hasPhoto(cell.dish?.id)
                      ? thumb({
                          id: cell.dish?.id ?? '',
                          name: cell.dish?.name ?? '',
                          size: 38,
                          dimmed: past || cell.eaten,
                        })
                      : plate({
                          size: 32,
                          shares: cell.dish?.plate ?? {},
                          dimmed: past || cell.eaten,
                          libre: cell.isLibre,
                          label: cell.dish ? plateLabel(cell.dish.name) : 'Sin plato',
                        })}
                  </span>
                `,
              )}
            </div>
          `;
        })}
      </div>
      <p class="caption">En gris, lo que ya has comido. Mueve un plato a otro día cuando quieras.</p>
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

      ${grid(state)}
      ${segmented(FILTERS, state.filter, (id) => set({ filter: id }), 'Filtrar los platos')}

      ${sections.map((section) => {
        const visible = section.cells.filter((cell) => matchesFilter(state, cell));
        return html`
          <h2 class="section-h">
            ${section.title}
            <span class="section-h__count">${visible.length} por hacer</span>
          </h2>
          <div class="panel">
            ${visible.length === 0
              ? html`<p class="row row__sub">Nada por aquí con este filtro.</p>`
              : visible.map((cell) => dishRow(state, cell))}
          </div>
        `;
      })}
    </section>
  `;
}
