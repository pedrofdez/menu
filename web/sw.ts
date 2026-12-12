// Service worker: the app, the plan and the fonts are cached on install, so the
// app opens with no signal. /api goes to the network (phase 4 falls back to the
// copy in IndexedDB, in the app itself).

declare const __BUILD__: string;
declare const __SHELL__: string[];

interface SwEvent {
  waitUntil(promise: Promise<unknown>): void;
}
interface SwFetchEvent extends SwEvent {
  request: Request;
  respondWith(response: Response | Promise<Response>): void;
}
interface SwGlobal {
  addEventListener(type: 'install' | 'activate', listener: (event: SwEvent) => void): void;
  addEventListener(type: 'fetch', listener: (event: SwFetchEvent) => void): void;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  caches: CacheStorage;
  location: Location;
}

const sw = globalThis as unknown as SwGlobal;
const CACHE = `plan-${__BUILD__}`;

sw.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await sw.caches.open(CACHE);
      await cache.addAll(__SHELL__);
      await sw.skipWaiting();
    })(),
  );
});

sw.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await sw.caches.keys()) {
        if (name !== CACHE) await sw.caches.delete(name);
      }
      await sw.clients.claim();
    })(),
  );
});

sw.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== sw.location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // the app handles its own fallback
  // /photos/* is not precached — the shell has to stay small — but each photo
  // is kept the first time it is opened, by the runtime cache below.

  event.respondWith(
    (async () => {
      const cache = await sw.caches.open(CACHE);
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok && response.type === 'basic') await cache.put(request, response.clone());
        return response;
      } catch (error) {
        // Offline and never seen: the shell answers for navigations.
        const shell = await cache.match('/index.html');
        if (request.mode === 'navigate' && shell) return shell;
        throw error;
      }
    })(),
  );
});
