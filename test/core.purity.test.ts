// core/ runs in the browser, in the tests and (never) on the server, so it may
// not reach for the DOM or for node: builtins. PLAN.md sections 4 and 6.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../core/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.ts'));

test('core/ is a real folder of modules', () => {
  assert.deepEqual(files.sort(), ['dates.ts', 'pantry.ts', 'plan.ts', 'shopping.ts', 'swaps.ts', 'week.ts']);
});

test('core/ imports nothing but core/', () => {
  for (const file of files) {
    const source = readFileSync(new URL(file, dir), 'utf8');
    for (const match of source.matchAll(/^\s*(?:import|export)[^'"\n]*from\s+['"]([^'"]+)['"]/gm)) {
      const specifier = match[1] as string;
      assert.ok(specifier.startsWith('./'), `${file}: imports ${specifier}`);
      assert.ok(specifier.endsWith('.ts'), `${file}: ${specifier} needs the .ts extension`);
    }
    assert.doesNotMatch(source, /\brequire\s*\(/, `${file}: require()`);
    assert.doesNotMatch(source, /\bawait import\s*\(/, `${file}: dynamic import`);
  }
});

test('core/ never touches the DOM, storage or the network', () => {
  for (const file of files) {
    const source = readFileSync(new URL(file, dir), 'utf8');
    for (const global of ['document', 'window', 'localStorage', 'indexedDB', 'fetch', 'process']) {
      assert.doesNotMatch(
        source,
        new RegExp(`(^|[^\\w.'"])${global}\\s*[.(\\[]`, 'm'),
        `${file}: uses ${global}`,
      );
    }
  }
});
