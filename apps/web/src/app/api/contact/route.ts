import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";
import { contactSchema } from "@/lib/validation";

const RATE_LIMIT = { limit: 5, windowMs: 10 * 60 * 1000 };

export interface ContactRouteResult {
  status: number;
  body: { ok: true } | { ok: false; error: string };
}

export async function handleContactMessage(rawBody: unknown, ip: string): Promise<ContactRouteResult> {
  const parsed = contactSchema.safeParse(rawBody);
  if (!parsed.success) {
    return { status: 400, body: { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request" } };
  }
  const input = parsed.data;

  const { ok: withinLimit } = rateLimit(`contact:${ip}`, RATE_LIMIT.limit, RATE_LIMIT.windowMs);
  if (!withinLimit) {
    return { status: 429, body: { ok: false, error: "Too many requests. Please try again later." } };
  }

  const verified = await verifyTurnstile(input.turnstileToken, ip);
  if (!verified) {
    return { status: 400, body: { ok: false, error: "Captcha verification failed" } };
  }

  const admin = createAdminClient();
  const { error } = await admin.from("contact_messages").insert({
    name: input.name,
    email: input.email,
    message: input.message,
  });

  if (error) {
    return { status: 500, body: { ok: false, error: "Could not send your message. Please try again." } };
  }

  return { status: 201, body: { ok: true } };
}

export async function POST(request: Request) {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const result = await handleContactMessage(json, clientIp(request));
  return NextResponse.json(result.body, { status: result.status });
}
