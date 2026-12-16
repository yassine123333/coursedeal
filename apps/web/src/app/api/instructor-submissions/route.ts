import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";
import { instructorSubmissionSchema } from "@/lib/validation";

const RATE_LIMIT = { limit: 5, windowMs: 10 * 60 * 1000 };

export interface InstructorSubmissionRouteResult {
  status: number;
  body: { ok: true } | { ok: false; error: string };
}

export async function handleInstructorSubmission(
  rawBody: unknown,
  ip: string,
): Promise<InstructorSubmissionRouteResult> {
  const parsed = instructorSubmissionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return { status: 400, body: { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request" } };
  }
  const input = parsed.data;

  // A coupon needs an expiry (same rule as price_history / instructor_submissions constraint).
  if (input.couponCode && !input.couponExpiresAt) {
    return { status: 400, body: { ok: false, error: "A coupon code needs an expiry date" } };
  }

  const { ok: withinLimit } = rateLimit(`instructor-submissions:${ip}`, RATE_LIMIT.limit, RATE_LIMIT.windowMs);
  if (!withinLimit) {
    return { status: 429, body: { ok: false, error: "Too many requests. Please try again later." } };
  }

  const verified = await verifyTurnstile(input.turnstileToken, ip);
  if (!verified) {
    return { status: 400, body: { ok: false, error: "Captcha verification failed" } };
  }

  const admin = createAdminClient();
  const { error } = await admin.from("instructor_submissions").insert({
    instructor_email: input.instructorEmail,
    course_url: input.courseUrl,
    title: input.title,
    list_price: input.listPrice ?? null,
    currency: input.currency ?? null,
    advertised_price: input.advertisedPrice ?? null,
    coupon_code: input.couponCode || null,
    coupon_expires_at: input.couponExpiresAt || null,
  });

  if (error) {
    return { status: 500, body: { ok: false, error: "Could not submit your course. Please try again." } };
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

  const result = await handleInstructorSubmission(json, clientIp(request));
  return NextResponse.json(result.body, { status: result.status });
}
