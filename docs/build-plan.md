# Build plan — Phases 3–6

Vertical slices, built in parallel where independent. Each slice runs end to end
(DB → API/service → UI or CLI) and ships with its own tests. Local Supabase stack could not
be started in this sandbox (Docker Hub / ECR pull rate-limited), so the web app is tested with
mocked Supabase responses (MSW) for unit/component/Playwright tests; real-backend verification
happens against the live Supabase project before Phase 7.

## 0. Shared foundation (built first, blocks B/C/D)

- `apps/web` scaffold: Next.js App Router + TS strict + Tailwind, ESLint, Vitest + Testing
  Library, Playwright.
- `src/lib/supabase/{server,browser,admin}.ts` — `@supabase/ssr` clients.
- `src/lib/types.ts` — hand-written types for `course_cards` and the tables the web app reads.
- `src/lib/validation.ts` — shared zod schemas (request form, contact form).
- Design tokens in `tailwind.config.ts` (brand colors, spacing, type scale) + `globals.css`.
- Root layout, nav, footer, empty-state components.
- `npm run check` = lint + typecheck + build + unit tests. Must be green before any slice merges.

## A. Price tracking (Phase 3) — independent, Python + SQL only

- Migration: `expire_coupons()` function (sets a `details` marker / calls into sync log) — the
  `course_cards` view already hides expired coupons by filtering `coupon_expires_at > now()`, so
  no schema change is required for correctness. Add a lightweight `coupon_sweep_logs` entry via
  existing `synchronization_logs` (trigger='schedule', source=pseudo) OR a dedicated small table
  if a log is wanted — decide for minimal footprint: reuse `synchronization_logs` with a
  `sources` row for the housekeeping job? Simplify: just a CLI command + GH Action step; no new
  table. Verify via schema test that an expired coupon never appears in `course_cards`.
- `coursedeal_ingest sweep-coupons` CLI command (idempotent, safe to run anytime, reports counts).
- `repository.py`: `price_history_for_course(course_id)` query (chart data: list vs advertised vs
  verified over time).
- Tests: schema test (expired coupon hidden) + pytest for the sweep + history query.

## B. Public frontend (Phase 4) — depends on 0

- Pages: home, categories, category/[...slug], courses/[slug], search, popular, recent, contact,
  privacy, terms.
- `CourseCard`, `PriceBlock` (list/advertised/verified labelling), `PriceHistoryChart`.
- Reads only through `course_cards` (anon key, read-only).
- Full-text search (`websearch_to_tsquery` on `search_vector`) with trigram fallback.
- Sitemap + metadata.

## C. Requests + admin (Phase 5) — depends on 0

- `app/api/requests/route.ts`: zod + Turnstile + rate limit + service-role insert.
- `app/request`, `app/contact` pages.
- Admin: magic-link auth, `app/admin/(protected)` layout gated on `admin_users`, requests
  dashboard (filter/status/notes/counts), sources + sync-log pages.
- Instructor submission form + `instructor_submissions` table (new migration) + adapter + admin
  review queue.

## D. Scheduling (Phase 6) — depends on A (sweep command) and C (admin shell for the button)

- `.github/workflows/sync.yml`: daily cron (odd off-peak minute) + `workflow_dispatch`,
  concurrency group per source, timeouts, weekly `pg_dump` backup artifact, runs the Phase 3
  sweep too.
- `app/api/admin/sync/route.ts` (fine-grained token, triggers `workflow_dispatch`) +
  `RefreshButton` component dropped into C's dashboard.

## Merge order

0 → (A ∥ B ∥ C in parallel, each its own worktree/branch) → D (needs A's CLI command name + C's
dashboard shell) → full check suite on merged result → Playwright smoke tests → self-review →
screenshots → report.

## Deferred to `docs/ideas.md`

Anything that isn't required for the above gets a one-line entry there instead of being built now.
