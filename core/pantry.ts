// What is at home, and what that means for the dishes still to cook.
// Pure module: no DOM, no node: imports.

import { type Dish, type Ingredient, type Line, type Plan, ingredient } from './plan.ts';
import { type SwapOption, swapOptions, swapSentence } from './swaps.ts';

export interface PantryDoc {
  have: string[];                    // ingredient ids; v1 tracks presence, not amounts
  updated: Record<string, string>;
}

export function emptyPantry(): PantryDoc {
  return { have: [], updated: {} };
}

export function hasAtHome(pantry: PantryDoc, id: string): boolean {
  return pantry.have.includes(id);
}

export function setAtHome(
  pantry: PantryDoc,
  id: string,
  on: boolean,
  at: string = new Date().toISOString(),
): PantryDoc {
  const have = on
    ? pantry.have.includes(id) ? pantry.have : [...pantry.have, id].sort()
    : pantry.have.filter((x) => x !== id);
  return { have, updated: { ...pantry.updated, [id]: at } };
}

export function togglePantry(
  pantry: PantryDoc,
  id: string,
  at: string = new Date().toISOString(),
): PantryDoc {
  return setAtHome(pantry, id, !hasAtHome(pantry, id), at);
}

/**
 * Cupboard staples: spices, AOVE, honey, mustard, tinned tomato. The plan gives
 * them no amount and they are always in the house, so they are left out of both
 * the cookable check and the shopping list. A sauce bought fresh (tzatziki) is
 * group 'extra' too but sits in another aisle, so it stays on the list.
 */
export function isStaple(ing: Ingredient): boolean {
  return ing.group === 'extra' && ing.aisle === 'pantry';
}

/** The lines of a dish that have to be in the house to cook it. */
export function neededLines(plan: Plan, dish: Dish): Line[] {
  return dish.lines.filter((line) => !isStaple(ingredient(plan, line.ingredient)));
}

export type Cookable =
  | { kind: 'ready' }
  | { kind: 'oneSwap'; line: Line; option: SwapOption }
  | { kind: 'missing'; items: Ingredient[] };

/** Can this dish be cooked now, now with one swap, or not yet? */
export function cookable(plan: Plan, dish: Dish, pantry: PantryDoc): Cookable {
  const missing = neededLines(plan, dish).filter((line) => !hasAtHome(pantry, line.ingredient));
  if (missing.length === 0) return { kind: 'ready' };
  if (missing.length === 1) {
    const line = missing[0] as Line;
    const option = swapOptions(plan, line, pantry).find((o) => o.atHome);
    if (option) return { kind: 'oneSwap', line, option };
  }
  return { kind: 'missing', items: missing.map((line) => ingredient(plan, line.ingredient)) };
}

/**
 * How much of a dish is already at home: lines counted, not quantities, and
 * only the ones worth counting (the cupboard staples are assumed). Despensa
 * fills each row by have / total (redesign-handover.md §7).
 */
export function coverage(plan: Plan, dish: Dish, pantry: PantryDoc): { have: number; total: number } {
  const lines = neededLines(plan, dish);
  const have = lines.filter((line) => hasAtHome(pantry, line.ingredient)).length;
  return { have, total: lines.length };
}

/** The status line under a dish in Semana and Despensa. */
export function cookableText(plan: Plan, dish: Dish, pantry: PantryDoc): string {
  const state = cookable(plan, dish, pantry);
  if (state.kind === 'ready') return 'Tienes todo lo que necesitas';
  if (state.kind === 'oneSwap') return swapSentence(plan, state.line, state.option);
  if (state.items.length === 1) {
    const name = (state.items[0] as Ingredient).name.toLowerCase();
    return `${/s$/.test(name) ? 'Te faltan' : 'Te falta'} ${name}`;
  }
  return `Te faltan ${state.items.length} cosas`;
}

export interface PantryChip {
  ingredient: string;
  name: string;
  atHome: boolean;
}

export interface PantrySection {
  id: 'protein' | 'carb' | 'dairy' | 'other';
  name: string;
  chips: PantryChip[];
  missing: number;
}

const SECTION_NAMES: Record<PantrySection['id'], string> = {
  protein: 'Proteínas',
  carb: 'Hidratos',
  dairy: 'Lácteos',
  other: 'Otros',
};

function sectionOf(ing: Ingredient): PantrySection['id'] {
  if (ing.group === 'protein') return 'protein';
  if (ing.group === 'carb') return 'carb';
  if (ing.aisle === 'dairy') return 'dairy';
  return 'other';
}

/** Every ingredient the given dishes and the daily meals need, staples aside. */
export function relevantIngredients(plan: Plan, dishes: Dish[]): string[] {
  const ids = new Set<string>();
  const add = (lines: Line[]) => {
    for (const line of lines) {
      const ing = ingredient(plan, line.ingredient);
      if (!isStaple(ing)) ids.add(ing.id);
    }
  };
  for (const dish of dishes) add(dish.lines);
  for (const option of plan.breakfast) add(option.lines);
  for (const option of plan.snack) add(option.lines);
  add(plan.merienda);
  add(plan.extras.comida);
  add(plan.extras.cena);
  return [...ids];
}

/** The Despensa panels: Proteínas, Hidratos, Lácteos, Otros. */
export function pantrySections(plan: Plan, ids: string[], pantry: PantryDoc): PantrySection[] {
  const sections: PantrySection[] = (['protein', 'carb', 'dairy', 'other'] as const).map((id) => ({
    id,
    name: SECTION_NAMES[id],
    chips: [],
    missing: 0,
  }));
  for (const id of ids) {
    const ing = plan.ingredients[id];
    if (!ing || isStaple(ing)) continue;
    const section = sections.find((s) => s.id === sectionOf(ing));
    if (!section) continue;
    const atHome = hasAtHome(pantry, id);
    section.chips.push({ ingredient: id, name: ing.name, atHome });
    if (!atHome) section.missing += 1;
  }
  for (const section of sections) {
    section.chips.sort((a, b) =>
      a.atHome === b.atHome ? a.name.localeCompare(b.name, 'es') : a.atHome ? -1 : 1,
    );
  }
  return sections.filter((s) => s.chips.length > 0);
}

/** 'Con lo que tienes puedes cocinar 3 de los platos que quedan, y 2 más con un cambio.' */
export function despensaSummary(plan: Plan, dishes: Dish[], pantry: PantryDoc): string {
  let ready = 0;
  let oneSwap = 0;
  for (const dish of dishes) {
    const state = cookable(plan, dish, pantry);
    if (state.kind === 'ready') ready += 1;
    else if (state.kind === 'oneSwap') oneSwap += 1;
  }
  if (ready === 0 && oneSwap === 0) return 'Con lo que tienes no puedes hacer ninguno de los platos que quedan.';
  const first = ready === 1
    ? 'Con lo que tienes puedes cocinar 1 de los platos que quedan'
    : `Con lo que tienes puedes cocinar ${ready} de los platos que quedan`;
  if (oneSwap === 0) return `${first}.`;
  return `${first}, y ${oneSwap} ${oneSwap === 1 ? 'más con un cambio' : 'más con un cambio'}.`;
}

/** Merge two pantries: each ingredient was last changed on one side or the other. */
export function mergePantry(local: PantryDoc, remote: PantryDoc): PantryDoc {
  const ids = new Set([
    ...local.have,
    ...remote.have,
    ...Object.keys(local.updated),
    ...Object.keys(remote.updated),
  ]);
  const have: string[] = [];
  const updated: Record<string, string> = {};
  for (const id of ids) {
    const mine = local.updated[id] ?? '';
    const theirs = remote.updated[id] ?? '';
    const winner = mine >= theirs ? local : remote;
    const stamp = mine >= theirs ? mine : theirs;
    if (stamp !== '') updated[id] = stamp;
    // With no stamp either way, keep it if either side has it.
    const present = stamp === ''
      ? local.have.includes(id) || remote.have.includes(id)
      : winner.have.includes(id);
    if (present) have.push(id);
  }
  return { have: have.sort(), updated };
}
