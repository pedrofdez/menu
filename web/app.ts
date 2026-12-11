// The app: loads the plan, keeps one store, renders a screen per route.

import { render, html, type TemplateResult } from 'lit-html';
import { loadPlan } from '../core/plan.ts';
import { today, weekKey } from '../core/dates.ts';
import { assignWeek } from '../core/week.ts';
import { emptyPantry } from '../core/pantry.ts';
import { getState, init, parseRoute, set, subscribe, type State } from './store.ts';
import { tabbar } from './ui/controls.ts';
import { hoy } from './views/hoy.ts';
import { semana } from './views/semana.ts';
import { plato } from './views/plato.ts';

function placeholder(title: string, text: string): TemplateResult {
  return html`
    <section class="screen">
      <h1 class="screen__title">${title}</h1>
      <div class="panel panel--plain"><p class="row__sub" style="margin:0">${text}</p></div>
    </section>
  `;
}

/** The whole screen for the current route, plus the tab bar. */
export function view(state: State): TemplateResult {
  const route = state.route;
  let screen: TemplateResult;
  switch (route.name) {
    case 'semana':
      screen = semana(state);
      break;
    case 'plato': {
      const dish = state.plan.dishes.find((d) => d.id === route.dish);
      screen = dish ? plato(state, dish) : placeholder('Plato', 'Ese plato no está en el plan.');
      break;
    }
    case 'despensa':
      screen = placeholder('¿Qué hay en casa?', 'La despensa llega en la siguiente versión.');
      break;
    case 'compra':
      screen = placeholder('La compra', 'La lista de la compra llega en la siguiente versión.');
      break;
    default:
      screen = hoy(state);
  }
  // Plato is pushed over the others and carries its own bottom bar, so the tab
  // bar would sit on top of it.
  return route.name === 'plato' ? screen : html`${screen}${tabbar(route.name)}`;
}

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
  init({
    plan,
    week: assignWeek(plan),
    weekKey: weekKey(date),
    pantry: emptyPantry(),
    today: date,
    route: parseRoute(location.hash),
    meal: 'comida',
    filter: 'todos',
    sheet: null,
  });
  mount(root);
  addEventListener('hashchange', () => {
    set({ route: parseRoute(location.hash) });
    scrollTo({ top: 0 });
  });
  if ('serviceWorker' in navigator) {
    addEventListener('load', () => void navigator.serviceWorker.register('/sw.js'));
  }
}

void boot();
