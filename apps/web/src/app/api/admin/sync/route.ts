import { NextResponse } from "next/server";

import { serverEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

/**
 * Admin-only. Triggers the `sync.yml` GitHub Actions workflow (same job the daily cron runs),
 * optionally scoped to one source. This route never touches Supabase data itself -- it only
 * asks GitHub Actions to start the ingestion CLI, which does its own authorization checks.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const { data: admin } = await supabase
    .from("admin_users")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!admin) {
    return NextResponse.json({ error: "Not authorized." }, { status: 403 });
  }

  let source = "";
  try {
    const body = (await request.json()) as { source?: unknown };
    if (typeof body.source === "string") {
      source = body.source;
    }
  } catch {
    // No body (or not JSON) is fine; it just means "run every scheduled source".
  }

  const env = serverEnv();
  if (!env.GITHUB_DISPATCH_TOKEN || !env.GITHUB_REPOSITORY) {
    return NextResponse.json({ error: "Sync dispatch is not configured." }, { status: 500 });
  }

  const [owner, repo] = env.GITHUB_REPOSITORY.split("/");
  if (!owner || !repo) {
    return NextResponse.json({ error: "Sync dispatch is not configured." }, { status: 500 });
  }

  const dispatchUrl = `https://api.github.com/repos/${owner}/${repo}/actions/workflows/sync.yml/dispatches`;

  let response: Response;
  try {
    response = await fetch(dispatchUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.GITHUB_DISPATCH_TOKEN}`,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ref: "master", inputs: { source } }),
    });
  } catch {
    // Never include the token (or the raw fetch error, which could echo request details) in
    // the response.
    return NextResponse.json({ error: "Could not reach GitHub." }, { status: 502 });
  }

  if (response.status !== 204) {
    return NextResponse.json({ error: "GitHub rejected the dispatch request." }, { status: 502 });
  }

  return NextResponse.json({ ok: true }, { status: 202 });
}
