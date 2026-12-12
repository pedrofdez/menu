// The plate: every meal is drawn as a circle split by food group (PLAN.md 8.3).
// One function, used at 32, 44, 48, 52, 60, 232 and 256 px.

import { html, nothing, svg, type TemplateResult } from 'lit-html';
import { PLATE_GROUPS, type PlateGroup, type PlateShares } from '../../core/plan.ts';
import { iconCheck } from './icons.ts';

const COLOUR: Record<PlateGroup, string> = {
  veg: 'var(--veg)',
  protein: 'var(--protein)',
  carb: 'var(--carb)',
  fat: 'var(--fat)',
};

export interface PlateOptions {
  size: number;
  shares: PlateShares;
  /** Green check at the bottom right. */
  eaten?: boolean;
  /** Ring around the plate: the selected meal on Hoy. */
  selected?: boolean;
  /** Greyscale at 30 %: days already gone, in the Semana grid. */
  dimmed?: boolean;
  /** Saturday's free dinner: a dashed empty circle. */
  libre?: boolean;
  /** Cambio: only this group in colour, the rest in grey. */
  highlight?: PlateGroup;
  label?: string;
}

const round = (n: number): number => Math.round(n * 100) / 100;

/** A pie sector in a 0 0 100 100 viewBox, from 12 o'clock, clockwise. */
function sector(start: number, sweep: number, r: number): string {
  const point = (angle: number): [number, number] => [
    round(50 + r * Math.sin(angle)),
    round(50 - r * Math.cos(angle)),
  ];
  const [x0, y0] = point(start);
  const [x1, y1] = point(start + sweep);
  const large = sweep > Math.PI ? 1 : 0;
  return `M 50 50 L ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1} Z`;
}

export function plate(options: PlateOptions): TemplateResult {
  const { size, shares } = options;
  const large = size >= 200;
  // Wedges reach 0.39 of the plate's width; the well sits at 0.836 of its radius.
  const r = 39;
  const well = 41.8;
  const gapPx = large ? 7.5 : size >= 100 ? 4 : 2.25;
  const gap = round((gapPx / size) * 100);
  const total = PLATE_GROUPS.reduce((sum, group) => sum + (shares[group] ?? 0), 0);

  const classes = [
    'plate',
    large ? 'plate--lg' : '',
    options.selected ? 'plate--selected' : '',
    options.dimmed ? 'plate--dim' : '',
    options.libre ? 'plate--libre' : '',
  ].filter(Boolean).join(' ');

  // Everything inside <svg> is built with the svg tag, so the elements land in
  // the SVG namespace and actually paint.
  const wedges: TemplateResult[] = [];
  if (!options.libre && total > 0) {
    const only = PLATE_GROUPS.filter((g) => (shares[g] ?? 0) > 0);
    let angle = 0;
    for (const group of only) {
      const share = shares[group] ?? 0;
      const colour = options.highlight && options.highlight !== group ? 'var(--border2)' : COLOUR[group];
      // Presentation attributes do not resolve var(), so the colours go in style.
      if (only.length === 1) {
        wedges.push(svg`<circle cx="50" cy="50" r="${r}" style="fill:${colour}" />`);
        break;
      }
      const sweep = (share / total) * Math.PI * 2;
      const well_ = large ? '#FAFAF8' : 'var(--surface)';
      wedges.push(svg`
        <path d="${sector(angle, sweep, r)}" stroke-width="${gap}" stroke-linejoin="round"
              style="fill:${colour};stroke:${well_}" />
      `);
      angle += sweep;
    }
  }

  return html`
    <div class="${classes}" style="--s:${size}px" role="img"
         aria-label="${options.label ?? 'Plato dividido por grupos de alimentos'}">
      <svg viewBox="0 0 100 100">
        ${large
          ? svg`<circle cx="50" cy="50" r="${well}" stroke-width="0.6"
                         style="fill:#FAFAF8;stroke:var(--divider)" />`
          : nothing}
        ${wedges}
      </svg>
      ${options.eaten
        ? html`<span class="plate__badge" style="color:#fff">${iconCheck()}</span>`
        : nothing}
    </div>
  `;
}

/**
 * The plate model as a line, 6 px tall: the same groups in the same colours,
 * for the screens where the picture now takes the plate's place.
 */
export function macroBar(shares: PlateShares, label?: string): TemplateResult {
  const only = PLATE_GROUPS.filter((group) => (shares[group] ?? 0) > 0);
  return html`
    <div class="macro" role="img" aria-label="${label ?? 'Reparto del plato por grupos'}">
      ${only.map(
        (group) =>
          html`<span style="flex:${shares[group] ?? 0};background:${COLOUR[group]}"></span>`,
      )}
    </div>
  `;
}

/** The accessible label of a dish plate: "Plato de pasta caprese dividido por grupos de alimentos". */
export function plateLabel(name: string): string {
  return `Plato de ${name.toLowerCase()} dividido por grupos de alimentos`;
}
