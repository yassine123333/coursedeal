import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";
import { PRIVACY_NOTICE_VERSION, courseRequestSchema } from "@/lib/validation";

const RATE_LIMIT = { limit: 5, windowMs: 10 * 60 * 1000 };

export interface RequestRouteResult {
  status: number;
  body: { ok: true } | { ok: false; error: string };
}

/**
 * Core handler, separated from the Next.js route export so it's easy to unit test without
 * constructing a real NextRequest. Validates, checks the captcha and rate limit, then
 * upserts the customer by email and inserts the course request (service role — bypasses RLS,
 * which is safe here because every write is gated on the checks above).
 */
export async function handleCourseRequest(rawBody: unknown, ip: string): Promise<RequestRouteResult> {
  const parsed = courseRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return { status: 400, body: { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request" } };
  }
  const input = parsed.data;

  const { ok: withinLimit } = rateLimit(`requests:${ip}`, RATE_LIMIT.limit, RATE_LIMIT.windowMs);
  if (!withinLimit) {
    return { status: 429, body: { ok: false, error: "Too many requests. Please try again later." } };
  }

  const verified = await verifyTurnstile(input.turnstileToken, ip);
  if (!verified) {
    return { status: 400, body: { ok: false, error: "Captcha verification failed" } };
  }

  const admin = createAdminClient();

  const { data: customer, error: customerError } = await admin
    .from("customers")
    .upsert(
      {
        email: input.email,
        facebook_profile_url: input.facebookProfileUrl || null,
        consent_at: new Date().toISOString(),
        consent_version: PRIVACY_NOTICE_VERSION,
      },
      { onConflict: "email" },
    )
    .select("id")
    .single();

  if (customerError || !customer) {
    return { status: 500, body: { ok: false, error: "Could not save your details. Please try again." } };
  }

  const { error: requestError } = await admin.from("course_requests").insert({
    customer_id: customer.id,
    course_id: input.courseId,
    message: input.message || null,
  });

  if (requestError) {
    // Unique violation = an open request for this (customer, course) already exists.
    if (requestError.code === "23505") {
      return {
        status: 409,
        body: { ok: false, error: "You already have an open request for this course." },
      };
    }
    return { status: 500, body: { ok: false, error: "Could not submit your request. Please try again." } };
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

  const result = await handleCourseRequest(json, clientIp(request));
  return NextResponse.json(result.body, { status: result.status });
}
