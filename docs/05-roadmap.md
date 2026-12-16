# 5. Development roadmap

Each phase ends with something deployable and tested. Phases are sized for one developer working part-time.

| Phase | Scope | Done when |
|---|---|---|
| **0. Design** ✅ | Architecture, repo layout, schema + tests, source assessment, roadmap | This package |
| **1. Foundation** ✅ (repo push pending) | Supabase project + `supabase link`; apply migration; `seed.sql` (13 canonical categories, the sources rows with correct statuses); `ci.yml` running schema tests against a Postgres service container; repo conventions | `supabase db push` succeeds; CI green |
| **2. Ingestion framework** ✅ | Python package: config, structured logging, polite HTTP client, adapter protocol and registry, normalization, dedup, repository, pipeline, CLI. Adapters: `manual_import` (authorized), `coursefolder` (locked skeleton: parsing deliberately not written until permission exists). `instructor_submissions` moves to Phase 5 because it reads the submission form's table. Unit tests with recorded fixtures | `sync --source manual-import --file sample.csv` fills the catalog; re-run is idempotent; gated adapter refuses to run. **Delivered:** 43 tests (unit + real-Postgres integration) |
| **3. Price tracking** 🔶 | Price observations on change; coupon expiry handling; nightly expiry sweep; history API for course page chart | Expired coupons vanish from cards with no manual action; history visible per course. **Delivered:** `sweep-coupons` CLI (read-only monitoring; `course_cards` already hides expired coupons by construction) + `price_history_for_course` query, 47 ingestion tests. **Remaining:** course-page chart UI (ships with Phase 4's course detail page). |
| **4. Public frontend** | Next.js + Tailwind: home, categories, category, course detail, search (full-text + trigram fallback), popular, recent, contact, privacy, terms; `CourseCard` with clear price labels; ISR caching; SEO metadata, sitemap | Lighthouse ≥ 90 on mobile; all card fields from spec present |
| **5. Requests + admin** ✅ | Request form (zod + Turnstile + rate limit + consent); admin auth (magic link + `admin_users`); dashboard: request list/filter, status updates, notes, pending vs completed counts; instructor submission review queue | End-to-end: submit → admin sees → status → completed, with history. **Delivered:** migration adding `instructor_submissions` + `contact_messages` (all 32 existing schema checks still pass against it); `request`/`contact`/`submit-course`/`privacy`/`terms` pages; `/api/requests`, `/api/contact`, `/api/instructor-submissions` (zod + Turnstile + in-memory rate limit + service-role writes); admin magic-link login + protected dashboard (requests list/detail/status/notes, sources, sync logs, instructor-submissions review queue, contact messages, a `RefreshButton` slot for Phase 6); 27 Vitest tests; 2 Playwright specs. **Remaining:** real-backend verification (no live Supabase session in this sandbox) and the Phase 6 "Refresh now" button itself. |
| **6. Scheduling** | `sync.yml`: daily cron (off-peak minute), `workflow_dispatch` with source input, concurrency group per source, timeouts; admin "Refresh now" button via GitHub API; sync log page | Scheduled and manual runs logged; overlapping runs rejected |
| **7. Launch hardening** | Deploy web to Cloudflare; error tracking (Sentry free tier); backups (`pg_dump` artifact weekly); privacy notice; personal-data declaration check; README deploy guide end-to-end | Fresh clone → deployed site by following README only |
| **Later** | CourseFolder adapter if permission is granted; affiliate feed adapter (enables *verified* prices); more providers with official APIs; alerts for price drops | — |

## Open decisions for you

1. **Primary MVP source.** Recommended: instructor submissions + manual import while the CourseFolder permission request is pending.
2. **Monetisation model.** If the site will earn money, deploy on Cloudflare (not Vercel Hobby) from the start.
3. **Fulfilment model for requests.** Recommended: the request leads to an official enrolment link or coupon sent to the customer. Any purchase made for them goes through an official gifting or business channel.
