// "Mover a…": put a dish on another day. The two days swap, so the week always
// keeps its fourteen dishes (PLAN.md 8.4).

import { html, type TemplateResult } from 'lit-html';
import { DAY_NAMES } from '../../core/dates.ts';
import { moveDish, weekGrid } from '../../core/week.ts';
import { closeSheet, updateWeek, type MoverSheet, type State } from '../store.ts';
import { sheet } from '../ui/sheet.ts';
import { plate, plateLabel } from '../ui/plate.ts';
import { hasPhoto, thumb } from '../ui/photo.ts';

export function mover(state: State, open: MoverSheet): TemplateResult {
  const cells = weekGrid(state.plan, state.week, state.weekKey).filter((cell) => cell.slot === open.slot);
  const from = cells.find((cell) => cell.day === open.day);
  if (!from?.dish) return html``;

  const body = html`
    <div class="sheet__head">
      ${hasPhoto(from.dish.id)
        ? thumb({ id: from.dish.id, name: from.dish.name, size: 60 })
        : plate({ size: 60, shares: from.dish.plate, label: plateLabel(from.dish.name) })}
      <div>
        <p class="sheet__eyebrow">Mover ${open.slot === 'comida' ? 'la comida' : 'la cena'} a otro día</p>
        <h2 class="sheet__title">${from.dish.name}</h2>
      </div>
    </div>
    <p class="sheet__rule">Los dos días se intercambian, así que no pierdes ningún plato.</p>

    <div class="panel">
      ${cells.map(
        (cell) => html`
          <button class="row" type="button" ?disabled=${cell.day === open.day}
                  @click=${() => {
                    updateWeek((week) => moveDish(week, open.slot, open.day, cell.day));
                    closeSheet();
                  }}>
            <span class="row__main">
              <span class="row__title">${(DAY_NAMES[cell.day] ?? '').replace(/^./, (c) => c.toUpperCase())}</span>
              <span class="row__sub">${cell.dish ? cell.dish.name : 'Sin plato'}</span>
            </span>
            <span class="row__right">${cell.day === open.day ? 'Ahora' : 'Mover aquí'}</span>
          </button>
        `,
      )}
    </div>
  `;

  return sheet('Mover a otro día', body, closeSheet);
}
