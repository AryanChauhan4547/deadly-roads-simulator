/**
 * Service-worker registration with immediate update takeover.
 *
 * Round-1 mobile fix shipped but the phone kept running the old cached
 * build: the generated registerSW.js only registered the worker, so even
 * though the new worker skipWaiting()+clientsClaim()s, the already-loaded
 * page kept executing the old JS until a manual close/reopen. Here we
 * reload exactly once when a *new* worker takes control of a page that
 * was already controlled (first install never reloads), guard against
 * reload loops via sessionStorage, and poll for updates periodically so
 * a long session still picks up a new deploy.
 */
export interface ServiceWorkerUpdateDeps {
  serviceWorker: {
    controller: unknown;
    register(scriptUrl: string, options?: { scope?: string }): Promise<{
      update(): Promise<unknown>;
    }>;
    addEventListener(type: 'controllerchange', listener: () => void): void;
  };
  reload(): void;
  sessionGet(key: string): string | null;
  sessionSet(key: string, value: string): void;
  setIntervalFn(fn: () => void, ms: number): unknown;
  now(): number;
}

export const SW_RELOAD_GUARD_KEY = 'dr-sw-reloaded-at';
export const SW_UPDATE_POLL_MS = 60_000;
/** Never auto-reload more than once per this window (loop guard). */
export const SW_RELOAD_MIN_INTERVAL_MS = 30_000;

export function shouldReloadForNewWorker(args: {
  hadControllerAtLoad: boolean;
  lastReloadAtMs: number | null;
  nowMs: number;
}): boolean {
  if (!args.hadControllerAtLoad) return false; // first install: nothing stale
  if (
    args.lastReloadAtMs !== null &&
    args.nowMs - args.lastReloadAtMs < SW_RELOAD_MIN_INTERVAL_MS
  ) {
    return false;
  }
  return true;
}

export async function registerServiceWorkerWithAutoUpdate(
  scriptUrl: string,
  scope: string,
  deps: ServiceWorkerUpdateDeps,
): Promise<boolean> {
  const hadControllerAtLoad = deps.serviceWorker.controller != null;
  let reloaded = false;
  deps.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded) return;
    const raw = deps.sessionGet(SW_RELOAD_GUARD_KEY);
    const last = raw === null ? null : Number(raw);
    if (
      !shouldReloadForNewWorker({
        hadControllerAtLoad,
        lastReloadAtMs: Number.isFinite(last) ? last : null,
        nowMs: deps.now(),
      })
    ) {
      return;
    }
    reloaded = true;
    deps.sessionSet(SW_RELOAD_GUARD_KEY, String(deps.now()));
    deps.reload();
  });
  try {
    const registration = await deps.serviceWorker.register(scriptUrl, { scope });
    deps.setIntervalFn(() => {
      void registration.update().catch(() => undefined);
    }, SW_UPDATE_POLL_MS);
    return true;
  } catch {
    return false; // offline/dev: game must still run without a worker
  }
}

/** Browser entry point; no-op outside production / without SW support. */
export function initServiceWorkerAutoUpdate(): void {
  if (!import.meta.env.PROD) return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const base = import.meta.env.BASE_URL || '/';
  void registerServiceWorkerWithAutoUpdate(`${base}sw.js`, base, {
    serviceWorker: navigator.serviceWorker,
    reload: () => window.location.reload(),
    sessionGet: (key) => {
      try {
        return window.sessionStorage.getItem(key);
      } catch {
        return null;
      }
    },
    sessionSet: (key, value) => {
      try {
        window.sessionStorage.setItem(key, value);
      } catch {
        /* private mode: in-memory `reloaded` flag still guards this page */
      }
    },
    setIntervalFn: (fn, ms) => window.setInterval(fn, ms),
    now: () => Date.now(),
  });
}
