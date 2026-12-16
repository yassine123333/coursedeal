import { createClient as createSupabaseClient } from "@supabase/supabase-js";

import { publicEnv } from "@/lib/env";
import { fetchWithTimeout } from "@/lib/supabase/fetch-with-timeout";

/**
 * Anon-key client for `sitemap.ts` / `robots.ts`. These are generated outside a normal request
 * (Next may build them statically), so `next/headers`' `cookies()` — which the cookie-bound
 * `lib/supabase/server.ts` client needs — isn't reliably available. This is the same anon key,
 * still read-only via RLS; it just doesn't carry a session.
 */
export function createSitemapClient() {
  return createSupabaseClient(publicEnv.NEXT_PUBLIC_SUPABASE_URL, publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    global: { fetch: fetchWithTimeout() },
  });
}
