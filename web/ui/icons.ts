// Inline SVG icons: 22 px, 1.7 stroke (PLAN.md 8.2).

import { html, svg, type TemplateResult } from 'lit-html';

// The body of each icon is made of SVG children: lit-html needs the svg tag for
// those, or it creates them in the HTML namespace and nothing is drawn.
const stroke = (body: TemplateResult): TemplateResult => html`
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
       stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>
`;

/** Hoy: two concentric circles, the plate seen from above. */
export const iconPlate = (): TemplateResult =>
  stroke(svg`<circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4.6" />`);

export const iconCalendar = (): TemplateResult =>
  stroke(svg`
    <rect x="3.2" y="5" width="17.6" height="16" rx="3.4" />
    <path d="M3.2 10h17.6M8.4 3v4M15.6 3v4" />
  `);

export const iconBag = (): TemplateResult =>
  stroke(svg`
    <path d="M5 8h14l-1.1 11.3a2 2 0 0 1-2 1.7H8.1a2 2 0 0 1-2-1.7Z" />
    <path d="M9 8V6.4a3 3 0 0 1 6 0V8" />
  `);

export const iconJar = (): TemplateResult =>
  stroke(svg`
    <path d="M7.5 9.5h9a2 2 0 0 1 2 2v7.2a2.3 2.3 0 0 1-2.3 2.3H7.8a2.3 2.3 0 0 1-2.3-2.3v-7.2a2 2 0 0 1 2-2Z" />
    <path d="M8.4 9.5V5.3a2 2 0 0 1 2-2h3.2a2 2 0 0 1 2 2v4.2M5.5 14h13" />
  `);

export const iconSwap = (): TemplateResult =>
  stroke(svg`<path d="M4 8h12.5M13.5 4.5 17 8l-3.5 3.5M20 16H7.5M10.5 12.5 7 16l3.5 3.5" />`);

export const iconBack = (): TemplateResult =>
  stroke(svg`<path d="M14.5 5.5 8 12l6.5 6.5" />`);

export const iconPlus = (): TemplateResult =>
  stroke(svg`<path d="M12 5.5v13M5.5 12h13" />`);

export const iconCheck = (): TemplateResult => html`
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"
       stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M5 12.8 10 18l9-11" />
  </svg>
`;

/** Move a dish to another day. */
export const iconMove = (): TemplateResult =>
  stroke(svg`
    <rect x="3.2" y="5" width="17.6" height="16" rx="3.4" />
    <path d="M3.2 10h17.6M8.4 3v4M15.6 3v4M9 15.5h6M13 13l2.5 2.5L13 18" />
  `);

/** The chevron that ends a link row. */
export const iconChevron = (): TemplateResult =>
  stroke(svg`<path d="M9 6l6 6-6 6" />`);

/** An open book: the recipe. */
export const iconRecipe = (): TemplateResult =>
  stroke(svg`
    <path d="M5 5.5A1.5 1.5 0 0 1 6.5 4H19v14H6.5A1.5 1.5 0 0 0 5 19.5z" />
    <path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19" />
  `);

/** The chevron of the meal pill: it opens the meals of the day. */
export const iconChevronDown = (): TemplateResult =>
  stroke(svg`<path d="M6 9.5l6 6 6-6" />`);
