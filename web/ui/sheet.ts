// The bottom sheet used by Cambio and by "Mover a…" (PLAN.md 8.4).

import { html, type TemplateResult } from 'lit-html';

export function sheet(label: string, body: TemplateResult, onClose: () => void): TemplateResult {
  return html`
    <div class="sheet-backdrop" @click=${onClose}></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${label}"
         @click=${(event: Event) => event.stopPropagation()}>
      <div class="sheet__grabber"></div>
      ${body}
    </div>
  `;
}
