// The nutritionist's plan: fixed data, transcribed from docs/plan-nov26.pdf into
// data/plan-nov26.json. Nothing here changes week to week — what Pedro does lives
// in WeekDoc and PantryDoc (core/week.ts, core/pantry.ts).
//
// Pure module: no DOM, no node: imports.

export type Group = 'protein' | 'carb' | 'veg' | 'fat' | 'extra';
export type Aisle = 'meat-fish' | 'produce' | 'dairy' | 'bakery' | 'pantry' | 'frozen';
export type SwapClassId = 'protein' | 'cereal' | 'tuber' | 'veg';
export type Unit = 'g' | 'ml' | 'ud' | 'free';
export type Slot = 'comida' | 'cena';
export type OptionId = 'A' | 'B' | 'C';
/** Fish only. Fish swap within their family; fish to meat is allowed. */
export type Family = 'oily' | 'white';
/** Groups that get a wedge in the plate drawing ('extra' is al gusto, never drawn). */
export type PlateGroup = 'veg' | 'protein' | 'carb' | 'fat';

export const GROUPS: readonly Group[] = ['protein', 'carb', 'veg', 'fat', 'extra'];
export const AISLES: readonly Aisle[] = ['meat-fish', 'produce', 'dairy', 'bakery', 'pantry', 'frozen'];
export const SWAP_CLASS_IDS: readonly SwapClassId[] = ['protein', 'cereal', 'tuber', 'veg'];
export const UNITS: readonly Unit[] = ['g', 'ml', 'ud', 'free'];
export const SLOTS: readonly Slot[] = ['comida', 'cena'];
export const OPTION_IDS: readonly OptionId[] = ['A', 'B', 'C'];
export const FAMILIES: readonly Family[] = ['oily', 'white'];
/** Drawing order, from 12 o'clock clockwise (PLAN.md 8.3). */
export const PLATE_GROUPS: readonly PlateGroup[] = ['veg', 'protein', 'carb', 'fat'];

/** The dish id of Saturday's free dinner: no lines, no plate, no yoghurt extra. */
export const LIBRE = 'libre';

export interface Ingredient {
  id: string;              // 'ternera', 'boniato'
  name: string;            // 'Ternera' (Spanish, shown in UI)
  group: Group;
  aisle: Aisle;
  swap?: SwapClassId;      // which swap rule it follows; absent = not swappable
  family?: Family;         // fish only
  glutenFree?: boolean;    // the '*' staples of the plan's footnote
  buyUnit?: string;        // 'bandeja', 'manojo': what to buy for an "al gusto" line
}

export interface Line {
  ingredient: string;      // id in Plan.ingredients
  qty: number | null;      // grams, ml or units; null = al gusto
  unit: Unit;              // 'free' iff qty is null
  note?: string;           // 'en airfryer', 'picada', '1 vasito'
}

/** Shares of the plate drawing, in percent; they add up to 100. */
export type PlateShares = Partial<Record<PlateGroup, number>>;

export interface Dish {
  id: string;              // 'pasta-caprese'
  name: string;            // 'Pasta caprese'
  slot: Slot;
  defaultDay: number;      // 0 = Monday, as printed in the plan
  minutes: number;         // recipe time; the "Rápidos" filter is <= 20
  lines: Line[];
  plate: PlateShares;
  recipe: string[];        // suggested steps, Spanish
}

/** A breakfast or almuerzo choice. */
export interface Option {
  id: OptionId;
  name: string;            // 'Pan con huevos y aguacate'
  short: string;           // 'Huevos' (segmented control label)
  lines: Line[];
  plate: PlateShares;
}

export interface SwapMember {
  /**
   * Grams of this ingredient per gram of the class reference (patata for tubers,
   * 1 for cereals and proteins). Convert with
   *   qty_to = qty_from / factor_from * factor_to
   * so 120 g boniato (0.75) -> 160 g patata (1) -> 80 g ñoquis (0.5).
   */
  factor?: number;
  /** Extra grams this member needs on top of the conversion: white fish, +50 g. */
  addG?: number;
}

export interface SwapClass {
  id: SwapClassId;
  members: Record<string, SwapMember>; // keys are ingredient ids
}

export interface Supplement {
  id: string;
  name: string;            // 'Creatina'
  dose: string;            // '5 g (Creapure)'
}

export interface Plan {
  id: string;              // 'nov26'
  ingredients: Record<string, Ingredient>;
  swapClasses: SwapClass[];
  breakfast: Option[];     // A, B, C (+ café o infusión, not tracked)
  snack: Option[];         // almuerzo A, B, C
  merienda: Line[];
  dishes: Dish[];          // 13 dishes + LIBRE
  extras: { comida: Line[]; cena: Line[] }; // comida + fruta; cena + yogur griego y fruta
  supplements: Supplement[];
}

// --- parsing -----------------------------------------------------------------
// loadPlan checks shapes and enums only. Cross-references between dishes,
// ingredients and swap classes are checked by test/data.test.ts.

function fail(path: string, msg: string): never {
  throw new Error(`plan${path}: ${msg}`);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function obj(v: unknown, path: string): Record<string, unknown> {
  if (!isRecord(v)) fail(path, 'expected an object');
  return v;
}

function arr(v: unknown, path: string): unknown[] {
  if (!Array.isArray(v)) fail(path, 'expected an array');
  return v;
}

function str(v: unknown, path: string): string {
  if (typeof v !== 'string' || v.trim() === '') fail(path, 'expected a non-empty string');
  return v;
}

function optStr(v: unknown, path: string): string | undefined {
  return v === undefined ? undefined : str(v, path);
}

function num(v: unknown, path: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(path, 'expected a number');
  return v;
}

function optBool(v: unknown, path: string): boolean | undefined {
  if (v === undefined) return undefined;
  if (typeof v !== 'boolean') fail(path, 'expected a boolean');
  return v;
}

function oneOf<T extends string>(v: unknown, allowed: readonly T[], path: string): T {
  const s = str(v, path);
  if (!(allowed as readonly string[]).includes(s)) {
    fail(path, `expected one of ${allowed.join(', ')}, got ${JSON.stringify(s)}`);
  }
  return s as T;
}

function optOneOf<T extends string>(v: unknown, allowed: readonly T[], path: string): T | undefined {
  return v === undefined ? undefined : oneOf(v, allowed, path);
}

function parseIngredient(v: unknown, id: string, path: string): Ingredient {
  const o = obj(v, path);
  if (str(o['id'], `${path}.id`) !== id) {
    fail(`${path}.id`, `does not match its key ${JSON.stringify(id)}`);
  }
  const swap = optOneOf(o['swap'], SWAP_CLASS_IDS, `${path}.swap`);
  const family = optOneOf(o['family'], FAMILIES, `${path}.family`);
  const glutenFree = optBool(o['glutenFree'], `${path}.glutenFree`);
  const buyUnit = optStr(o['buyUnit'], `${path}.buyUnit`);
  return {
    id,
    name: str(o['name'], `${path}.name`),
    group: oneOf(o['group'], GROUPS, `${path}.group`),
    aisle: oneOf(o['aisle'], AISLES, `${path}.aisle`),
    ...(swap !== undefined ? { swap } : {}),
    ...(family !== undefined ? { family } : {}),
    ...(glutenFree !== undefined ? { glutenFree } : {}),
    ...(buyUnit !== undefined ? { buyUnit } : {}),
  };
}

function parseLine(v: unknown, path: string): Line {
  const o = obj(v, path);
  const unit = oneOf(o['unit'], UNITS, `${path}.unit`);
  const rawQty = o['qty'];
  if (unit === 'free') {
    if (rawQty !== null) fail(`${path}.qty`, 'must be null when unit is free');
  } else if (rawQty === null) {
    fail(`${path}.qty`, `must be a number when unit is ${unit}`);
  }
  const qty = rawQty === null ? null : num(rawQty, `${path}.qty`);
  if (qty !== null && qty <= 0) fail(`${path}.qty`, 'must be greater than 0');
  const note = optStr(o['note'], `${path}.note`);
  return {
    ingredient: str(o['ingredient'], `${path}.ingredient`),
    qty,
    unit,
    ...(note !== undefined ? { note } : {}),
  };
}

function parseLines(v: unknown, path: string): Line[] {
  return arr(v, path).map((line, i) => parseLine(line, `${path}[${i}]`));
}

function parsePlate(v: unknown, path: string): PlateShares {
  const o = obj(v, path);
  const plate: PlateShares = {};
  for (const key of Object.keys(o)) {
    if (!(PLATE_GROUPS as readonly string[]).includes(key)) {
      fail(`${path}.${key}`, `not a plate group (${PLATE_GROUPS.join(', ')})`);
    }
    const share = num(o[key], `${path}.${key}`);
    if (share <= 0) fail(`${path}.${key}`, 'must be greater than 0; leave the group out instead');
    plate[key as PlateGroup] = share;
  }
  return plate;
}

function parseDish(v: unknown, path: string): Dish {
  const o = obj(v, path);
  const day = num(o['defaultDay'], `${path}.defaultDay`);
  if (!Number.isInteger(day) || day < 0 || day > 6) {
    fail(`${path}.defaultDay`, 'expected an integer 0-6 (0 = Monday)');
  }
  const minutes = num(o['minutes'], `${path}.minutes`);
  if (!Number.isInteger(minutes) || minutes < 0) fail(`${path}.minutes`, 'expected a whole number of minutes');
  return {
    id: str(o['id'], `${path}.id`),
    name: str(o['name'], `${path}.name`),
    slot: oneOf(o['slot'], SLOTS, `${path}.slot`),
    defaultDay: day,
    minutes,
    lines: parseLines(o['lines'], `${path}.lines`),
    plate: parsePlate(o['plate'], `${path}.plate`),
    recipe: arr(o['recipe'], `${path}.recipe`).map((step, i) => str(step, `${path}.recipe[${i}]`)),
  };
}

function parseOption(v: unknown, path: string): Option {
  const o = obj(v, path);
  return {
    id: oneOf(o['id'], OPTION_IDS, `${path}.id`),
    name: str(o['name'], `${path}.name`),
    short: str(o['short'], `${path}.short`),
    lines: parseLines(o['lines'], `${path}.lines`),
    plate: parsePlate(o['plate'], `${path}.plate`),
  };
}

function parseSwapClass(v: unknown, path: string): SwapClass {
  const o = obj(v, path);
  const rawMembers = obj(o['members'], `${path}.members`);
  const members: Record<string, SwapMember> = {};
  for (const id of Object.keys(rawMembers)) {
    const m = obj(rawMembers[id], `${path}.members.${id}`);
    const member: SwapMember = {};
    if (m['factor'] !== undefined) {
      const factor = num(m['factor'], `${path}.members.${id}.factor`);
      if (factor <= 0) fail(`${path}.members.${id}.factor`, 'must be greater than 0');
      member.factor = factor;
    }
    if (m['addG'] !== undefined) {
      member.addG = num(m['addG'], `${path}.members.${id}.addG`);
    }
    members[id] = member;
  }
  return { id: oneOf(o['id'], SWAP_CLASS_IDS, `${path}.id`), members };
}

function parseSupplement(v: unknown, path: string): Supplement {
  const o = obj(v, path);
  return {
    id: str(o['id'], `${path}.id`),
    name: str(o['name'], `${path}.name`),
    dose: str(o['dose'], `${path}.dose`),
  };
}

/** Parse data/plan-nov26.json. Throws on the first structural problem. */
export function loadPlan(json: unknown): Plan {
  const o = obj(json, '');
  const rawIngredients = obj(o['ingredients'], '.ingredients');
  const ingredients: Record<string, Ingredient> = {};
  for (const id of Object.keys(rawIngredients)) {
    ingredients[id] = parseIngredient(rawIngredients[id], id, `.ingredients.${id}`);
  }
  const extras = obj(o['extras'], '.extras');
  return {
    id: str(o['id'], '.id'),
    ingredients,
    swapClasses: arr(o['swapClasses'], '.swapClasses').map((c, i) => parseSwapClass(c, `.swapClasses[${i}]`)),
    breakfast: arr(o['breakfast'], '.breakfast').map((x, i) => parseOption(x, `.breakfast[${i}]`)),
    snack: arr(o['snack'], '.snack').map((x, i) => parseOption(x, `.snack[${i}]`)),
    merienda: parseLines(o['merienda'], '.merienda'),
    dishes: arr(o['dishes'], '.dishes').map((d, i) => parseDish(d, `.dishes[${i}]`)),
    extras: {
      comida: parseLines(extras['comida'], '.extras.comida'),
      cena: parseLines(extras['cena'], '.extras.cena'),
    },
    supplements: arr(o['supplements'], '.supplements').map((s, i) => parseSupplement(s, `.supplements[${i}]`)),
  };
}

// --- lookups used by the screens and the rules -------------------------------

export function ingredient(plan: Plan, id: string): Ingredient {
  const found = plan.ingredients[id];
  if (!found) throw new Error(`unknown ingredient ${JSON.stringify(id)}`);
  return found;
}

export function dish(plan: Plan, id: string): Dish {
  const found = plan.dishes.find((d) => d.id === id);
  if (!found) throw new Error(`unknown dish ${JSON.stringify(id)}`);
  return found;
}

export function swapClass(plan: Plan, id: SwapClassId): SwapClass {
  const found = plan.swapClasses.find((c) => c.id === id);
  if (!found) throw new Error(`unknown swap class ${JSON.stringify(id)}`);
  return found;
}

/** Lines grouped for the plate legend, in drawing order; 'extra' is left out. */
export function linesByGroup(plan: Plan, lines: Line[]): { group: PlateGroup; lines: Line[] }[] {
  return PLATE_GROUPS.map((group) => ({
    group,
    lines: lines.filter((line) => ingredient(plan, line.ingredient).group === group),
  })).filter((entry) => entry.lines.length > 0);
}

export function isLibre(id: string | null): boolean {
  return id === LIBRE;
}
