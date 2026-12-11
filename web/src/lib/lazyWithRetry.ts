import { lazy, type ComponentType, type LazyExoticComponent } from "react";

const CHUNK_RELOAD_KEY = "astrooracle_chunk_reload_v1";
const RELOAD_COOLDOWN_MS = 60_000;

const CHUNK_ERR_RE =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Expected a JavaScript-or-Wasm module script|Loading CSS chunk|ChunkLoadError/i;

export function isChunkLoadError(error: unknown): boolean {
  const msg =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === "string"
      ? error
      : "";
  return CHUNK_ERR_RE.test(msg);
}

export function triggerChunkReloadOnce(): boolean {
  if (typeof window === "undefined") return false;
  const path = window.location.pathname || "/";
  const now = Date.now();
  try {
    const raw = window.sessionStorage.getItem(CHUNK_RELOAD_KEY);
    if (raw) {
      const prev = JSON.parse(raw) as { path?: string; ts?: number };
      if (prev?.path === path && typeof prev.ts === "number" && now - prev.ts < RELOAD_COOLDOWN_MS) {
        return false;
      }
    }
    window.sessionStorage.setItem(CHUNK_RELOAD_KEY, JSON.stringify({ path, ts: now }));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

export function forceChunkReload(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(CHUNK_RELOAD_KEY);
  } catch {
    // ignore storage errors
  }
  window.location.reload();
}

export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await importer();
    } catch (err) {
      if (isChunkLoadError(err) && triggerChunkReloadOnce()) {
        // Hold Suspense while browser reloads so an error screen does not flash.
        return new Promise<never>(() => {});
      }
      throw err;
    }
  });
}
