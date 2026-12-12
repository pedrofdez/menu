// Caching the shell is what lets the app open with no signal, so it waits for
// the first paint but not for boot(): boot() awaits the plan, IndexedDB and the
// session, and by the time those come back the load event has usually gone, so
// a listener added then would never run and the app would never work offline.

export interface ShellHost {
  /** document.readyState at the moment the app starts. */
  readyState: string;
  /** Run this once the page has finished loading. */
  onLoad(run: () => void): void;
  /** Register the service worker. */
  register(): void;
}

export function cacheShell(host: ShellHost): void {
  if (host.readyState === 'complete') {
    host.register();
    return;
  }
  host.onLoad(() => host.register());
}
