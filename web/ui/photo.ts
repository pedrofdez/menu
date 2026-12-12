// The dish photos: a picture of the food where the plate circle used to be.
// A browser cannot list a directory, so the names live here, and
// test/photos.test.ts keeps this list and web/photos/ in step.
//
// Two sizes: /photos/<id>.jpg at 1000 px for a header, and
// /photos/thumbs/<id>.jpg at 320 px for anything small.

import { html, nothing, type TemplateResult } from 'lit-html';
import { iconCheck } from './icons.ts';

const PHOTOS = new Set([
  'almuerzo',
  'arroz-cubana',
  'bolonesa',
  'burger-cabra',
  'contramuslo-boniato',
  'desayuno',
  'dorada-tzatziki',
  'garbanzos-curry',
  'lomo-patata-judia',
  'merienda',
  'noquis-pavo',
  'noquis-pisto',
  'pasta-caprese',
  'poke-bowl',
  'pollo-mostaza',
  'salmon-caprese',
]);

/** A slot photo shows every option, so it is not described as the chosen one. */
const MEAL_ALT: Record<string, string> = {
  desayuno: 'Los tres desayunos del plan',
  almuerzo: 'Los tres almuerzos del plan',
  merienda: 'La merienda: yogur de proteína y fruta',
};

export function photoAlt(id: string, name: string): string {
  return MEAL_ALT[id] ?? name;
}

/** Dishes keep their id; desayuno, almuerzo and merienda use the meal's name. */
export function hasPhoto(id: string | null | undefined): id is string {
  return typeof id === 'string' && PHOTOS.has(id);
}

export function photoSrc(id: string, size: 'full' | 'thumb'): string {
  return size === 'full' ? `/photos/${id}.jpg` : `/photos/thumbs/${id}.jpg`;
}

export interface ThumbOptions {
  id: string;
  /** The dish or meal name, for people who cannot see the picture. */
  name: string;
  size: number;
  /** Round for the meals of the day, square for lists and the week. */
  round?: boolean;
  /** Ring around it: the meal being shown on Hoy. */
  selected?: boolean;
  /** Green check: already eaten. */
  eaten?: boolean;
  /** Greyed out: days already gone, in the Semana grid. */
  dimmed?: boolean;
}

/** A small picture, the size the plate circle used to be. */
export function thumb(options: ThumbOptions): TemplateResult {
  const classes = [
    'photo',
    options.round ? 'photo--round' : '',
    options.selected ? 'photo--selected' : '',
    options.dimmed ? 'photo--dim' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return html`
    <span class="${classes}" style="--s:${options.size}px">
      <img src="${photoSrc(options.id, 'thumb')}" alt="${photoAlt(options.id, options.name)}"
           loading="lazy" decoding="async" />
      ${options.eaten
        ? html`<span class="photo__badge" style="color:#fff">${iconCheck()}</span>`
        : nothing}
    </span>
  `;
}

/** The big picture at the top of Hoy and Plato. */
export function header(id: string, name: string, eaten = false): TemplateResult {
  return html`
    <div class="photo-hero">
      <img src="${photoSrc(id, 'full')}" alt="${photoAlt(id, name)}" decoding="async" />
      ${eaten
        ? html`<span class="photo__badge photo__badge--hero" style="color:#fff">${iconCheck()}</span>`
        : nothing}
    </div>
  `;
}
