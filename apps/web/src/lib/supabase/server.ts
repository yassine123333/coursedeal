import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { publicEnv } from "@/lib/env";
import { fetchWithTimeout } from "@/lib/supabase/fetch-with-timeout";

/**
 * Anon-key client for Server Components / Route Handlers / Server Actions, bound to the
 * request's cookies so Supabase Auth sessions (admin magic link) work. Still subject to RLS.
 */
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(publicEnv.NEXT_PUBLIC_SUPABASE_URL, publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    global: { fetch: fetchWithTimeout() },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component with no response to attach cookies to; middleware
          // refreshes the session instead. Safe to ignore here.
        }
      },
    },
  });
}
