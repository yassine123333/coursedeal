import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";

import { publicEnv } from "@/lib/env";
import { serverEnv } from "@/lib/env";
import { fetchWithTimeout } from "@/lib/supabase/fetch-with-timeout";

/**
 * Service-role client. Bypasses RLS entirely. Only ever import this from server routes
 * (route handlers / server actions) after validation + Turnstile + rate limiting — never from a
 * Server Component that renders anonymous request data, and never from client code.
 */
export function createAdminClient() {
  return createSupabaseClient(publicEnv.NEXT_PUBLIC_SUPABASE_URL, serverEnv().SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: fetchWithTimeout() },
  });
}
