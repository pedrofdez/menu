// The small controls of the mockup: segmented control, switch, pills, tab bar.

import { html, nothing, type TemplateResult } from 'lit-html';
import { iconBag, iconCalendar, iconCheck, iconJar, iconPlate } from './icons.ts';
import type { Route } from '../store.ts';

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
}

export function segmented<T extends string>(
  options: SegmentedOption<T>[],
  selected: T,
  onPick: (id: T) => void,
  ariaLabel = '',
): TemplateResult {
  return html`
    <div class="segmented" role="group" aria-label="${ariaLabel}">
      ${options.map(
        (option) => html`
          <button class="segmented__option" type="button"
                  aria-pressed="${option.id === selected}"
                  @click=${() => onPick(option.id)}>${option.label}</button>
        `,
      )}
    </div>
  `;
}

export function toggleSwitch(on: boolean, onChange: (on: boolean) => void, label: string): TemplateResult {
  return html`
    <button class="switch" type="button" role="switch" aria-checked="${on}"
            aria-label="${label}" @click=${() => onChange(!on)}></button>
  `;
}

export function pill(label: string, on: boolean, onToggle: () => void): TemplateResult {
  return html`
    <button class="pill ${on ? 'pill--on' : ''}" type="button" aria-pressed="${on}" @click=${onToggle}>
      ${on ? iconCheck() : nothing}${label}
    </button>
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
    <nav class="bar tabbar" aria-label="Secciones">
      ${TABS.map(
        (tab) => html`
          <a class="tab ${tab.route === current ? 'tab--active' : ''}" href="#/${tab.route}"
             aria-current="${tab.route === current ? 'page' : 'false'}">
            <span class="tab__icon">${tab.icon()}</span><span>${tab.label}</span>
          </a>
        `,
      )}
    </nav>
  `;
}
