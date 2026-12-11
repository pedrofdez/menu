// Shared fixture: the real plan file, so the rules are tested against the data
// the app actually ships with.

import { readFileSync } from 'node:fs';
import { loadPlan, type Plan } from '../core/plan.ts';
import { assignWeek, type WeekDoc } from '../core/week.ts';
import { emptyPantry, setAtHome, type PantryDoc } from '../core/pantry.ts';
import type { Line } from '../core/plan.ts';

export const plan: Plan = loadPlan(
  JSON.parse(readFileSync(new URL('../data/plan-nov26.json', import.meta.url), 'utf8')),
);

/** A fixed moment, so timestamps in the docs are predictable. */
export const AT = '2026-12-11T10:00:00.000Z';
/** Friday of the week the mockup shows (PLAN.md section 8.4). */
export const FRIDAY = '2026-12-11';
export const MONDAY = '2026-12-07';
export const WEEK = '2026-W50';

export function freshWeek(): WeekDoc {
  return assignWeek(plan, AT);
}

export function pantryWith(...ids: string[]): PantryDoc {
  return ids.reduce((pantry, id) => setAtHome(pantry, id, true, AT), emptyPantry());
}

/** The line of a dish for one ingredient, for swap tests. */
export function lineOf(dishId: string, ingredientId: string): Line {
  const dish = plan.dishes.find((d) => d.id === dishId);
  if (!dish) throw new Error(`no dish ${dishId}`);
  const line = dish.lines.find((l) => l.ingredient === ingredientId);
  if (!line) throw new Error(`${dishId} has no ${ingredientId}`);
  return line;
}
