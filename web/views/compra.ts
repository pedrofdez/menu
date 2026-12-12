// Compra: the list for the days chosen, ticked off in the shop (PLAN.md 8.4).

import { html, nothing, type TemplateResult } from 'lit-html';
import {
  atHomeSummary,
  defaultCartDays,
  formatAmount,
  shoppingList,
  type ListLine,
} from '../../core/shopping.ts';
import { addDays, dayOfMonth, DAY_INITIALS, dayIndex, weekKey } from '../../core/dates.ts';
import { setCartDays, toggleCartItem } from '../../core/week.ts';
import { updateWeek, type State } from '../store.ts';
import { linkRow } from '../ui/controls.ts';
import { iconCheck, iconJar } from '../ui/icons.ts';

/** The seven days he can shop for, starting today. */
function stripDays(state: State): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(state.today, i));
}

function dayStrip(state: State, selected: string[]): TemplateResult {
  const days = stripDays(state);
  const thisWeek = days.filter((date) => weekKey(date) === state.weekKey).length;

  return html`
    <div class="days">
      ${days.map((date) => {
        const on = selected.includes(date);
        return html`
          <button class="day ${on ? 'day--on' : ''}" type="button" aria-pressed="${on}"
                  @click=${() => {
                    // Tapping a day stretches the range from today to it.
                    const upTo = days.slice(0, days.indexOf(date) + 1);
                    updateWeek((week) => setCartDays(week, upTo));
                  }}>
            <span>${DAY_INITIALS[dayIndex(date)]}</span>
            <b>${dayOfMonth(date)}</b>
          </button>
        `;
      })}
    </div>
    <div class="days-labels">
      <span style="flex:${thisWeek}">Esta semana</span>
      ${thisWeek < days.length
        ? html`<span style="flex:${days.length - thisWeek};padding-left:4px">Semana que viene</span>`
        : nothing}
    </div>
  `;
}

function itemRow(state: State, line: ListLine): TemplateResult {
  return html`
    <button class="row ${line.checked ? 'row--checked' : ''}" type="button"
            aria-pressed="${line.checked}"
            @click=${() => updateWeek((week) => toggleCartItem(week, line.key))}>
      <span class="check ${line.checked ? 'check--on' : ''}">${iconCheck()}</span>
      <span class="row__main">
        <span class="row__title">${line.name}</span>
        <span class="row__sub">${line.forWhat.join(' · ')}</span>
      </span>
      <span class="row__qty">${formatAmount(line)}</span>
    </button>
  `;
}

export function compra(state: State): TemplateResult {
  const days = state.week.cart.days.length > 0 ? state.week.cart.days : defaultCartDays(state.today);
  const list = shoppingList(state.plan, state.week, days, state.pantry, state.today, state.weekKey);
  const done = list.total === 0 ? 0 : Math.round((list.checked / list.total) * 100);

  return html`
    <section class="screen">
      <p class="screen__date">La compra</p>
      <h1 class="screen__title">${list.title}</h1>

      ${dayStrip(state, days)}
      ${list.note ? html`<p class="caption">${list.note}</p>` : nothing}

      <div class="progress">
        <span class="progress__text">${list.checked} de ${list.total} en el carro</span>
        <span class="progress__track"><span class="progress__bar" style="width:${done}%"></span></span>
      </div>

      ${list.toBuy.map(
        (section) => html`
          <div class="section">
            <span>${section.name}</span>
            <span class="section__count">${section.lines.length}</span>
          </div>
          ${section.lines.map((line) => itemRow(state, line))}
        `,
      )}

      ${list.total === 0
        ? html`<p class="empty">No hace falta comprar nada para estos días.</p>`
        : nothing}

      ${list.atHome.length > 0
        ? linkRow(iconJar(), atHomeSummary(list.atHome), 'Revisa que te llegue', '#/despensa')
        : nothing}
    </section>
  `;
}
