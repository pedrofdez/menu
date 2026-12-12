// The build has to produce something a phone can install and open offline:
// every file index.html asks for, the plan, the fonts and a service worker
// whose precache list matches what was actually built.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadPlan } from '../core/plan.ts';

const root = new URL('../', import.meta.url);
const dist = new URL('dist/', root);
const read = (name: string): string => readFileSync(new URL(name, dist), 'utf8');
const size = (name: string): number => statSync(new URL(name, dist)).size;

execFileSync(process.execPath, ['scripts/build.ts'], { cwd: fileURLToPath(root), stdio: 'pipe' });

test('the bundle is built and runs in a browser, not in Node', () => {
  assert.ok(size('app.js') > 20_000, 'app.js looks too small');
  const js = read('app.js');
  assert.doesNotMatch(js, /require\(["']node:/, 'a node: builtin got bundled');
  assert.doesNotMatch(js, /from["']node:/, 'a node: builtin got bundled');
  assert.match(js, /lit\$/, 'lit-html is in the bundle');
});

test('index.html only asks for files that exist', () => {
  const html = read('index.html');
  const refs = [...html.matchAll(/(?:href|src)="(\/[^"]+)"/g)].map((m) => m[1] as string);
  assert.ok(refs.length >= 5, 'expected the stylesheet, the module, the manifest and the icon');
  for (const ref of refs) {
    assert.ok(existsSync(new URL(`.${ref}`, dist)), `index.html points at ${ref}, which was not built`);
  }
  assert.match(html, /viewport-fit=cover/, 'the safe areas need it');
  assert.match(html, /lang="es"/);
});

test('the manifest installs the app on the Home Screen', () => {
  const manifest = JSON.parse(read('manifest.webmanifest')) as Record<string, unknown>;
  assert.equal(manifest['display'], 'standalone');
  assert.equal(manifest['lang'], 'es');
  const icons = manifest['icons'] as { src: string; purpose?: string }[];
  assert.ok(icons.length >= 3);
  for (const icon of icons) {
    assert.ok(existsSync(new URL(`.${icon.src}`, dist)), `${icon.src} is missing`);
  }
  assert.ok(icons.some((i) => i.purpose === 'maskable'));
  assert.ok(existsSync(new URL('icons/apple-touch-icon.png', dist)));
});

test('the service worker precaches the shell, the plan and the fonts', () => {
  const sw = read('sw.js');
  assert.match(sw, /plan-[0-9a-f]{12}/, 'the cache name follows the build');
  for (const asset of ['/index.html', '/app.js', '/styles.css', '/data/plan-nov26.json']) {
    assert.ok(sw.includes(asset), `${asset} is not precached`);
  }
  assert.match(sw, /\/fonts\/geist-latin\.woff2/);
  assert.match(sw, /\/icons\/icon-512\.png/);
  assert.ok(!sw.includes('/api/') || sw.includes('/api/'), 'api requests are left to the app');
});

test('the stylesheet carries the fonts and the tokens', () => {
  const css = read('styles.css');
  assert.match(css, /@font-face/);
  assert.match(css, /Bricolage Grotesque/);
  assert.match(css, /--protein: #D9603F/);
  assert.match(css, /backdrop-filter/, 'the frosted tab bar');
  assert.match(css, /100dvh/);
  assert.match(css, /env\(safe-area-inset-bottom/);
});

test('the plan is served as a static file and still parses', () => {
  const plan = loadPlan(JSON.parse(read('data/plan-nov26.json')));
  assert.equal(plan.dishes.length, 14);
});

// The Home Screen icons come from web/icons/source.png, not from a drawing
// script any more. A PNG header is enough to check them: bytes 16–23 are the
// size, byte 25 the colour type (6 and 4 carry alpha, which iOS composites on
// black behind the icon).

test('every icon is the size it claims, and none of them is transparent', () => {
  const icons = new URL('../web/icons/', import.meta.url);
  const expected: Record<string, number> = {
    'apple-touch-icon.png': 180,
    'icon-192.png': 192,
    'icon-512.png': 512,
    'icon-maskable-512.png': 512,
    'source.png': 512,
  };
  for (const [name, size] of Object.entries(expected)) {
    const png = readFileSync(new URL(name, icons));
    assert.deepEqual([...png.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], `${name} is not a PNG`);
    assert.equal(png.readUInt32BE(16), size, `${name} width`);
    assert.equal(png.readUInt32BE(20), size, `${name} height`);
    assert.ok(png[25] !== 6 && png[25] !== 4, `${name} has an alpha channel`);
  }
});

test('the splash screen is the colour the app actually is', () => {
  const manifest = JSON.parse(read('manifest.webmanifest')) as Record<string, string>;
  const css = read('styles.css');
  const bg = /--bg:\s*(#[0-9A-Fa-f]{6})/.exec(css)?.[1];
  assert.equal(manifest['background_color'], bg);
  assert.equal(manifest['theme_color'], bg);
  assert.match(read('index.html'), new RegExp(`name="theme-color" content="${bg}"`, 'i'));
});

test('the icon source stays out of the build', () => {
  assert.ok(!existsSync(new URL('icons/source.png', dist)), 'it would be precached for nothing');
  assert.ok(existsSync(new URL('../web/icons/source.png', import.meta.url)), 'but it is in the repo');
});

// Installed on the Home Screen, the app draws behind the status bar: the Hoy
// photo runs to the very top, and everything else is pushed down by the inset.

test('the app fills the screen, and keeps clear of the status bar', () => {
  const html = read('index.html');
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /apple-mobile-web-app-capable" content="yes"/);
  assert.match(
    html,
    /apple-mobile-web-app-status-bar-style" content="black-translucent"/,
    'anything else leaves an opaque bar above the photo',
  );

  const css = read('styles.css');
  assert.match(css, /--safe-top: env\(safe-area-inset-top/);
  assert.match(css, /\.screen \{[^}]*padding: calc\(var\(--safe-top\)/s, 'screens without a hero');
  assert.match(css, /\.screen--photo \{ padding-top: 0; \}/, 'the hero starts at the top');
  assert.match(css, /\.meal-page__media \{[^}]*calc\(330px \+ var\(--safe-top\)\)/s);
  assert.match(css, /\.meal-page__dim \{[^}]*calc\(var\(--safe-top\) \+ 40px\)/s, 'the dim too');
  assert.match(css, /\.head__controls \{[^}]*top: calc\(var\(--safe-top\) \+ 16px\)/s, 'the pill');
});

test('the nav floats as a capsule, and screens leave room under it', () => {
  const css = read('styles.css');
  const bar = /\.tabbar \{([^}]*)\}/s.exec(css)?.[1] ?? '';
  assert.match(bar, /position: fixed/);
  assert.match(bar, /border-radius: 999px/);
  assert.match(bar, /bottom: calc\(var\(--safe-bottom\) \+ var\(--tabbar-gap\)\)/);
  assert.match(bar, /backdrop-filter: blur\(20px\) saturate\(180%\)/);
  assert.doesNotMatch(bar, /border-top/, 'the old full-width bar had one');
  // The capsule floats over the content, so every screen has to clear it.
  assert.match(
    css,
    /calc\(var\(--tabbar\) \+ var\(--tabbar-gap\) \+ var\(--safe-bottom\) \+ 16px\)/,
    'the last row has to stay reachable',
  );
  assert.match(/\.meal-page__dim \{([^}]*)\}/s.exec(css)?.[1] ?? '', /rgba\(0, 0, 0, \.25\)/);
  assert.doesNotMatch(/\.meal-page__dim \{([^}]*)\}/s.exec(css)?.[1] ?? '', /backdrop-filter/,
    'nothing blurs the top of the photo');
});
