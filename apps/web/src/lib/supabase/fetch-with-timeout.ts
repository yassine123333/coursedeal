/**
 * Supabase client factories pass this as `global.fetch` so a slow or unreachable database never
 * hangs a page render for the platform's DNS/connect timeout (which can be tens of seconds) —
 * it aborts and lets the caller's error handling (e.g. `safeData`/`safeCount`) fall back to an
 * empty state instead.
 */
export function fetchWithTimeout(timeoutMs = 8000): typeof fetch {
  return (input, init) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const signal = init?.signal
      ? AbortSignal.any([init.signal, controller.signal])
      : controller.signal;
    return fetch(input, { ...init, signal }).finally(() => clearTimeout(timer));
  };
}
