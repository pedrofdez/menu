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
import { iconCheck } from '../ui/icons.ts';

/** The seven days he can shop for, starting today. */
function stripDays(state: State): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(state.today, i));
}

function dayStrip(state: State, selected: string[]): TemplateResult {
  const days = stripDays(state);
  const groups = [
    { label: 'Esta semana', days: days.filter((date) => weekKey(date) === state.weekKey) },
    { label: 'Semana que viene', days: days.filter((date) => weekKey(date) !== state.weekKey) },
  ].filter((group) => group.days.length > 0);

  return html`
    <div class="panel panel--grid">
      <div class="strip">
        ${groups.map(
          (group) => html`
            <div class="strip__group" style="flex:${group.days.length}">
              <p class="strip__label">${group.label}</p>
              <div class="strip__days">
                ${group.days.map((date) => {
                  const on = selected.includes(date);
                  const first = on && !selected.includes(addDays(date, -1));
                  const last = on && !selected.includes(addDays(date, 1));
                  const shape = !on ? '' : first && last ? 'strip__cell--only'
                    : first ? 'strip__cell--start' : last ? 'strip__cell--end' : '';
                  return html`
                    <button class="strip__cell ${on ? 'strip__cell--on' : ''} ${shape}" type="button"
                            aria-pressed="${on}"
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
            </div>
          `,
        )}
      </div>
    </div>
  `;
}

function itemRow(state: State, line: ListLine): TemplateResult {
  return html`
    <button class="row ing ${line.checked ? 'row--checked' : ''}" type="button"
            aria-pressed="${line.checked}"
            @click=${() => updateWeek((week) => toggleCartItem(week, line.key))}>
      <span class="check ${line.checked ? 'check--on' : ''}">${iconCheck()}</span>
      <span class="row__main">
        <span class="row__title">${line.name}</span>
        <span class="row__sub">${line.forWhat.join(' · ')}</span>
      </span>
      <span class="ing__qty">${formatAmount(line)}</span>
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
          <h2 class="section-h">
            ${section.name}
            <span class="section-h__count">${section.lines.length}</span>
          </h2>
          <div class="panel">${section.lines.map((line) => itemRow(state, line))}</div>
        `,
      )}

      ${list.total === 0
        ? html`<div class="panel panel--plain"><p class="row__sub" style="margin:0">No hace falta comprar nada para estos días.</p></div>`
        : nothing}

      ${list.atHome.length > 0
        ? html`
            <a class="panel row" href="#/despensa" style="margin-top:22px">
              <span class="row__main">
                <span class="row__title">${atHomeSummary(list.atHome)}</span>
                <span class="row__sub">Revisa que te llegue.</span>
              </span>
            </a>
          `
        : nothing}
    </section>
  `;
}
