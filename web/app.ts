// The app: loads the plan and the saved week, keeps one store, renders a screen
// per route, and writes every change to IndexedDB.

import { render } from 'lit-html';
import { loadPlan } from '../core/plan.ts';
import { today, weekKey } from '../core/dates.ts';
import { assignWeek } from '../core/week.ts';
import { emptyPantry } from '../core/pantry.ts';
import { api, authState } from './api.ts';
import { createSaver, indexedDb, loadSaved } from './persist.ts';
import { createSync } from './sync.ts';
import { cacheShell } from './shell.ts';
import { getState, init, parseRoute, set, subscribe } from './store.ts';
import { view } from './views/root.ts';

function mount(root: HTMLElement): void {
  // lit-html renders after whatever is already in the container, so the
  // "Cargando el plan" placeholder has to go before the first paint.
  root.replaceChildren();
  let queued = false;
  const paint = (): void => {
    queued = false;
    render(view(getState()), root);
  };
  subscribe(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(paint);
  });
  paint();
}

async function boot(): Promise<void> {
  const root = document.getElementById('app');
  if (!root) return;
  const response = await fetch('/data/plan-nov26.json');
  const plan = loadPlan(await response.json());
  const date = today();
  const key = weekKey(date);
  const saved = await loadSaved(indexedDb, key);

  init({
    plan,
    week: saved.week ?? assignWeek(plan),
    weekKey: key,
    pantry: saved.pantry ?? emptyPantry(),
    today: date,
    route: parseRoute(location.hash),
    meal: 'comida',
    filter: 'todos',
    sheet: null,
    choice: null,
    auth: 'local',
    authBusy: false,
    authError: null,
  });
  mount(root);

  const saver = createSaver(indexedDb);
  const sync = createSync({
    request: (method, path, body) => api(method, path, body),
    read: () => {
      const state = getState();
      return { weekKey: state.weekKey, week: state.week, pantry: state.pantry };
    },
    write: (patch) => {
      set(patch);
    },
  });

  // Only a real change to the data is worth a write or a push; switching screens
  // is not.
  let lastWeek = getState().week;
  let lastPantry = getState().pantry;
  subscribe((state) => {
    if (state.week === lastWeek && state.pantry === lastPantry) return;
    lastWeek = state.week;
    lastPantry = state.pantry;
    saver.save(state.weekKey, state.week, state.pantry);
    if (state.auth === 'in') sync.push();
  });

  const settle = async (): Promise<void> => {
    await saver.flush();
    await sync.flush();
    if (sync.state() === 'needs-auth') set({ auth: 'login' });
  };

  // The first pull happens as soon as there is a session, whether that is at
  // boot or after he signs in on a freshly installed app.
  let pulled = false;
  const pullOnce = async (): Promise<void> => {
    if (pulled || getState().auth !== 'in') return;
    pulled = true;
    await sync.pull();
  };
  subscribe(() => {
    void pullOnce();
  });

  // Where does the server stand? Not reachable is not an error: the phone has
  // its own copy and the app works without signal.
  const state = await authState();
  if (!state) {
    set({ auth: 'local' });
  } else if (!state.registered) {
    set({ auth: 'setup' });
  } else if (!state.signedIn) {
    set({ auth: 'login' });
  } else {
    set({ auth: 'in' });
    await pullOnce();
  }

  addEventListener('hashchange', () => {
    set({ route: parseRoute(location.hash), sheet: null, choice: null });
    scrollTo({ top: 0 });
  });
  addEventListener('online', () => {
    if (getState().auth === 'in') sync.push();
  });
  addEventListener('pagehide', () => void settle());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      void settle();
      return;
    }
    // Back after midnight, or after a week: pick up the right day and document.
    const now = today();
    if (now === getState().today) return;
    const nextKey = weekKey(now);
    void (async () => {
      const next = await loadSaved(indexedDb, nextKey);
      set({
        today: now,
        weekKey: nextKey,
        week: nextKey === getState().weekKey ? getState().week : next.week ?? assignWeek(plan),
        pantry: next.pantry ?? getState().pantry,
      });
      if (getState().auth === 'in') await sync.pull();
    })();
  });
}

if ('serviceWorker' in navigator) {
  cacheShell({
    readyState: document.readyState,
    onLoad: (run) => addEventListener('load', run, { once: true }),
    register: () => void navigator.serviceWorker.register('/sw.js'),
  });
}

void boot();
