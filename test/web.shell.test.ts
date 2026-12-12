// The service worker has to be registered whether or not the page has already
// finished loading, or the app never caches the shell and never opens offline.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cacheShell, type ShellHost } from '../web/shell.ts';
import { authMessage, authScreen } from '../web/views/setup.ts';

function host(readyState: string): ShellHost & { registered: number; pending: (() => void)[] } {
  const pending: (() => void)[] = [];
  const self = {
    readyState,
    registered: 0,
    pending,
    onLoad: (run: () => void) => void pending.push(run),
    register: () => void (self.registered += 1),
  };
  return self;
}

test('a page still loading registers when the load event arrives', () => {
  const page = host('loading');
  cacheShell(page);
  assert.equal(page.registered, 0, 'nothing competes with the first paint');
  for (const run of page.pending) run();
  assert.equal(page.registered, 1);
});

test('a page that has already loaded registers straight away', () => {
  // boot() awaits the plan, IndexedDB and the session; load is long gone by then.
  const page = host('complete');
  cacheShell(page);
  assert.equal(page.registered, 1);
  assert.equal(page.pending.length, 0, 'a load listener added now would never run');
});

// A failed passkey must not leave the browser's English spec text on screen
// (PLAN.md section 0: everything Pedro reads is in Spanish).

test('a passkey error is explained in Spanish', () => {
  const wrapped = (name: string): Error => {
    const inner = new Error('spec text in English');
    inner.name = name;
    return new Error('wrapper', { cause: inner });
  };
  assert.match(authMessage(wrapped('NotAllowedError')), /no tiene la de este plan/);
  assert.match(authMessage(wrapped('InvalidStateError')), /ya tiene una llave/);
  assert.match(authMessage(wrapped('SecurityError')), /La dirección/);
  assert.match(authMessage(wrapped('TypeError')), /servidor/);
  assert.match(authMessage(new Error('something else')), /Inténtalo otra vez/);
  assert.match(authMessage('not an error at all'), /Inténtalo otra vez/);
  for (const name of ['NotAllowedError', 'InvalidStateError', 'SecurityError', 'TypeError']) {
    assert.doesNotMatch(authMessage(wrapped(name)), /[Ee]rror|operation|allowed/);
  }
});

// Which screen a launch opens on (PLAN.md section 7).

test('a setup link always opens the screen that makes a passkey', () => {
  const server = { registered: true, signedIn: false };
  assert.equal(authScreen(server, true), 'setup', 'the new phone after a rotation');
  assert.equal(authScreen(server, false), 'login', 'the usual return visit');
  assert.equal(authScreen({ registered: false, signedIn: false }, false), 'setup');
  assert.equal(authScreen({ registered: true, signedIn: true }, false), 'in');
  assert.equal(authScreen({ registered: true, signedIn: true }, true), 'in', 'already in, link or not');
  assert.equal(authScreen(null, true), 'local', 'no server, no signal: the phone works alone');
});
