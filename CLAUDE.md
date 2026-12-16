# CourseDeal — rules for working in this repo

A course discovery marketplace. It lists courses **only from sources that authorize it**, tracks
prices honestly, and takes customer course requests. Full detail lives in `docs/`; this file is
the condensed, durable rule set — read it first in every session.

## Stack (fixed)

Next.js (App Router) + TypeScript + Tailwind · Python 3.11+ ingestion service · Supabase Postgres
(JSONB, RLS) · GitHub Actions (cron + CI) · Cloudflare Workers via OpenNext (Vercel Hobby is
non-commercial only). Keep infrastructure cost near zero.

## State

- Phases 0–2 done and pushed: design docs, schema (2 migrations) + seed applied to Supabase
  project `dbdwphgptjfuaibwvfxx` (eu-west-3), CI, and the tested Python ingestion service
  (`services/ingestion`, 43 tests: `manual_import` adapter, locked `coursefolder` skeleton, polite
  HTTP client, dedup, append-only price history, staleness handling, CLI).
- Roadmap: `docs/05-roadmap.md`. Work one phase at a time, in order: 3 (price tracking) → 4
  (public frontend) → 5 (requests + admin) → 6 (scheduling) → 7 (launch).
- Database changes **only** through new files in `supabase/migrations/`. Never edit an applied
  migration — add a new one.

## Hard rules (never break these)

1. Never collect from a source whose `sources.access_status` is not `authorized`. Always check the
   live `sources` row, not memory — status changes. **Update 2026-12-16:** CourseFolder's
   `access_status` is now `authorized` (basis: an email reportedly from CourseFolder Support,
   received by the operator, not independently verified; scope: facts/links only — title,
   canonical URL, category, listed price, coupon code/expiry; no descriptions; 5s/300-req limits;
   stop on 403/429/CAPTCHA). `authorization_evidence` is still `null` (the email itself isn't
   stored) and the basis doesn't address commercial republication — both should be closed before
   relying on this commercially. `sync_enabled` stays `false` until a supervised test run (local
   fixtures + a small capped live run against a local DB, never live Supabase) is reviewed. See
   `docs/04-source-permission-assessment.md` §4.2.1. No bypassing authentication, CAPTCHA,
   robots.txt, rate limits or anti-bot measures — ever, regardless of authorization status.
2. Never invent a price or discount. Keep `list`, `advertised` and `verified` prices (`price_kind`)
   separate. `verified` requires `verified_at` + `verification_method` and may only come from a
   future authorized feed. Never show an expired coupon as active. Label advertised prices as
   "advertised by the instructor, not verified".
3. Never auto-purchase or redistribute course licenses or logins. Requests end in an official
   enrolment link or an officially authorized channel.
4. Don't copy descriptions or images from other sites unless the source's permission allows it.
5. Secrets (`DATABASE_URL`, service-role key, tokens) only in env vars, gitignored `.env` files,
   and GitHub Actions secrets. Never print, log, or commit them. Ask the user if a value is needed.
6. Public forms write only through server routes: zod validation, Cloudflare Turnstile, rate
   limiting, then service role. Anonymous users never get direct insert access (enforced by RLS).
7. Every change keeps existing tests green. Add tests for new behaviour. Run lint, types, and
   tests before each commit.

## Architecture (5 conceptual layers, see `docs/01-architecture.md`)

Sources (authorized only) → Python ingestion (adapter registry → gate on `authorized` +
`sync_enabled` → polite fetch → normalize → dedup → upsert + append price history → mark stale) →
Supabase Postgres (RLS) → Next.js on Cloudflare (public read via `course_cards` view with anon
key; server routes write with service role; admin dashboard via Supabase Auth + `admin_users`).

Key invariants enforced **in the database**, not just in code:
- A source can't be `sync_enabled` unless `access_status = 'authorized'`.
- `price_history` is append-only (trigger blocks update/delete for non-service roles).
- `course_cards` view hides expired coupons and non-active courses by construction.
- One open `course_requests` row per `(customer, course)`.
- One `running` `synchronization_logs` row per source at a time.

## Conventions

- TypeScript strict mode; ESLint + Prettier. Python: `ruff` + `mypy --strict` + `pytest`
  (`pytest-asyncio` where needed). Conventional Commits.
- `httpx.AsyncClient` for HTTP, never sync `requests`. Exponential backoff with jitter on 429/5xx.
- Pydantic types at every boundary, not raw `dict`.
- Structured logs (JSON), no secrets in them.
- Repo layout: `docs/02-repository-structure.md`. `apps/web` (Next.js, from Phase 4),
  `services/ingestion` (Python), `supabase/migrations` + `supabase/seed.sql` + `supabase/tests`.

## Workflow per phase

Build the phase → run all checks (schema tests, ingestion tests, web lint/types/tests once they
exist) → update `docs/05-roadmap.md` and `README.md` → commit → push → short summary to the user.
Stop and ask when a decision in the roadmap's "open decisions" is unclear, or when a needed secret
(Supabase keys, `DATABASE_URL`, Turnstile keys, GitHub token, domain, email service) hasn't been
provided — never guess these.
