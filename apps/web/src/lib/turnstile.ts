import { serverEnv } from "@/lib/env";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Verifies a Cloudflare Turnstile token server-side. Returns false (never throws) on any
 * network/parse failure, so a captcha outage fails closed rather than crashing the route.
 */
export async function verifyTurnstile(token: string, remoteIp?: string): Promise<boolean> {
  const { TURNSTILE_SECRET_KEY } = serverEnv();
  if (!TURNSTILE_SECRET_KEY) return false;

  try {
    const body = new URLSearchParams({ secret: TURNSTILE_SECRET_KEY, response: token });
    if (remoteIp && remoteIp !== "unknown") body.set("remoteip", remoteIp);

    const res = await fetch(VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    if (!res.ok) return false;

    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}
