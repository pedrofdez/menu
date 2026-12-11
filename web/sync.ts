// Keeping the phone and the server in step (PLAN.md section 7). The phone is
// the working copy: it pushes a second after a change, and on a 409 it merges
// key by key and pushes again. The transport is injectable so the whole thing
// can be tested without a network.

import type { WeekKey } from '../core/dates.ts';
import { mergePantry, type PantryDoc } from '../core/pantry.ts';
import { mergeWeek, type WeekDoc } from '../core/week.ts';

export interface Response {
  status: number;
  body: unknown;
}

export type Request = (method: 'GET' | 'PUT', path: string, body?: unknown) => Promise<Response>;

export interface SyncDeps {
  request: Request;
  /** The copy on the phone right now. */
  read(): { weekKey: WeekKey; week: WeekDoc; pantry: PantryDoc };
  /** Put a merged copy back into the store. */
  write(patch: { week?: WeekDoc; pantry?: PantryDoc }): void;
  delay?: number;
}

export type SyncState = 'idle' | 'saving' | 'offline' | 'needs-auth';

export interface Sync {
  /** Fetch the server's copies and merge them in. Safe to call offline. */
  pull(): Promise<void>;
  /** Note a change; it is pushed once the pause is over. */
  push(): void;
  /** Push whatever is pending now. */
  flush(): Promise<void>;
  state(): SyncState;
}

interface Slot {
  rev: number;
  known: boolean;
}

export function createSync(deps: SyncDeps): Sync {
  const delay = deps.delay ?? 1000;
  const slots: Record<'week' | 'pantry', Slot> = {
    week: { rev: 0, known: false },
    pantry: { rev: 0, known: false },
  };
  let state: SyncState = 'idle';
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running: Promise<void> = Promise.resolve();

  const isStored = (value: unknown): value is { doc: unknown; rev: number } =>
    typeof value === 'object' && value !== null && 'rev' in value;

  async function pullOne(kind: 'week' | 'pantry', path: string): Promise<void> {
    const response = await deps.request('GET', path);
    if (response.status === 401) {
      state = 'needs-auth';
      return;
    }
    if (response.status === 404) {
      // Nothing on the server yet: the phone's copy is the first one.
      slots[kind] = { rev: 0, known: true };
      return;
    }
    if (response.status !== 200 || !isStored(response.body)) return;
    slots[kind] = { rev: response.body.rev, known: true };
    const local = deps.read();
    if (kind === 'week') {
      deps.write({ week: mergeWeek(local.week, response.body.doc as WeekDoc) });
    } else {
      deps.write({ pantry: mergePantry(local.pantry, response.body.doc as PantryDoc) });
    }
  }

  async function pushOne(kind: 'week' | 'pantry', path: string, doc: unknown): Promise<void> {
    const slot = slots[kind];
    const response = await deps.request('PUT', path, { doc, baseRev: slot.rev });
    if (response.status === 200) {
      const rev = (response.body as { rev?: number } | null)?.rev;
      if (typeof rev === 'number') slots[kind] = { rev, known: true };
      return;
    }
    if (response.status === 401) {
      state = 'needs-auth';
      return;
    }
    if (response.status === 409 && isStored(response.body)) {
      // The server moved on: merge its copy in and send the result back.
      const local = deps.read();
      const merged =
        kind === 'week'
          ? mergeWeek(local.week, response.body.doc as WeekDoc)
          : mergePantry(local.pantry, response.body.doc as PantryDoc);
      deps.write(kind === 'week' ? { week: merged as WeekDoc } : { pantry: merged as PantryDoc });
      slots[kind] = { rev: response.body.rev, known: true };
      const retry = await deps.request('PUT', path, { doc: merged, baseRev: response.body.rev });
      const rev = (retry.body as { rev?: number } | null)?.rev;
      if (retry.status === 200 && typeof rev === 'number') slots[kind] = { rev, known: true };
      return;
    }
    throw new Error(`sync failed with ${response.status}`);
  }

  async function run(): Promise<void> {
    timer = null;
    if (state === 'needs-auth') return;
    state = 'saving';
    const local = deps.read();
    try {
      await pushOne('week', `/api/week/${local.weekKey}`, local.week);
      await pushOne('pantry', '/api/pantry', local.pantry);
      if (state === 'saving') state = 'idle';
    } catch {
      // No signal, or the server is down: keep the change and try again later.
      state = 'offline';
    }
  }

  return {
    async pull() {
      const local = deps.read();
      try {
        await pullOne('week', `/api/week/${local.weekKey}`);
        await pullOne('pantry', '/api/pantry');
        if (state === 'offline') state = 'idle';
      } catch {
        state = 'offline';
      }
    },

    push() {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        running = run();
      }, delay);
    },

    async flush() {
      if (timer !== null) {
        clearTimeout(timer);
        running = run();
      }
      await running;
    },

    state() {
      return state;
    },
  };
}
