// The app: loads the plan and the saved week, keeps one store, renders a screen
// per route, and writes every change to IndexedDB.

import { render } from 'lit-html';
import { loadPlan } from '../core/plan.ts';
import { today, weekKey } from '../core/dates.ts';
import { assignWeek } from '../core/week.ts';
import { emptyPantry } from '../core/pantry.ts';
import { createSaver, indexedDb, loadSaved } from './persist.ts';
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
  });
  mount(root);

  const saver = createSaver(indexedDb);
  subscribe((state) => saver.save(state.weekKey, state.week, state.pantry));

  addEventListener('hashchange', () => {
    set({ route: parseRoute(location.hash), sheet: null, choice: null });
    scrollTo({ top: 0 });
  });
  addEventListener('pagehide', () => void saver.flush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      void saver.flush();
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
    })();
  });

  if ('serviceWorker' in navigator) {
    addEventListener('load', () => void navigator.serviceWorker.register('/sw.js'));
  }
}

void boot();
