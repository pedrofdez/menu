// How amounts and group names read on screen (Spanish).

import type { Line, PlateGroup, Plan } from '../../core/plan.ts';
import { ingredient } from '../../core/plan.ts';

export const GROUP_LABEL: Record<PlateGroup, string> = {
  protein: 'Proteína',
  carb: 'Hidratos',
  veg: 'Verdura y fruta',
  fat: 'Grasas',
};

const HALVES: Record<string, string> = { '0.5': '½', '1.5': '1½', '2.5': '2½' };

function number(qty: number): string {
  return HALVES[String(qty)] ?? String(qty);
}

/** The right hand column of Plato: '150 g', '2', '½', 'al gusto'. */
export function lineAmount(line: Line): string {
  if (line.qty === null) return 'al gusto';
  if (line.unit === 'ud') return number(line.qty);
  return `${line.qty} ${line.unit}`;
}

/** The legend under the plate: '150 g ternera', '2 huevos', 'verduras al gusto'. */
export function lineText(plan: Plan, line: Line): string {
  const name = ingredient(plan, line.ingredient).name.toLowerCase();
  if (line.qty === null) return `${name} al gusto`;
  if (line.unit === 'ud') return `${number(line.qty)} ${name}`;
  return `${line.qty} ${line.unit} ${name}`;
}

export function minutesText(minutes: number): string {
  return minutes === 1 ? '1 minuto' : `${minutes} minutos`;
}
