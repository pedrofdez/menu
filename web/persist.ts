// The phone is the working copy: every change goes to IndexedDB at once, and
// (from phase 4) to the server a second later. The backend is injectable so the
// debounce and the merge can be tested without a browser.

import { get as idbGet, set as idbSet } from 'idb-keyval';
import type { WeekKey } from '../core/dates.ts';
import type { PantryDoc } from '../core/pantry.ts';
import type { WeekDoc } from '../core/week.ts';

export interface Backend {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
}

export const indexedDb: Backend = {
  get: <T,>(key: string) => idbGet(key) as Promise<T | undefined>,
  set: (key: string, value: unknown) => idbSet(key, value),
};

export const weekSlot = (week: WeekKey): string => `week:${week}`;
export const PANTRY_SLOT = 'pantry';

export interface Saved {
  week: WeekDoc | undefined;
  pantry: PantryDoc | undefined;
}

export async function loadSaved(backend: Backend, week: WeekKey): Promise<Saved> {
  const [saved, pantry] = await Promise.all([
    backend.get<WeekDoc>(weekSlot(week)),
    backend.get<PantryDoc>(PANTRY_SLOT),
  ]);
  return { week: saved, pantry };
}

export interface Saver {
  /** Remember a change; it is written once the pause is over. */
  save(week: WeekKey, doc: WeekDoc | null, pantry: PantryDoc | null): void;
  /** Write whatever is pending right now. */
  flush(): Promise<void>;
  pending(): boolean;
}

/**
 * Collects changes and writes them after a pause, so a run of taps (ticking
 * five things off the shopping list) is one write, not five.
 */
export function createSaver(backend: Backend, delay = 400): Saver {
  const queue = new Map<string, unknown>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let writing: Promise<void> = Promise.resolve();

  const write = async (): Promise<void> => {
    timer = null;
    const batch = [...queue.entries()];
    queue.clear();
    for (const [key, value] of batch) await backend.set(key, value);
  };

  return {
    save(week, doc, pantry) {
      if (doc) queue.set(weekSlot(week), doc);
      if (pantry) queue.set(PANTRY_SLOT, pantry);
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        writing = write();
      }, delay);
    },
    async flush() {
      if (timer !== null) {
        clearTimeout(timer);
        writing = write();
      }
      await writing;
    },
    pending() {
      return timer !== null || queue.size > 0;
    },
  };
}
