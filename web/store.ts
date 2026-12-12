// One store: the plan, the week, the pantry and what the screens are showing.
// No DOM here, so the views and the store can be tested without a browser;
// app.ts owns the render loop.

import type { Plan } from '../core/plan.ts';
import type { IsoDate, WeekKey } from '../core/dates.ts';
import type { PantryDoc } from '../core/pantry.ts';
import type { Meal, WeekDoc } from '../core/week.ts';

export type Route =
  | { name: 'hoy' }
  | { name: 'semana' }
  | { name: 'plato'; dish: string; date: IsoDate | null }
  | { name: 'despensa' }
  | { name: 'compra' };

export type DishFilter = 'todos' | 'puedo' | 'rapidos';

/** The Cambio sheet: swapping one ingredient of one meal of one day. */
export interface CambioSheet {
  kind: 'cambio';
  date: IsoDate;
  meal: Meal;
  dish: string;
  ingredient: string;
}

/** Moving a dish to another day. */
export interface MoverSheet {
  kind: 'mover';
  slot: 'comida' | 'cena';
  day: number;
}

/** The meals of the day, opened from the pill on Hoy. */
export interface ComidasSheet {
  kind: 'comidas';
}

export type Sheet = CambioSheet | MoverSheet | ComidasSheet;

export interface State {
  plan: Plan;
  week: WeekDoc;
  weekKey: WeekKey;
  pantry: PantryDoc;
  today: IsoDate;
  route: Route;
  /** Which of the five plates is open on Hoy. */
  meal: Meal;
  filter: DishFilter;
  sheet: Sheet | null;
  /** The option highlighted in the Cambio sheet, before it is applied. */
  choice: string | null;
  /**
   * Where the server stands: 'local' when it cannot be reached, which is not an
   * error — the app runs on the phone's own copy.
   */
  auth: 'local' | 'setup' | 'login' | 'in';
  authBusy: boolean;
  authError: string | null;
}

type Listener = (state: State) => void;

let state: State | null = null;
const listeners = new Set<Listener>();

export function init(initial: State): State {
  state = initial;
  return state;
}

export function getState(): State {
  if (!state) throw new Error('store used before init()');
  return state;
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Merge a patch into the state and tell the renderer. */
export function set(patch: Partial<State>): State {
  const next = { ...getState(), ...patch };
  state = next;
  for (const listener of listeners) listener(next);
  return next;
}

/** Change the week document with one of the pure helpers from core/week.ts. */
export function updateWeek(fn: (week: WeekDoc) => WeekDoc): State {
  return set({ week: fn(getState().week) });
}

export function updatePantry(fn: (pantry: PantryDoc) => PantryDoc): State {
  return set({ pantry: fn(getState().pantry) });
}

export function openSheet(sheet: Sheet): State {
  return set({ sheet, choice: null });
}

export function closeSheet(): State {
  return set({ sheet: null, choice: null });
}

// --- routing ----------------------------------------------------------------

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [name, a, b] = path;
  switch (name) {
    case 'semana': return { name: 'semana' };
    case 'despensa': return { name: 'despensa' };
    case 'compra': return { name: 'compra' };
    case 'plato': return a ? { name: 'plato', dish: a, date: b ?? null } : { name: 'hoy' };
    default: return { name: 'hoy' };
  }
}

export function routeHref(route: Route): string {
  switch (route.name) {
    case 'plato': return `#/plato/${route.dish}${route.date ? `/${route.date}` : ''}`;
    default: return `#/${route.name}`;
  }
}
