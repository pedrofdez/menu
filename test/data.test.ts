// Phase 0 guard: data/plan-nov26.json must stay a plan the rest of the app can
// trust. loadPlan() checks shapes and enums; this file checks cross-references,
// the counts printed in the plan, and the worked examples from PLAN.md 5.2.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AISLES,
  GROUPS,
  LIBRE,
  OPTION_IDS,
  PLATE_GROUPS,
  SWAP_CLASS_IDS,
  ingredient,
  loadPlan,
  swapClass,
  type Line,
  type Option,
  type Plan,
  type PlateGroup,
} from '../core/plan.ts';

const raw = readFileSync(new URL('../data/plan-nov26.json', import.meta.url), 'utf8');
const plan: Plan = loadPlan(JSON.parse(raw));

/** Every line in the plan, with a label for assertion messages. */
function allLines(p: Plan): { where: string; line: Line }[] {
  const out: { where: string; line: Line }[] = [];
  const push = (where: string, lines: Line[]) => {
    for (const line of lines) out.push({ where, line });
  };
  for (const d of p.dishes) push(`dish ${d.id}`, d.lines);
  for (const o of p.breakfast) push(`breakfast ${o.id}`, o.lines);
  for (const o of p.snack) push(`snack ${o.id}`, o.lines);
  push('merienda', p.merienda);
  push('extras.comida', p.extras.comida);
  push('extras.cena', p.extras.cena);
  return out;
}

/** The groups the plate is drawn from: 'extra' is al gusto and never drawn. */
function drawnGroups(p: Plan, lines: Line[]): Set<PlateGroup> {
  const groups = new Set<PlateGroup>();
  for (const line of lines) {
    const group = ingredient(p, line.ingredient).group;
    if (group !== 'extra') groups.add(group);
  }
  return groups;
}

test('the plan file parses and is the November 2026 plan', () => {
  assert.equal(plan.id, 'nov26');
  assert.equal(plan.swapClasses.length, SWAP_CLASS_IDS.length);
  assert.deepEqual(
    plan.swapClasses.map((c) => c.id).sort(),
    [...SWAP_CLASS_IDS].sort(),
  );
});

test('every line references a known ingredient', () => {
  for (const { where, line } of allLines(plan)) {
    assert.ok(
      plan.ingredients[line.ingredient],
      `${where}: unknown ingredient ${JSON.stringify(line.ingredient)}`,
    );
  }
});

test('no orphan ingredients: each one is used by a line or is a swap member', () => {
  const used = new Set(allLines(plan).map(({ line }) => line.ingredient));
  for (const c of plan.swapClasses) for (const id of Object.keys(c.members)) used.add(id);
  for (const id of Object.keys(plan.ingredients)) {
    assert.ok(used.has(id), `ingredient ${id} is in no line and in no swap class`);
  }
});

test('ingredients and swap classes agree in both directions', () => {
  for (const c of plan.swapClasses) {
    for (const id of Object.keys(c.members)) {
      const ing = plan.ingredients[id];
      assert.ok(ing, `swap class ${c.id} has unknown member ${id}`);
      assert.equal(ing.swap, c.id, `${id} is in class ${c.id} but declares swap ${String(ing.swap)}`);
    }
  }
  for (const ing of Object.values(plan.ingredients)) {
    if (!ing.swap) continue;
    assert.ok(
      swapClass(plan, ing.swap).members[ing.id],
      `${ing.id} declares swap ${ing.swap} but is not a member of that class`,
    );
  }
});

test('every ingredient has a Spanish name, a group and an aisle', () => {
  for (const ing of Object.values(plan.ingredients)) {
    assert.ok(ing.name.length > 1, `${ing.id}: name too short`);
    assert.ok(GROUPS.includes(ing.group), `${ing.id}: bad group`);
    assert.ok(AISLES.includes(ing.aisle), `${ing.id}: bad aisle`);
  }
});

test('only proteins carry a fish family, and white fish is the one that adds grams', () => {
  const proteins = swapClass(plan, 'protein').members;
  for (const ing of Object.values(plan.ingredients)) {
    if (!ing.family) continue;
    assert.equal(ing.group, 'protein', `${ing.id}: family on a non-protein`);
    const member = proteins[ing.id];
    assert.ok(member, `${ing.id}: has a family but is not in the protein class`);
    if (ing.family === 'white') {
      assert.equal(member.addG, 50, `${ing.id}: white fish must add 50 g`);
    } else {
      assert.equal(member.addG, undefined, `${ing.id}: oily fish swaps 1:1`);
    }
  }
  for (const [id, member] of Object.entries(proteins)) {
    if (member.addG === undefined) continue;
    assert.equal(ingredient(plan, id).family, 'white', `${id}: adds grams but is not white fish`);
  }
});

test('"al gusto" ingredients say what to buy', () => {
  for (const { where, line } of allLines(plan)) {
    if (line.unit !== 'free') continue;
    const ing = ingredient(plan, line.ingredient);
    assert.ok(ing.buyUnit, `${where}: ${ing.id} appears al gusto but has no buyUnit`);
  }
});

test('the week is 7 comidas and 7 cenas, one dish per printed day', () => {
  assert.equal(plan.dishes.length, 14);
  const ids = plan.dishes.map((d) => d.id);
  assert.equal(new Set(ids).size, ids.length, 'duplicate dish id');
  for (const slot of ['comida', 'cena'] as const) {
    const days = plan.dishes.filter((d) => d.slot === slot).map((d) => d.defaultDay).sort();
    assert.deepEqual(days, [0, 1, 2, 3, 4, 5, 6], `${slot}: one dish per day, Monday first`);
  }
  assert.equal(plan.dishes.filter((d) => d.id === LIBRE).length, 1);
});

test("Saturday's free dinner is empty", () => {
  const libre = plan.dishes.find((d) => d.id === LIBRE);
  assert.ok(libre);
  assert.equal(libre.slot, 'cena');
  assert.equal(libre.defaultDay, 5);
  assert.deepEqual(libre.lines, []);
  assert.deepEqual(libre.plate, {});
  assert.deepEqual(libre.recipe, []);
});

test('every real dish has lines, a time and a suggested recipe', () => {
  for (const d of plan.dishes) {
    if (d.id === LIBRE) continue;
    assert.ok(d.lines.length > 0, `${d.id}: no lines`);
    assert.ok(d.minutes > 0, `${d.id}: no time`);
    assert.ok(d.recipe.length >= 3, `${d.id}: recipe has fewer than 3 steps`);
    for (const step of d.recipe) assert.ok(step.length > 10, `${d.id}: recipe step too short`);
  }
});

test('plate shares add up to 100', () => {
  const plated: { id: string; plate: Record<string, number> }[] = [
    ...plan.dishes.filter((d) => d.id !== LIBRE).map((d) => ({ id: d.id, plate: d.plate })),
    ...plan.breakfast.map((o) => ({ id: `desayuno ${o.id}`, plate: o.plate })),
    ...plan.snack.map((o) => ({ id: `almuerzo ${o.id}`, plate: o.plate })),
  ];
  assert.equal(plated.length, 19, 'expected 13 dishes + 3 desayunos + 3 almuerzos');
  for (const { id, plate } of plated) {
    const total = Object.values(plate).reduce((a, b) => a + b, 0);
    assert.equal(total, 100, `${id}: shares add up to ${total}`);
  }
});

// The legend under each plate reads the amounts off the lines, so a wedge with no
// line behind it would print an empty row. One exception is in the plan itself:
// Appendix B gives garbanzos-curry a protein share, and its only protein-ish
// ingredient (garbanzo) is grouped as a carb. See _verify in the plan file.
const WEDGES_WITHOUT_LINES: Record<string, PlateGroup[]> = { 'garbanzos-curry': ['protein'] };

test('plate wedges and line groups match', () => {
  const plated: { id: string; plate: Record<string, number>; lines: Line[] }[] = [
    ...plan.dishes.filter((d) => d.id !== LIBRE),
    ...plan.breakfast.map((o) => ({ id: `desayuno-${o.id}`, plate: o.plate, lines: o.lines })),
    ...plan.snack.map((o) => ({ id: `almuerzo-${o.id}`, plate: o.plate, lines: o.lines })),
  ];
  for (const item of plated) {
    const groups = drawnGroups(plan, item.lines);
    const wedges = Object.keys(item.plate) as PlateGroup[];
    const allowed = WEDGES_WITHOUT_LINES[item.id] ?? [];
    for (const wedge of wedges) {
      if (allowed.includes(wedge)) continue;
      assert.ok(groups.has(wedge), `${item.id}: ${wedge} wedge has no ingredient behind it`);
    }
    for (const group of groups) {
      assert.ok(wedges.includes(group), `${item.id}: ${group} ingredients are missing from the plate`);
    }
  }
  for (const [id, wedges] of Object.entries(WEDGES_WITHOUT_LINES)) {
    const item = plated.find((p) => p.id === id);
    assert.ok(item, `${id}: exception listed for a dish that is not in the plan`);
    for (const wedge of wedges) {
      assert.ok(
        item.plate[wedge] !== undefined && !drawnGroups(plan, item.lines).has(wedge),
        `${id}: ${wedge} exception is no longer needed, remove it`,
      );
    }
  }
});

test('desayuno and almuerzo are three choices each, with distinct labels', () => {
  for (const [name, options] of [['desayuno', plan.breakfast], ['almuerzo', plan.snack]] as const) {
    assert.deepEqual(options.map((o: Option) => o.id), [...OPTION_IDS], `${name}: expected A, B, C`);
    const shorts = options.map((o: Option) => o.short);
    assert.equal(new Set(shorts).size, 3, `${name}: segmented labels must differ`);
    for (const o of options) {
      assert.ok(o.lines.length > 0, `${name} ${o.id}: no lines`);
      assert.ok(o.name.length > o.short.length, `${name} ${o.id}: name should be fuller than the label`);
    }
  }
});

test('the fixed daily meals are there', () => {
  assert.ok(plan.merienda.length > 0, 'merienda');
  assert.ok(plan.extras.comida.length > 0, 'comida extra: una pieza de fruta');
  assert.ok(plan.extras.cena.length > 0, 'cena extra: yogur griego y fruta');
  const fruitPerDay = [plan.merienda, plan.extras.comida, plan.extras.cena].filter((lines) =>
    lines.some((l) => l.ingredient === 'fruta'),
  ).length;
  assert.equal(fruitPerDay, 3, 'fruit is counted in pieces at merienda, comida and cena');
  assert.equal(plan.supplements.length, 3);
  for (const s of plan.supplements) assert.ok(s.dose.length > 0, `${s.id}: no dose`);
});

// PLAN.md 5.2: qty_to = qty_from / factor_from * factor_to, then the white-fish grams.
function convertWithin(classId: 'protein' | 'cereal' | 'tuber', from: string, qty: number, to: string): number {
  const members = swapClass(plan, classId).members;
  const a = members[from];
  const b = members[to];
  assert.ok(a && b, `${from} -> ${to}: not both in ${classId}`);
  const base = (qty - (a.addG ?? 0)) / (a.factor ?? 1);
  return base * (b.factor ?? 1) + (b.addG ?? 0);
}

test('the tuber ratios are the ones printed in the plan', () => {
  assert.equal(convertWithin('tuber', 'boniato', 120, 'patata'), 160);
  assert.equal(convertWithin('tuber', 'boniato', 120, 'noquis'), 80);
  assert.equal(convertWithin('tuber', 'patata', 200, 'noquis'), 100);
  assert.equal(convertWithin('tuber', 'patata', 200, 'boniato'), 150);
  // The Semana status line in the mockup: Saturday's 120 g boniato -> 160 g patata.
  const saturday = plan.dishes.find((d) => d.id === 'contramuslo-boniato');
  assert.ok(saturday);
  const boniato = saturday.lines.find((l) => l.ingredient === 'boniato');
  assert.equal(boniato?.qty, 120);
});

test('proteins swap 1:1, white fish adds 50 g', () => {
  assert.equal(convertWithin('protein', 'ternera', 150, 'pollo'), 150);
  assert.equal(convertWithin('protein', 'ternera', 150, 'salmon'), 150);
  assert.equal(convertWithin('protein', 'ternera', 150, 'merluza'), 200);
  assert.equal(convertWithin('protein', 'dorada', 230, 'merluza'), 230);
  assert.equal(convertWithin('protein', 'dorada', 230, 'pollo'), 180);
});

test('cereals swap 1:1', () => {
  for (const to of ['pasta-trigo-sarraceno', 'arroz-integral', 'quinoa', 'cuscus']) {
    assert.equal(convertWithin('cereal', 'arroz-basmati', 80, to), 80, `arroz -> ${to}`);
  }
});

test('vegetables stay al gusto: no factors in the veg class', () => {
  for (const [id, member] of Object.entries(swapClass(plan, 'veg').members)) {
    assert.deepEqual(member, {}, `${id}: the veg class carries no quantities`);
  }
});

test("the plan's gluten-free staples are flagged", () => {
  for (const id of [
    'pan-trigo-sarraceno',
    'pasta-trigo-sarraceno',
    'arroz-basmati',
    'arroz-integral',
    'quinoa',
    'copos-avena',
    'tortitas-arroz-maiz',
  ]) {
    assert.equal(ingredient(plan, id).glutenFree, true, `${id}: should be gluten free`);
  }
  assert.equal(ingredient(plan, 'cuscus').glutenFree, undefined, 'cuscús is wheat');
});

test('plate groups are only ever the four drawn ones', () => {
  for (const d of plan.dishes) {
    for (const key of Object.keys(d.plate)) {
      assert.ok(PLATE_GROUPS.includes(key as PlateGroup), `${d.id}: ${key} is not a plate group`);
    }
  }
});
