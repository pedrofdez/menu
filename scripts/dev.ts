// Serves the whole app on one port, the way Caddy serves it on the VPS
// (deploy/Caddyfile.snippet): dist/ as static files, /api/* and /healthz from
// the Node process. Localhost is a secure context, so the passkey works.
//
//   node scripts/build.ts
//   node scripts/dev.ts
//   open http://localhost:8080/?setup=dev
//
// The database is ./local.db (gitignored); delete it to start over.

import { createReadStream } from 'node:fs';
import { rm, stat } from 'node:fs/promises';
import { createServer, request, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/main.ts';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const port = Number(process.env['PORT'] ?? 8080);
const setupToken = process.env['SETUP_TOKEN'] ?? 'dev';
const dbPath = process.env['DB_PATH'] ?? fileURLToPath(new URL('../local.db', import.meta.url));
// A passkey lives in the device that made it. If the database holds one this
// device does not have, the login sheet has nothing to offer and the setup link
// is refused, so --fresh throws the database away and starts over.
const fresh = process.argv.includes('--fresh');

const TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

/** The file dist/ should answer with, or null when there is none. */
async function fileFor(pathname: string): Promise<string | null> {
  const wanted = pathname === '/' ? '/index.html' : pathname;
  const file = resolve(join(dist, normalize(decodeURIComponent(wanted))));
  if (!file.startsWith(dist)) return null;
  try {
    return (await stat(file)).isFile() ? file : null;
  } catch {
    return null;
  }
}

/** Hand an /api request to the Node process, as the reverse proxy does. */
function toApi(req: IncomingMessage, res: ServerResponse, apiPort: number): void {
  const upstream = request(
    { host: '127.0.0.1', port: apiPort, method: req.method, path: req.url, headers: req.headers },
    (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    },
  );
  upstream.on('error', () => {
    res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('api is not answering');
  });
  req.pipe(upstream);
}

async function main(): Promise<void> {
  if (!(await fileFor('/index.html'))) {
    console.error('dist/ is empty: run  node scripts/build.ts  first');
    process.exit(1);
  }

  if (fresh) {
    for (const suffix of ['', '-wal', '-shm']) await rm(dbPath + suffix, { force: true });
  }

  const { server: api } = createApp({
    dbPath,
    rpId: 'localhost',
    origin: `http://localhost:${port}`,
    setupToken,
    secureCookies: false,
  });
  await new Promise<void>((done) => api.listen(0, '127.0.0.1', done));
  const address = api.address();
  const apiPort = typeof address === 'object' && address !== null ? address.port : 0;

  const web = createServer((req, res) => {
    const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (pathname === '/healthz' || pathname.startsWith('/api/')) {
      toApi(req, res, apiPort);
      return;
    }
    void fileFor(pathname).then((file) => {
      if (file === null) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('not found');
        return;
      }
      res.writeHead(200, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        // The service worker decides what is fresh, so nothing is cached here.
        'cache-control': 'no-store',
      });
      createReadStream(file).pipe(res);
    });
  });

  const registered = new DatabaseSync(dbPath, { readOnly: true })
    .prepare('SELECT COUNT(*) AS n FROM credential')
    .get() as { n: number };

  web.listen(port, () => {
    console.log(`plan on http://localhost:${port}`);
    console.log(
      registered.n > 0
        ? 'passkey:     already registered (node scripts/dev.ts --fresh starts over)'
        : `first run:   http://localhost:${port}/?setup=${setupToken}`,
    );
  });

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
      web.close();
      api.close(() => process.exit(0));
    });
  }
}

await main();
