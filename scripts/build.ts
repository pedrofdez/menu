// Builds web/ into dist/: one JS bundle, one stylesheet, the plan file and the
// static assets. Node runs the server's TypeScript directly, so only the
// browser code is bundled.
//
//   node scripts/build.ts

import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const dist = new URL('dist/', root);
const path = (url: URL): string => fileURLToPath(url);

async function main(): Promise<void> {
  await rm(dist, { recursive: true, force: true });
  await mkdir(new URL('data/', dist), { recursive: true });

  // Static files, copied as they are.
  await cp(new URL('web/index.html', root), new URL('index.html', dist));
  await cp(new URL('web/manifest.webmanifest', root), new URL('manifest.webmanifest', dist));
  // source.png is what scripts/icons.sh cuts the icons from; it never ships.
  await cp(new URL('web/icons/', root), new URL('icons/', dist), {
    recursive: true,
    filter: (from) => !from.endsWith('source.png'),
  });
  await cp(new URL('web/fonts/', root), new URL('fonts/', dist), {
    recursive: true,
    filter: (source) => !source.endsWith('.css') && !source.endsWith('.gitkeep'),
  });
  await cp(new URL('data/plan-nov26.json', root), new URL('data/plan-nov26.json', dist));
  // The photos ship, but stay out of the precache below: the shell has to stay
  // small, and the service worker keeps each photo once it has been opened.
  await cp(new URL('web/photos/', root), new URL('photos/', dist), { recursive: true });

  // One stylesheet: the @font-face rules first, then the design tokens.
  const styles = [
    await readFile(new URL('web/fonts/fonts.css', root), 'utf8'),
    await readFile(new URL('web/styles.css', root), 'utf8'),
  ].join('\n');
  await writeFile(new URL('styles.css', dist), styles);

  await build({
    entryPoints: [path(new URL('web/app.ts', root))],
    outfile: path(new URL('app.js', dist)),
    bundle: true,
    minify: true,
    format: 'esm',
    target: ['safari17'],
    legalComments: 'eof',
  });

  // The cache name follows the content, so a new build replaces the old cache.
  const appJs = await readFile(new URL('app.js', dist));
  const planJson = await readFile(new URL('data/plan-nov26.json', dist));
  const buildId = createHash('sha256')
    .update(appJs).update(styles).update(planJson)
    .digest('hex')
    .slice(0, 12);

  const fonts = (await readdir(new URL('fonts/', dist))).map((f) => `/fonts/${f}`);
  const icons = (await readdir(new URL('icons/', dist))).map((f) => `/icons/${f}`);
  const shell = [
    '/',
    '/index.html',
    '/app.js',
    '/styles.css',
    '/manifest.webmanifest',
    '/data/plan-nov26.json',
    ...fonts,
    ...icons,
  ];

  await build({
    entryPoints: [path(new URL('web/sw.ts', root))],
    outfile: path(new URL('sw.js', dist)),
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['safari17'],
    define: {
      __BUILD__: JSON.stringify(buildId),
      __SHELL__: JSON.stringify(shell),
    },
  });

  const sizes: [string, number][] = [];
  for (const name of ['app.js', 'styles.css', 'sw.js', 'index.html', 'data/plan-nov26.json']) {
    sizes.push([name, (await stat(new URL(name, dist))).size]);
  }
  const total = sizes.reduce((n, [, size]) => n + size, 0);
  console.log(`build ${buildId}`);
  for (const [name, size] of sizes) {
    console.log(`  ${name.padEnd(24)} ${(size / 1024).toFixed(1).padStart(7)} kB`);
  }
  console.log(`  ${'fonts + icons'.padEnd(24)} ${[...fonts, ...icons].length.toString().padStart(7)} files`);
  console.log(`  ${'shell total'.padEnd(24)} ${(total / 1024).toFixed(1).padStart(7)} kB`);
}

await main();
