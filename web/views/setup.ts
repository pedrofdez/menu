// The first launch from the Home Screen: create the passkey, or use it.
// A Home Screen web app has its own storage, so this has to happen inside it
// (PLAN.md section 7).

import { html, nothing, type TemplateResult } from 'lit-html';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { api } from '../api.ts';
import { set, type State } from '../store.ts';

/** The one-time link is ?setup=<SETUP_TOKEN>. */
export function setupToken(search: string): string | null {
  return new URLSearchParams(search).get('setup');
}

async function withBusy(run: () => Promise<void>): Promise<void> {
  set({ authBusy: true, authError: null });
  try {
    await run();
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : 'No se ha podido completar';
    set({ authError: message });
  } finally {
    set({ authBusy: false });
  }
}

export async function createPasskey(token: string): Promise<void> {
  await withBusy(async () => {
    const options = await api('POST', '/api/auth/register/options', { token });
    if (options.status !== 200) {
      set({ authError: 'El enlace de configuración ya no vale.' });
      return;
    }
    const attestation = await startRegistration({ optionsJSON: options.body as never });
    const verified = await api('POST', '/api/auth/register/verify', { token, response: attestation });
    if (verified.status !== 200) {
      set({ authError: 'No se ha podido crear la llave.' });
      return;
    }
    set({ auth: 'in' });
  });
}

export async function signIn(): Promise<void> {
  await withBusy(async () => {
    const options = await api('POST', '/api/auth/login/options');
    if (options.status !== 200) {
      set({ authError: 'Todavía no hay ninguna llave en este servidor.' });
      return;
    }
    const assertion = await startAuthentication({ optionsJSON: options.body as never });
    const verified = await api('POST', '/api/auth/login/verify', { response: assertion });
    if (verified.status !== 200) {
      set({ authError: 'No ha funcionado. Inténtalo otra vez.' });
      return;
    }
    set({ auth: 'in' });
  });
}

function shell(title: string, body: TemplateResult, state: State): TemplateResult {
  return html`
    <section class="screen" style="display:flex;flex-direction:column;justify-content:center;min-height:100dvh">
      <h1 class="screen__title">${title}</h1>
      ${body}
      ${state.authError
        ? html`<p class="caption" style="color:var(--protein)">${state.authError}</p>`
        : nothing}
    </section>
  `;
}

export function setup(state: State): TemplateResult {
  const token = setupToken(location.search);

  if (state.auth === 'login') {
    return shell(
      'Entra con Face ID',
      html`
        <p class="screen__sub">Tu plan está guardado en tu servidor. Entra para sincronizarlo.</p>
        <div class="actions">
          <button class="btn--primary" type="button" ?disabled=${state.authBusy} @click=${() => void signIn()}>
            ${state.authBusy ? 'Un momento…' : 'Entrar con Face ID'}
          </button>
        </div>
      `,
      state,
    );
  }

  if (!token) {
    return shell(
      'Falta configurar el acceso',
      html`
        <p class="screen__sub">
          Abre el enlace de configuración desde este iPhone, con la app ya añadida a la pantalla de inicio.
          Una app de la pantalla de inicio guarda sus propias llaves, aparte de Safari.
        </p>
      `,
      state,
    );
  }

  return shell(
    'Crea tu llave',
    html`
      <p class="screen__sub">Una llave con Face ID para este iPhone. No hay nada que recordar.</p>
      <div class="actions">
        <button class="btn--primary" type="button" ?disabled=${state.authBusy}
                @click=${() => void createPasskey(token)}>
          ${state.authBusy ? 'Un momento…' : 'Crear la llave'}
        </button>
      </div>
    `,
    state,
  );
}
