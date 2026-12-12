// The service worker has to be registered whether or not the page has already
// finished loading, or the app never caches the shell and never opens offline.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cacheShell, type ShellHost } from '../web/shell.ts';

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
