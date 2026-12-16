import { createBrowserClient } from "@supabase/ssr";

import { publicEnv } from "@/lib/env";
import { fetchWithTimeout } from "@/lib/supabase/fetch-with-timeout";

/** Anon-key client for Client Components. Read-only by RLS; never put secrets near this. */
export function createClient() {
  return createBrowserClient(publicEnv.NEXT_PUBLIC_SUPABASE_URL, publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    global: { fetch: fetchWithTimeout() },
  });
}
