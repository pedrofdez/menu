// The dish photos. Only Hoy shows one, as the header of the meal you are on
// (redesign-handover.md §1 and §5). A browser cannot list a directory, so the
// names live here, and test/photos.test.ts keeps this list and web/photos/ in
// step.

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

export function photoSrc(id: string): string {
  return `/photos/${id}.jpg`;
}
