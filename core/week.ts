// The week as Pedro lives it: which dish is on which day, what he has eaten,
// which breakfast he picked, the swaps he applied and the shopping selection.
// Pure module: no DOM, no node: imports.

import { LIBRE, type Dish, type OptionId, type Plan, type Slot } from './plan.ts';
import { type IsoDate, type WeekKey, dayIndex, dayName, weekDays } from './dates.ts';

/** The five meals of a day. Dish.slot only covers the two that carry a dish. */
export type Meal = 'desayuno' | 'almuerzo' | 'comida' | 'merienda' | 'cena';
export const MEALS: readonly Meal[] = ['desayuno', 'almuerzo', 'comida', 'merienda', 'cena'];
export const MEAL_NAMES: Record<Meal, string> = {
  desayuno: 'Desayuno',
  almuerzo: 'Almuerzo',
  comida: 'Comida',
  merienda: 'Merienda',
  cena: 'Cena',
};

export interface DayAssignment {
  comida: string | null;
  cena: string | null;
}

export interface EatenEntry {
  at: string;                            // timestamp
  swaps?: Record<string, string>;        // the swaps in force when it was eaten
}

export interface WeekDoc {
  days: DayAssignment[];                                       // 7 entries, Monday first
  eaten: Record<string, EatenEntry>;                           // '2026-12-11:comida'
  /** Swaps chosen for a meal not eaten yet: key '2026-12-11:comida', from -> to. */
  swaps: Record<string, Record<string, string>>;
  options: Record<IsoDate, { breakfast: OptionId; snack: OptionId }>;
  earlyTraining: Record<IsoDate, boolean>;
  supplements: Record<IsoDate, string[]>;
  cart: { days: IsoDate[]; checked: string[] };
  updated: Record<string, string>;                             // per key, for merging
}

export function mealKey(date: IsoDate, meal: Meal): string {
  return `${date}:${meal}`;
}

function stamp(week: WeekDoc, keys: string[], at: string, patch: Partial<WeekDoc>): WeekDoc {
  const updated = { ...week.updated };
  for (const key of keys) updated[key] = at;
  return { ...week, ...patch, updated };
}

/** A fresh week with every dish on the day the plan prints it. */
export function assignWeek(plan: Plan, at: string = new Date().toISOString()): WeekDoc {
  const days: DayAssignment[] = Array.from({ length: 7 }, () => ({ comida: null, cena: null }));
  for (const dish of plan.dishes) {
    const day = days[dish.defaultDay];
    if (day) day[dish.slot] = dish.id;
  }
  return {
    days,
    eaten: {},
    swaps: {},
    options: {},
    earlyTraining: {},
    supplements: {},
    cart: { days: [], checked: [] },
    updated: { days: at },
  };
}

/** Swap two days of the same slot, so no dish is ever lost. */
export function moveDish(
  week: WeekDoc,
  slot: Slot,
  fromDay: number,
  toDay: number,
  at: string = new Date().toISOString(),
): WeekDoc {
  if (fromDay === toDay) return week;
  const from = week.days[fromDay];
  const to = week.days[toDay];
  if (!from || !to) throw new Error(`bad day index ${fromDay} -> ${toDay}`);
  const days = week.days.map((day, i) => {
    if (i === fromDay) return { ...day, [slot]: to[slot] };
    if (i === toDay) return { ...day, [slot]: from[slot] };
    return day;
  });
  return stamp(week, [`days.${fromDay}`, `days.${toDay}`], at, { days });
}

export function isEaten(week: WeekDoc, date: IsoDate, meal: Meal): boolean {
  return week.eaten[mealKey(date, meal)] !== undefined;
}

export function markEaten(
  week: WeekDoc,
  date: IsoDate,
  meal: Meal,
  at: string = new Date().toISOString(),
): WeekDoc {
  const key = mealKey(date, meal);
  const swaps = week.swaps[key];
  const entry: EatenEntry = swaps && Object.keys(swaps).length > 0 ? { at, swaps } : { at };
  return stamp(week, [`eaten.${key}`], at, { eaten: { ...week.eaten, [key]: entry } });
}

export function unmarkEaten(
  week: WeekDoc,
  date: IsoDate,
  meal: Meal,
  at: string = new Date().toISOString(),
): WeekDoc {
  const key = mealKey(date, meal);
  if (!week.eaten[key]) return week;
  const eaten = { ...week.eaten };
  delete eaten[key];
  return stamp(week, [`eaten.${key}`], at, { eaten });
}

/** The swaps in force for a meal: the ones recorded when eaten, else the pending ones. */
export function swapsFor(week: WeekDoc, date: IsoDate, meal: Meal): Record<string, string> {
  const key = mealKey(date, meal);
  return week.eaten[key]?.swaps ?? week.swaps[key] ?? {};
}

/** Apply a swap to one meal of one day only; the plan itself never changes. */
export function setSwap(
  week: WeekDoc,
  date: IsoDate,
  meal: Meal,
  from: string,
  to: string | null,
  at: string = new Date().toISOString(),
): WeekDoc {
  const key = mealKey(date, meal);
  const current = { ...(week.swaps[key] ?? {}) };
  if (to === null || to === from) delete current[from];
  else current[from] = to;
  const swaps = { ...week.swaps };
  if (Object.keys(current).length === 0) delete swaps[key];
  else swaps[key] = current;
  return stamp(week, [`swaps.${key}`], at, { swaps });
}

export function optionFor(
  week: WeekDoc,
  date: IsoDate,
  kind: 'breakfast' | 'snack',
): OptionId {
  const exact = week.options[date];
  if (exact) return exact[kind];
  // PLAN.md section 13: default to the option chosen most recently.
  const earlier = Object.keys(week.options)
    .filter((d) => d <= date)
    .sort()
    .pop();
  const previous = earlier ? week.options[earlier] : undefined;
  return previous ? previous[kind] : 'A';
}

export function setOption(
  week: WeekDoc,
  date: IsoDate,
  kind: 'breakfast' | 'snack',
  id: OptionId,
  at: string = new Date().toISOString(),
): WeekDoc {
  const current = week.options[date] ?? {
    breakfast: optionFor(week, date, 'breakfast'),
    snack: optionFor(week, date, 'snack'),
  };
  return stamp(week, [`options.${date}`], at, {
    options: { ...week.options, [date]: { ...current, [kind]: id } },
  });
}

export function isEarlyTraining(week: WeekDoc, date: IsoDate): boolean {
  return week.earlyTraining[date] === true;
}

export function setEarlyTraining(
  week: WeekDoc,
  date: IsoDate,
  on: boolean,
  at: string = new Date().toISOString(),
): WeekDoc {
  return stamp(week, [`earlyTraining.${date}`], at, {
    earlyTraining: { ...week.earlyTraining, [date]: on },
  });
}

/** The five meals in order: almuerzo comes first when he trains early. */
export function dayOrder(date: IsoDate, week: WeekDoc): Meal[] {
  if (!isEarlyTraining(week, date)) return [...MEALS];
  return ['almuerzo', 'desayuno', 'comida', 'merienda', 'cena'];
}

export function supplementsTaken(week: WeekDoc, date: IsoDate): string[] {
  return week.supplements[date] ?? [];
}

export function toggleSupplement(
  week: WeekDoc,
  date: IsoDate,
  id: string,
  at: string = new Date().toISOString(),
): WeekDoc {
  const taken = supplementsTaken(week, date);
  const next = taken.includes(id) ? taken.filter((x) => x !== id) : [...taken, id];
  return stamp(week, [`supplements.${date}`], at, {
    supplements: { ...week.supplements, [date]: next },
  });
}

export function setCartDays(
  week: WeekDoc,
  days: IsoDate[],
  at: string = new Date().toISOString(),
): WeekDoc {
  return stamp(week, ['cart'], at, { cart: { ...week.cart, days: [...days].sort() } });
}

export function toggleCartItem(
  week: WeekDoc,
  key: string,
  at: string = new Date().toISOString(),
): WeekDoc {
  const checked = week.cart.checked.includes(key)
    ? week.cart.checked.filter((x) => x !== key)
    : [...week.cart.checked, key];
  return stamp(week, ['cart'], at, { cart: { ...week.cart, checked } });
}

export interface Cell {
  day: number;              // 0 = Monday
  date: IsoDate;
  slot: Slot;
  dishId: string | null;
  dish: Dish | null;        // null for an empty slot; 'libre' resolves to its own dish
  eaten: boolean;
  isLibre: boolean;
}

/** The 14 cells of the Semana grid, Monday comida first. */
export function weekGrid(plan: Plan, week: WeekDoc, key: WeekKey): Cell[] {
  const dates = weekDays(key);
  const cells: Cell[] = [];
  for (let day = 0; day < 7; day++) {
    const date = dates[day] as IsoDate;
    const assignment = week.days[day] ?? { comida: null, cena: null };
    for (const slot of ['comida', 'cena'] as const) {
      const dishId = assignment[slot];
      cells.push({
        day,
        date,
        slot,
        dishId,
        dish: dishId ? plan.dishes.find((d) => d.id === dishId) ?? null : null,
        eaten: isEaten(week, date, slot),
        isLibre: dishId === LIBRE,
      });
    }
  }
  return cells;
}

/** What is still to cook, by slot: drives Semana and "Te quedan N platos". */
export function remaining(plan: Plan, week: WeekDoc, key: WeekKey): Record<Slot, Cell[]> {
  const cells = weekGrid(plan, week, key).filter((c) => !c.eaten && c.dishId !== null);
  return {
    comida: cells.filter((c) => c.slot === 'comida'),
    cena: cells.filter((c) => c.slot === 'cena'),
  };
}

export function remainingCount(plan: Plan, week: WeekDoc, key: WeekKey): number {
  const left = remaining(plan, week, key);
  return left.comida.length + left.cena.length;
}

/** The dish assigned to a meal, taking the week's moves into account. */
export function dishFor(plan: Plan, week: WeekDoc, date: IsoDate, slot: Slot): Dish | null {
  const assignment = week.days[dayIndex(date)];
  const id = assignment ? assignment[slot] : null;
  return id ? plan.dishes.find((d) => d.id === id) ?? null : null;
}

/** 'Salmón caprese del domingo' — used by the shopping list and the Semana rows. */
export function dishWhen(dish: Dish, date: IsoDate): string {
  return `${dish.name} del ${dayName(date)}`;
}

// --- merging two copies (PLAN.md section 7) ---------------------------------
// One user, mostly one device, so the rule is simple: every change stamps its
// own key in `updated`, and on a conflict the newer stamp wins, key by key.

const stampOf = (doc: WeekDoc, key: string): string => doc.updated[key] ?? '';

/** Of two documents, the one whose `key` was touched later. Ties go to `a`. */
function newer(a: WeekDoc, b: WeekDoc, key: string): WeekDoc {
  return stampOf(a, key) >= stampOf(b, key) ? a : b;
}

function mergeMap<T>(
  a: WeekDoc,
  b: WeekDoc,
  prefix: string,
  read: (doc: WeekDoc) => Record<string, T>,
): Record<string, T> {
  const out: Record<string, T> = {};
  const subKeys = new Set([...Object.keys(read(a)), ...Object.keys(read(b))]);
  for (const key of [...Object.keys(a.updated), ...Object.keys(b.updated)]) {
    if (key.startsWith(`${prefix}.`)) subKeys.add(key.slice(prefix.length + 1));
  }
  for (const subKey of subKeys) {
    const key = `${prefix}.${subKey}`;
    const stamped = stampOf(a, key) !== '' || stampOf(b, key) !== '';
    // Without a stamp on either side there is nothing to decide with, so keep
    // whatever exists rather than dropping it.
    const winner = stamped ? newer(a, b, key) : (read(a)[subKey] !== undefined ? a : b);
    const value = read(winner)[subKey];
    if (value !== undefined) out[subKey] = value;
  }
  return out;
}

/**
 * Merge the phone's copy with the server's, key by key, newest wins. Used when
 * a save comes back 409 because the server moved on.
 */
export function mergeWeek(local: WeekDoc, remote: WeekDoc): WeekDoc {
  const base = newer(local, remote, 'days');
  const days = base.days.map((day, index) => {
    const key = `days.${index}`;
    if (stampOf(local, key) === '' && stampOf(remote, key) === '') return day;
    return newer(local, remote, key).days[index] ?? day;
  });

  const updated: Record<string, string> = { ...remote.updated };
  for (const [key, at] of Object.entries(local.updated)) {
    if (at > (updated[key] ?? '')) updated[key] = at;
  }

  return {
    days,
    eaten: mergeMap(local, remote, 'eaten', (doc) => doc.eaten),
    swaps: mergeMap(local, remote, 'swaps', (doc) => doc.swaps),
    options: mergeMap(local, remote, 'options', (doc) => doc.options),
    earlyTraining: mergeMap(local, remote, 'earlyTraining', (doc) => doc.earlyTraining),
    supplements: mergeMap(local, remote, 'supplements', (doc) => doc.supplements),
    cart: newer(local, remote, 'cart').cart,
    updated,
  };
}
