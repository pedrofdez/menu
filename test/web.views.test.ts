import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dish } from '../core/plan.ts';
import { dayOrder, markEaten, setEarlyTraining, setOption, setSwap, type Meal } from '../core/week.ts';
import { getState, init, openSheet, parseRoute, routeHref, set, type State } from '../web/store.ts';
import { hoy, mealView } from '../web/views/hoy.ts';
import { semana } from '../web/views/semana.ts';
import { plato } from '../web/views/plato.ts';
import { view } from '../web/views/root.ts';
import { plate } from '../web/ui/plate.ts';
import * as icons from '../web/ui/icons.ts';
import { AT, FRIDAY, WEEK, freshWeek, pantryWith, plan } from './helpers.ts';
import { renderToText, svgNestingProblems, visibleText } from './render.ts';
import { emptyPantry } from '../core/pantry.ts';

function state(over: Partial<State> = {}): State {
  return {
    plan,
    week: freshWeek(),
    weekKey: WEEK,
    pantry: emptyPantry(),
    today: FRIDAY,
    route: { name: 'hoy' },
    meal: 'comida',
    filter: 'todos',
    sheet: null,
    choice: null,
    auth: 'in',
    authBusy: false,
    authError: null,
    ...over,
  };
}

test('routes parse and build back', () => {
  assert.deepEqual(parseRoute(''), { name: 'hoy' });
  assert.deepEqual(parseRoute('#/semana'), { name: 'semana' });
  assert.deepEqual(parseRoute('#/compra'), { name: 'compra' });
  assert.deepEqual(parseRoute('#/plato/pasta-caprese'), { name: 'plato', dish: 'pasta-caprese', date: null });
  assert.deepEqual(parseRoute('#/plato/pasta-caprese/2026-12-11'), {
    name: 'plato', dish: 'pasta-caprese', date: '2026-12-11',
  });
  assert.deepEqual(parseRoute('#/nope'), { name: 'hoy' });
  assert.equal(routeHref({ name: 'plato', dish: 'bolonesa', date: '2026-12-07' }), '#/plato/bolonesa/2026-12-07');
});

test('Hoy heads with the meal pill, the short date and the dish of the day', () => {
  const text = visibleText(hoy(state()));
  // The pill carries the meal and the day; the date line and the <h1> are gone
  // from view (hoy-header-handover.md §1).
  assert.match(text, /Comida Hoy, viernes 11/);
  assert.doesNotMatch(text, /Viernes, 11 de diciembre/);
  assert.match(text, /Pasta caprese/, "Friday's lunch");
  assert.match(text, /20 min/, 'the kicker over the title');
  assert.match(text, /Con una pieza de fruta/);
  // Every meal of the day is a page in the track.
  for (const meal of ['Desayuno', 'Almuerzo', 'Comida', 'Merienda', 'Cena']) {
    assert.match(text, new RegExp(meal), `${meal} is missing from the track`);
  }
});

test('the legend lists the amounts by group', () => {
  const text = visibleText(hoy(state()));
  assert.match(text, /Proteína/);
  assert.match(text, /150 g ternera/);
  assert.match(text, /Hidratos/);
  assert.match(text, /80 g pasta de trigo sarraceno/);
  assert.match(text, /Grasas/);
  assert.match(text, /40 g perlitas de mozzarella/);
  assert.match(text, /Verdura y fruta/);
  assert.match(text, /1 fruta/, 'the comida always comes with a piece of fruit');
});

test('Hoy says when a meal is done, and when he trains early', () => {
  const eaten = visibleText(hoy(state({ week: markEaten(freshWeek(), FRIDAY, 'comida', AT) })));
  assert.match(eaten, /Hecho/, 'the kicker replaces the minutes');

  const early = state({ week: setEarlyTraining(freshWeek(), FRIDAY, true, AT), meal: 'almuerzo' });
  const text = visibleText(hoy(early));
  assert.match(text, /Antes de entrenar/);
  assert.match(text, /Almuerzo antes de entrenar, desayuno después/, 'the switch hint');
  // The almuerzo plate now comes first in the row.
  const order = renderToText(hoy(early));
  assert.ok(order.indexOf('Almuerzo') < order.indexOf('Desayuno'));
});

test('breakfast and almuerzo show their three options', () => {
  const text = visibleText(hoy(state({ meal: 'desayuno' })));
  assert.match(text, /Pan con pavo y havarti/, 'option A by default');
  for (const short of ['Pavo', 'Huevos', 'Porridge']) assert.match(text, new RegExp(short));
  const picked = state({ meal: 'desayuno', week: setOption(freshWeek(), FRIDAY, 'breakfast', 'C', AT) });
  assert.match(visibleText(hoy(picked)), /Porridge de plátano/);
  assert.match(visibleText(hoy(picked)), /300 ml leche desnatada/);
});

test('the merienda and the free dinner have their own plate', () => {
  const merienda = mealView(state(), 'merienda');
  assert.equal(merienda.name, 'Yogur de proteína y fruta');
  assert.deepEqual(merienda.shares, { veg: 50, protein: 50 });
  const saturday = state({ today: '2026-12-12', meal: 'cena' });
  const text = visibleText(hoy(saturday));
  assert.match(text, /Libre/);
  assert.match(text, /La cena que te apetezca/);
});

test('Semana lists the week, the grid and what is left', () => {
  const text = visibleText(semana(state()));
  assert.match(text, /Semana del 7 al 13 de diciembre/);
  assert.match(text, /Te quedan 14 platos/);
  assert.match(text, /Arriba comida, abajo cena/);
  assert.match(text, /Comidas/);
  assert.match(text, /Cenas/);
  assert.match(text, /Boloñesa/);
  assert.match(text, /7 por hacer/);
});

test('Semana counts down as meals are eaten', () => {
  let week = freshWeek();
  for (const date of ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10']) {
    week = markEaten(week, date, 'comida', AT);
    week = markEaten(week, date, 'cena', AT);
  }
  const text = visibleText(semana(state({ week })));
  assert.match(text, /Te quedan 6 platos/);
  assert.doesNotMatch(text, /Boloñesa/, "Monday's lunch is done");
  assert.match(text, /Pasta caprese/);
});

test('the pantry drives the status line of every row', () => {
  const ready = state({ pantry: pantryWith('pollo', 'boniato', 'trigueros') });
  assert.match(visibleText(semana(ready)), /Tienes todo lo que necesitas/);
  const swap = state({ pantry: pantryWith('pollo', 'trigueros', 'patata') });
  assert.match(visibleText(semana(swap)), /Cambia el boniato por 160 g de patata/);
});

test('the Rápidos filter keeps only the dishes of 20 minutes or less', () => {
  const text = visibleText(semana(state({ filter: 'rapidos' })));
  assert.match(text, /Pasta caprese/, '20 min');
  assert.match(text, /Poke bowl/, '15 min');
  assert.doesNotMatch(text, /Contramuslo/, '35 min');
  assert.doesNotMatch(text, /Garbanzos al curry/, '30 min');
});

test('the "Puedo hacer ya" filter follows the pantry', () => {
  const pantry = pantryWith('pollo', 'boniato', 'trigueros');
  const text = visibleText(semana(state({ filter: 'puedo', pantry })));
  assert.match(text, /Contramuslo de pollo y boniato/);
  assert.doesNotMatch(text, /Boloñesa/);
});

test('Plato shows ingredients, weights and the recipe', () => {
  const text = visibleText(plato(state({ route: { name: 'plato', dish: 'pasta-caprese', date: FRIDAY } }), dish(plan, 'pasta-caprese')));
  assert.match(text, /Pasta caprese/);
  assert.match(text, /Comida de hoy/);
  assert.match(text, /Pesos en seco y pelados/);
  assert.match(text, /Ternera/);
  assert.match(text, /150 g/);
  assert.match(text, /al gusto/, 'the cherrys');
  assert.match(text, /Receta sugerida/);
  assert.match(text, /Cuece la pasta al dente/);
  assert.match(text, /Marcar como comida/);
  assert.match(text, /Sin gluten/, 'the footnote, because the pasta is starred');
});

test('Plato applies the swap chosen for that day', () => {
  const week = setSwap(freshWeek(), '2026-12-12', 'comida', 'boniato', 'patata', AT);
  const view = plato(
    state({ week, route: { name: 'plato', dish: 'contramuslo-boniato', date: '2026-12-12' } }),
    dish(plan, 'contramuslo-boniato'),
  );
  const text = visibleText(view);
  assert.match(text, /Patata/);
  assert.match(text, /160 g/);
  assert.doesNotMatch(text, /Boniato/);
  assert.match(text, /Cena|Comida del sábado/);
});

test('the plate draws one wedge per group, and the free dinner is a dashed circle', () => {
  const four = renderToText(plate({ size: 232, shares: { veg: 28, protein: 30, carb: 30, fat: 12 } }));
  assert.equal((four.match(/<path/g) ?? []).length, 4);
  assert.match(four, /plate--lg/, 'large plates get the deeper shadow');
  assert.match(four, /#FAFAF8/, 'and the inner well');

  const small = renderToText(plate({ size: 32, shares: { veg: 50, protein: 50 } }));
  assert.equal((small.match(/<path/g) ?? []).length, 2);
  assert.doesNotMatch(small, /plate--lg/);

  const one = renderToText(plate({ size: 44, shares: { protein: 100 } }));
  assert.equal((one.match(/<circle/g) ?? []).length, 1, 'a single group is a full circle');

  const libre = renderToText(plate({ size: 32, shares: {}, libre: true }));
  assert.match(libre, /plate--libre/);
  assert.doesNotMatch(libre, /<path/);

  const highlighted = renderToText(plate({ size: 60, shares: { veg: 50, protein: 50 }, highlight: 'protein' }));
  assert.match(highlighted, /var\(--protein\)/);
  assert.match(highlighted, /var\(--border2\)/, 'the other groups go grey');

  assert.match(renderToText(plate({ size: 48, shares: {}, eaten: true })), /plate__badge/);
});

test('every template inside an <svg> is tagged svg``, or nothing would be drawn', () => {
  // lit-html creates a nested html`` template in the HTML namespace: <path> and
  // <circle> built that way exist in the DOM and paint nothing at all.
  const screens: [string, unknown][] = [
    ['hoy', hoy(state())],
    ['semana', semana(state())],
    ['plato', plato(state({ route: { name: 'plato', dish: 'bolonesa', date: FRIDAY } }), dish(plan, 'bolonesa'))],
    ['plate 232', plate({ size: 232, shares: { veg: 50, protein: 50 }, eaten: true })],
    ['plate 32', plate({ size: 32, shares: { protein: 100 } })],
  ];
  for (const [name, value] of screens) {
    assert.deepEqual(svgNestingProblems(value), [], `${name} has an unpainted SVG template`);
  }
  for (const [name, icon] of Object.entries(icons)) {
    assert.deepEqual(svgNestingProblems((icon as () => unknown)()), [], `icon ${name}`);
  }
});

test('the plate paints with real colours, not var() in a presentation attribute', () => {
  // Presentation attributes (fill="var(--veg)") are not CSS: they never resolve.
  const markup = renderToText(plate({ size: 232, shares: { veg: 50, protein: 50 } }));
  assert.doesNotMatch(markup, /fill="var\(/);
  assert.doesNotMatch(markup, /stroke="var\(/);
  assert.match(markup, /style="fill:var\(--veg\)/);
});

// The Hoy header: a glass pill and page dots over a track of meal pages
// (hoy-header-handover.md §§1–4, §6).

test('the header has one dot per meal, and exactly one is current', () => {
  const html = renderToText(hoy(state()));
  const order = dayOrder(FRIDAY, freshWeek());
  assert.equal(html.match(/class="pager__dot /g)?.length, order.length);
  assert.equal(html.match(/pager__dot--on/g)?.length, 1);
});

test('the meal tabs are gone, and the page heading is only for screen readers', () => {
  const html = renderToText(hoy(state()));
  assert.doesNotMatch(html, /tabs--dark/, 'the white tabs over the photo are gone');
  assert.match(html, /<h1 class="sr-only">Hoy<\/h1>/, 'the heading stays for screen readers');
  assert.doesNotMatch(html, /screen__title/, 'nothing draws the big "Hoy" any more');
});

test('the hints point at the meals either side, and stop at the ends', () => {
  // Every meal is a page in the track, so the hints are checked page by page.
  const pages = renderToText(hoy(state())).split('<article class="meal-page"').slice(1);
  assert.equal(pages.length, dayOrder(FRIDAY, freshWeek()).length);
  assert.doesNotMatch(pages[0] as string, /←/, 'nothing before the first meal');
  assert.match(pages[0] as string, /→/);
  assert.match(pages[pages.length - 1] as string, /←/);
  assert.doesNotMatch(pages[pages.length - 1] as string, /→/, 'nothing after the last meal');

  const middle = visibleText(hoy(state({ meal: 'comida' })));
  assert.match(middle, /← Almuerzo/);
  assert.match(middle, /Merienda →/);
});

test('every meal of the day is a page in the track, each with its own picture', () => {
  const html = renderToText(hoy(state()));
  const order = dayOrder(FRIDAY, freshWeek());
  assert.equal(html.match(/class="meal-page"/g)?.length, order.length);
  assert.match(html, /loading="eager"/, 'the meal being shown');
  assert.match(html, /loading="lazy"/, 'the ones either side');
});

test('the pill opens the meals of the day, and picking one goes there', () => {
  init(state());
  openSheet({ kind: 'comidas' });
  assert.deepEqual(getState().sheet, { kind: 'comidas' });

  const sheetText = visibleText(view(getState()));
  assert.match(sheetText, /Las comidas de hoy/);
  assert.match(sheetText, /Merienda/);
  assert.match(sheetText, /Pasta caprese/, 'each row names the meal and the dish');

  set({ meal: 'cena', sheet: null });
  assert.equal(getState().meal, 'cena');
  assert.equal(getState().sheet, null);
});
