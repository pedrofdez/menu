// Cambio: swap one ingredient of one meal of one day (PLAN.md 8.4). The swap is
// always worked out from the line the plan prints, so applying one twice, or
// undoing it, never drifts.

import { html, nothing, type TemplateResult } from 'lit-html';
import { type PlateGroup, ingredient } from '../../core/plan.ts';
import { setSwap, swapsFor } from '../../core/week.ts';
import { type SwapOption, swapOptions, swapRuleText } from '../../core/swaps.ts';
import { closeSheet, set, updateWeek, type CambioSheet, type State } from '../store.ts';
import { plate } from '../ui/plate.ts';
import { sheet } from '../ui/sheet.ts';

/** 'Pescado blanco', 'Carne', 'Tubérculo': what kind of thing an option is. */
export function optionKind(state: State, id: string): string {
  const ing = ingredient(state.plan, id);
  if (ing.family === 'oily') return 'Pescado azul';
  if (ing.family === 'white') return 'Pescado blanco';
  switch (ing.swap) {
    case 'protein': return 'Carne';
    case 'cereal': return 'Cereal';
    case 'tuber': return 'Tubérculo';
    default: return 'Verdura';
  }
}

export function amountText(option: SwapOption): string {
  return option.qty === null ? 'lo que quieras' : `${option.qty} ${option.unit}`;
}

export function cambio(state: State, open: CambioSheet): TemplateResult {
  const dish = state.plan.dishes.find((d) => d.id === open.dish);
  const line = dish?.lines.find((l) => l.ingredient === open.ingredient);
  if (!dish || !line) return html``;

  const from = ingredient(state.plan, line.ingredient);
  const options = swapOptions(state.plan, line, state.pantry);
  const current = swapsFor(state.week, open.date, open.meal)[from.id] ?? null;
  const chosen = state.choice ?? current;
  const picked = options.find((option) => option.ingredient === chosen) ?? null;
  const group: PlateGroup = from.group === 'extra' ? 'veg' : from.group;

  const body = html`
    <div class="row" style="border:0;padding-bottom:0">
      ${plate({ size: 56, shares: dish.plate, highlight: group, label: `Grupo de ${from.name.toLowerCase()}` })}
      <span class="row__main">
        <span class="row__sub" style="margin:0">Cambiar en ${dish.name.toLowerCase()}</span>
        <h2 class="sheet__title">${from.name}</h2>
      </span>
    </div>
    <p class="caption">${swapRuleText(state.plan, line)}</p>

    <div style="margin-top:8px">
      ${options.map(
        (option) => html`
          <button class="row" type="button" @click=${() => set({ choice: option.ingredient })}>
            <span class="radio ${option.ingredient === chosen ? 'radio--on' : ''}"></span>
            <span class="row__main">
              <span class="row__title">${option.name}</span>
              <span class="row__sub">${optionKind(state, option.ingredient)}</span>
            </span>
            <span class="row__qty">${amountText(option)}</span>
            <span class="row__right" style="color:${option.atHome ? 'var(--ok-text)' : 'var(--text2)'}">
              ${option.atHome ? 'En casa' : 'No tienes'}
            </span>
          </button>
        `,
      )}
    </div>

    <div style="padding-top:16px">
      <button class="btn" type="button" ?disabled=${picked === null} style="width:100%"
              
        @click=${() => {
                if (!picked) return;
                updateWeek((week) => setSwap(week, open.date, open.meal, from.id, picked.ingredient));
                closeSheet();
              }}>
        ${picked ? `Usar ${amountText(picked)} de ${picked.name.toLowerCase()}` : 'Elige un cambio'}
      </button>
    </div>
    ${current
      ? html`
          <p style="text-align:center;margin:14px 0 2px">
            <button class="row__sub" type="button" style="text-decoration:underline"
                    @click=${() => {
                      updateWeek((week) => setSwap(week, open.date, open.meal, from.id, null));
                      closeSheet();
                    }}>
              Volver a ${from.name.toLowerCase()}
            </button>
          </p>
        `
      : nothing}
  `;

  return sheet(`Cambiar ${from.name.toLowerCase()}`, body, closeSheet);
}
