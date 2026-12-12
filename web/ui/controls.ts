// The shared controls of the v3 design (redesign-handover.md §4): text tabs
// instead of a segmented control, toggle lists instead of pills, link rows
// instead of standalone buttons, and a flush frosted tab bar.

import { html, type TemplateResult } from 'lit-html';
import {
  iconBag,
  iconCalendar,
  iconCheck,
  iconChevron,
  iconJar,
  iconPlate,
  iconPlus,
} from './icons.ts';
import type { Route } from '../store.ts';

export interface TabOption<T extends string> {
  id: T;
  label: string;
  /** Hoy strikes through the meals already eaten. */
  done?: boolean;
}

export interface TabsOptions {
  /** White text over the photo on Hoy. */
  dark?: boolean;
  /** Spread across the width, for the five meals. */
  spread?: boolean;
  ariaLabel?: string;
}

export function tabs<T extends string>(
  options: TabOption<T>[],
  selected: T,
  onPick: (id: T) => void,
  settings: TabsOptions = {},
): TemplateResult {
  const classes = ['tabs', settings.dark ? 'tabs--dark' : '', settings.spread ? 'tabs--spread' : '']
    .filter(Boolean)
    .join(' ');
  return html`
    <div class="${classes}" role="group" aria-label="${settings.ariaLabel ?? ''}">
      ${options.map(
        (option) => html`
          <button class="tabs__tab ${option.done ? 'tabs__tab--done' : ''}" type="button"
                  aria-pressed="${String(option.id === selected)}"
                  @click=${() => onPick(option.id)}>${option.label}</button>
        `,
      )}
    </div>
  `;
}

export function toggleSwitch(on: boolean, onChange: (on: boolean) => void, label: string): TemplateResult {
  return html`
    <button class="switch" type="button" role="switch" aria-checked="${String(on)}"
            aria-label="${label}" @click=${() => onChange(!on)}></button>
  `;
}

export interface ToggleItem {
  id: string;
  label: string;
  on: boolean;
  onToggle: () => void;
}

/** A grid of text toggles: ✓ when it is there, + when it is not. */
export function toggleList(items: ToggleItem[], columns: 2 | 3 = 2): TemplateResult {
  return html`
    <div class="toggles ${columns === 3 ? 'toggles--3' : ''}">
      ${items.map(
        (item) => html`
          <button class="toggle" type="button" aria-pressed="${String(item.on)}" @click=${item.onToggle}>
            <span>${item.label}</span>${item.on ? iconCheck() : iconPlus()}
          </button>
        `,
      )}
    </div>
  `;
}

/** The last row of a list: an icon, where it goes, and how much is there. */
export function linkRow(
  icon: TemplateResult,
  label: string,
  meta: string,
  href: string,
): TemplateResult {
  return html`
    <a class="link-row" href="${href}">
      ${icon}<span class="link-row__label">${label}</span>
      <span class="link-row__meta">${meta}</span>${iconChevron()}
    </a>
  `;
}

interface Tab {
  route: Route['name'];
  label: string;
  icon: () => TemplateResult;
}

const TABS: Tab[] = [
  { route: 'hoy', label: 'Hoy', icon: iconPlate },
  { route: 'semana', label: 'Semana', icon: iconCalendar },
  { route: 'compra', label: 'Compra', icon: iconBag },
  { route: 'despensa', label: 'Despensa', icon: iconJar },
];

export function tabbar(current: Route['name']): TemplateResult {
  return html`
    <nav class="tabbar" aria-label="Secciones">
      ${TABS.map(
        (tab) => html`
          <a class="tab ${tab.route === current ? 'tab--active' : ''}" href="#/${tab.route}"
             aria-current="${tab.route === current ? 'page' : 'false'}">
            ${tab.icon()}<span>${tab.label}</span>
          </a>
        `,
      )}
    </nav>
  `;
}
