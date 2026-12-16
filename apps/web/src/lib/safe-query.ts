/**
 * Supabase queries here run against whatever `NEXT_PUBLIC_SUPABASE_URL` is configured — locally
 * that's the mock value in `.env.local`, which has no real backend behind it. A failed request
 * (network error, bad host, RLS denial) should render the page's empty state, not crash it.
 * These wrappers turn any failure into "no data" rather than a thrown error.
 */

export async function safeData<T>(promise: PromiseLike<{ data: T | null; error?: unknown }>): Promise<T | null> {
  try {
    const { data, error } = await promise;
    if (error) return null;
    return data;
  } catch {
    return null;
  }
}

export async function safeCount(promise: PromiseLike<{ count: number | null; error?: unknown }>): Promise<number> {
  try {
    const { count, error } = await promise;
    if (error) return 0;
    return count ?? 0;
  } catch {
    return 0;
  }
}
