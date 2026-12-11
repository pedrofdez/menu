// The swap rules from page 2 of the plan (PLAN.md section 5.2).
// Pure module: no DOM, no node: imports.

import {
  type Ingredient,
  type Line,
  type Plan,
  type SwapClassId,
  type Unit,
  ingredient,
  swapClass,
} from './plan.ts';
import type { PantryDoc } from './pantry.ts';

export interface SwapOption {
  ingredient: string;
  name: string;
  qty: number | null;      // converted amount; null = al gusto
  unit: Unit;
  atHome: boolean;         // in the pantry right now
  glutenFree: boolean;
  /** Grams more (+) or less (-) than the line being replaced: the white-fish 50 g. */
  delta: number;
}

/** The plan's amounts are all multiples of five, so conversions stay readable. */
function roundG(grams: number): number {
  return Math.round(grams / 5) * 5;
}

/** Can one ingredient stand in for another at all, quantities aside? */
export function canSwap(from: Ingredient, to: Ingredient): boolean {
  if (from.id === to.id) return false;
  if (!from.swap || from.swap !== to.swap) return false;
  // Fish swap within their family; fish for meat (and meat for fish) is allowed.
  if (from.family && to.family && from.family !== to.family) return false;
  return true;
}

/**
 * The equivalent amount of `to` for `qty` of `from`, or null when the swap is not
 * allowed or the amount is al gusto (vegetables). PLAN.md 5.2:
 *   qty_to = (qty_from - addG_from) / factor_from * factor_to + addG_to
 */
export function convert(qty: number | null, from: string, to: string, plan: Plan): number | null {
  const a = plan.ingredients[from];
  const b = plan.ingredients[to];
  if (!a || !b) return null;
  if (from === to) return qty;
  if (!canSwap(a, b)) return null;
  if (qty === null) return null;
  const cls = swapClass(plan, a.swap as SwapClassId);
  const ma = cls.members[from];
  const mb = cls.members[to];
  if (!ma || !mb) return null;
  const base = (qty - (ma.addG ?? 0)) / (ma.factor ?? 1);
  return roundG(base * (mb.factor ?? 1) + (mb.addG ?? 0));
}

/** What the Cambio sheet offers for one line of a dish. */
export function swapOptions(plan: Plan, line: Line, pantry: PantryDoc): SwapOption[] {
  const from = plan.ingredients[line.ingredient];
  if (!from?.swap) return [];
  if (line.unit === 'ud' || line.unit === 'ml') return []; // only weights and al gusto swap
  const atHome = new Set(pantry.have);
  const options: SwapOption[] = [];
  for (const id of Object.keys(swapClass(plan, from.swap).members)) {
    const to = plan.ingredients[id];
    if (!to || !canSwap(from, to)) continue;
    const qty = line.unit === 'free' ? null : convert(line.qty, from.id, id, plan);
    if (line.unit !== 'free' && qty === null) continue;
    options.push({
      ingredient: id,
      name: to.name,
      qty,
      unit: line.unit,
      atHome: atHome.has(id),
      glutenFree: to.glutenFree === true,
      delta: qty === null || line.qty === null ? 0 : qty - line.qty,
    });
  }
  // What is already at home first, then alphabetically: the sheet is a shopping aid.
  return options.sort((a, b) =>
    a.atHome === b.atHome ? a.name.localeCompare(b.name, 'es') : a.atHome ? -1 : 1,
  );
}

/** The rule sentence shown in the Cambio sheet. */
export function swapRuleText(plan: Plan, line: Line): string {
  const from = plan.ingredients[line.ingredient];
  if (!from?.swap) return '';
  const rules: Record<SwapClassId, string> = {
    protein: 'Tu plan permite otra proteína en la misma cantidad. Si es pescado blanco, 50 g más.',
    cereal: 'Arroz, pasta, quinoa y cuscús se cambian entre sí en la misma cantidad.',
    tuber: '200 g de patata son 100 g de ñoquis o 150 g de boniato.',
    veg: 'Las verduras se cambian por otras, en la cantidad que quieras.',
  };
  const base = rules[from.swap];
  if (from.family === 'oily') return `${base} El pescado azul solo se cambia por otro azul o por carne.`;
  if (from.family === 'white') return `${base} El pescado blanco solo se cambia por otro blanco o por carne.`;
  return base;
}

/** 'Cambia el boniato por 160 g de patata' — the Semana status line and the Cambio button. */
export function swapSentence(plan: Plan, line: Line, option: SwapOption): string {
  const from = ingredient(plan, line.ingredient);
  const amount = option.qty === null ? 'lo que quieras de' : `${option.qty} g de`;
  return `Cambia ${article(from.name)} por ${amount} ${option.name.toLowerCase()}`;
}

/** Spanish article for an ingredient name, good enough for the plan's own words. */
export function article(name: string): string {
  const lower = name.toLowerCase();
  const feminine = /^(ternera|pasta|patata|merluza|dorada|caballa|quinoa|judía|cebolla|zanahoria|leche|nata|miel|fruta|manzana|mozzarella|avena)/.test(lower);
  return `${feminine ? 'la' : 'el'} ${lower}`;
}
