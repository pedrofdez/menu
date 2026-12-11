// The shopping list: days -> lines -> totals -> at home or to buy -> by aisle
// (PLAN.md section 6). Pure module: no DOM, no node: imports.

import {
  AISLES,
  LIBRE,
  type Aisle,
  type Dish,
  type Group,
  type Line,
  type Plan,
  type Slot,
  type Unit,
  ingredient,
} from './plan.ts';
import {
  type IsoDate,
  type WeekKey,
  addDays,
  dayIndex,
  isInWeek,
  joinSpanish,
  relativeDayName,
  weekKey,
} from './dates.ts';
import { type PantryDoc, hasAtHome, isStaple } from './pantry.ts';
import { convert } from './swaps.ts';
import {
  type Meal,
  type WeekDoc,
  dishWhen,
  isEaten,
  optionFor,
  swapsFor,
} from './week.ts';

export const AISLE_NAMES: Record<Aisle, string> = {
  'meat-fish': 'Carne y pescado',
  produce: 'Fruta y verdura',
  dairy: 'Lácteos',
  bakery: 'Panadería',
  pantry: 'Despensa',
  frozen: 'Congelados',
};

export interface ListLine {
  ingredient: string;
  name: string;
  group: Group;
  aisle: Aisle;
  qty: number | null;      // total for the selected days; null = al gusto
  unit: Unit;
  buyUnit?: string;        // what to buy when there is no amount
  forWhat: string[];       // 'Salmón caprese del domingo', 'Desayunos'
  key: string;             // cart key, '<ingredient>:<unit>'
  checked: boolean;
}

export interface ShoppingSection {
  aisle: Aisle;
  name: string;
  lines: ListLine[];
}

export interface ShoppingList {
  days: IsoDate[];
  title: string;           // 'Para hoy, sábado y domingo'
  note: string;            // 'Incluye 2 desayunos de huevos...'
  toBuy: ShoppingSection[];
  atHome: ListLine[];
  total: number;           // lines to buy
  checked: number;         // of those, ticked off
}

/** The default Compra selection: from today to Sunday (PLAN.md section 1). */
export function defaultCartDays(today: IsoDate): IsoDate[] {
  const left = 6 - dayIndex(today);
  return Array.from({ length: left + 1 }, (_, i) => addDays(today, i));
}

export function cartKey(ingredientId: string, unit: Unit): string {
  return `${ingredientId}:${unit}`;
}

/** The dish on a given date: this week's assignment, or the plan's printed day. */
function dishAt(plan: Plan, week: WeekDoc, key: WeekKey, date: IsoDate, slot: Slot): Dish | null {
  const day = dayIndex(date);
  if (isInWeek(date, key)) {
    const id = week.days[day]?.[slot] ?? null;
    return id ? plan.dishes.find((d) => d.id === id) ?? null : null;
  }
  return plan.dishes.find((d) => d.slot === slot && d.defaultDay === day) ?? null;
}

interface Bucket {
  ingredient: string;
  unit: Unit;
  qty: number | null;
  forWhat: Set<string>;
}

/**
 * Everything to buy for the chosen days, totalled per ingredient and unit, split
 * into "to buy" and "ya en casa" and grouped by supermarket section.
 */
export function shoppingList(
  plan: Plan,
  week: WeekDoc,
  days: IsoDate[],
  pantry: PantryDoc,
  today: IsoDate,
  key: WeekKey = weekKey(today),
): ShoppingList {
  const selected = [...new Set(days)].filter((date) => date >= today).sort();
  const buckets = new Map<string, Bucket>();
  const optionCounts = { breakfast: new Map<string, number>(), snack: new Map<string, number>() };
  let skippedToday = false;

  const add = (lines: Line[], label: string, swaps: Record<string, string>) => {
    for (const line of lines) {
      let id = line.ingredient;
      let qty = line.qty;
      const to = swaps[id];
      if (to) {
        const converted = line.unit === 'free' ? null : convert(line.qty, id, to, plan);
        if (line.unit === 'free' || converted !== null) {
          id = to;
          qty = converted;
        }
      }
      const ing = plan.ingredients[id];
      if (!ing || isStaple(ing)) continue;
      const bucketKey = cartKey(id, line.unit);
      const bucket = buckets.get(bucketKey);
      if (!bucket) {
        buckets.set(bucketKey, { ingredient: id, unit: line.unit, qty, forWhat: new Set([label]) });
      } else {
        bucket.qty = bucket.qty === null || qty === null ? null : bucket.qty + qty;
        bucket.forWhat.add(label);
      }
    }
  };

  for (const date of selected) {
    const eatenHere = (meal: Meal) => {
      if (!isEaten(week, date, meal)) return false;
      if (date === today) skippedToday = true;
      return true;
    };

    if (!eatenHere('desayuno')) {
      const id = optionFor(week, date, 'breakfast');
      const option = plan.breakfast.find((o) => o.id === id);
      if (option) {
        add(option.lines, 'Desayunos', swapsFor(week, date, 'desayuno'));
        optionCounts.breakfast.set(option.short, (optionCounts.breakfast.get(option.short) ?? 0) + 1);
      }
    }
    if (!eatenHere('almuerzo')) {
      const id = optionFor(week, date, 'snack');
      const option = plan.snack.find((o) => o.id === id);
      if (option) {
        add(option.lines, 'Almuerzos', swapsFor(week, date, 'almuerzo'));
        optionCounts.snack.set(option.short, (optionCounts.snack.get(option.short) ?? 0) + 1);
      }
    }
    if (!eatenHere('merienda')) add(plan.merienda, 'Meriendas', {});

    for (const slot of ['comida', 'cena'] as const) {
      if (eatenHere(slot)) continue;
      const dish = dishAt(plan, week, key, date, slot);
      if (!dish) continue;
      const swaps = swapsFor(week, date, slot);
      if (dish.id !== LIBRE) {
        add(dish.lines, dishWhen(dish, date), swaps);
        // Saturday's free dinner carries no extras either.
        add(plan.extras[slot], slot === 'comida' ? 'Comidas' : 'Cenas', {});
      }
    }
  }

  const checkedKeys = new Set(week.cart.checked);
  const toList = (bucket: Bucket): ListLine => {
    const ing = ingredient(plan, bucket.ingredient);
    const itemKey = cartKey(bucket.ingredient, bucket.unit);
    return {
      ingredient: bucket.ingredient,
      name: ing.name,
      group: ing.group,
      aisle: ing.aisle,
      qty: bucket.qty,
      unit: bucket.unit,
      ...(ing.buyUnit !== undefined ? { buyUnit: ing.buyUnit } : {}),
      forWhat: [...bucket.forWhat].sort((a, b) => a.localeCompare(b, 'es')),
      key: itemKey,
      checked: checkedKeys.has(itemKey),
    };
  };

  const all = [...buckets.values()].map(toList);
  const atHome = all
    .filter((line) => hasAtHome(pantry, line.ingredient))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const buying = all.filter((line) => !hasAtHome(pantry, line.ingredient));

  const toBuy: ShoppingSection[] = [];
  for (const aisle of AISLES) {
    const lines = buying
      .filter((line) => line.aisle === aisle)
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
    if (lines.length > 0) toBuy.push({ aisle, name: AISLE_NAMES[aisle], lines });
  }

  const title = selected.length === 0
    ? 'Elige los días'
    : `Para ${joinSpanish(selected.map((date) => relativeDayName(date, today)))}`;

  return {
    days: selected,
    title,
    note: buildNote(optionCounts, skippedToday),
    toBuy,
    atHome,
    total: buying.length,
    checked: buying.filter((line) => line.checked).length,
  };
}

function describeCounts(counts: Map<string, number>, singular: string, plural: string): string[] {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))
    .map(([short, n]) => `${n} ${n === 1 ? singular : plural} de ${short.toLowerCase()}`);
}

function buildNote(
  counts: { breakfast: Map<string, number>; snack: Map<string, number> },
  skippedToday: boolean,
): string {
  const parts = [
    ...describeCounts(counts.breakfast, 'desayuno', 'desayunos'),
    ...describeCounts(counts.snack, 'almuerzo', 'almuerzos'),
  ];
  if (parts.length === 0) return '';
  const note = `Incluye ${joinSpanish(parts)}.`;
  return skippedToday ? `${note} Los de hoy ya están hechos.` : note;
}

/** '15 cosas ya en casa — Ternera, pollo, huevos y 12 más.' */
export function atHomeSummary(lines: ListLine[], shown = 3): string {
  if (lines.length === 0) return '';
  const names = lines.slice(0, shown).map((line) => line.name.toLowerCase());
  const rest = lines.length - names.length;
  const head = `${lines.length} ${lines.length === 1 ? 'cosa' : 'cosas'} ya en casa`;
  // With a tail the names are a plain comma list, so the only 'y' is before 'N más'.
  const list = rest > 0 ? `${names.join(', ')} y ${rest} más` : joinSpanish(names);
  return `${head} — ${capitaliseFirst(list)}.`;
}

function capitaliseFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** 'Boniato 220 g' / 'Verduras 1 bandeja' — how an amount reads on the list. */
export function formatAmount(line: ListLine): string {
  if (line.qty === null) return line.buyUnit ? `1 ${line.buyUnit}` : 'al gusto';
  if (line.unit === 'ud') {
    const n = Number.isInteger(line.qty) ? line.qty : Math.ceil(line.qty);
    return `${n} ${n === 1 ? 'ud' : 'ud'}`;
  }
  return `${line.qty} ${line.unit}`;
}
