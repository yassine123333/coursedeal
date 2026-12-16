# CourseDeal

A course discovery marketplace that aggregates course listings **only from sources that authorize it**, tracks prices honestly, and handles customer course requests.

**Status: Phases 0–6 complete, Phase 7 (launch) next.** Design documents, a tested database
schema, seed data, CI, the Python ingestion service ([`services/ingestion`](services/ingestion/README.md),
47 tests), and the full web app ([`apps/web`](apps/web)): public catalog (home, categories, search,
course detail with a price-history chart), the request/contact/instructor-submission forms and
their server routes, the admin dashboard (magic-link login, requests queue, instructor-submissions
review queue, sources, sync logs, a "Refresh now" button), and `sync.yml` (daily sync + weekly
backup via GitHub Actions). The schema is live on Supabase project `dbdwphgptjfuaibwvfxx`
(region eu-west-3, Paris); the web app has not yet been deployed or connected to it (Phase 7).
See [`docs/build-plan.md`](docs/build-plan.md) for how Phases 3–6 were built and
[`docs/05-roadmap.md`](docs/05-roadmap.md) for full status.

## Documents

1. [System architecture](docs/01-architecture.md)
2. [Repository structure](docs/02-repository-structure.md)
3. [Database schema](docs/03-database-schema.md) — SQL in [`supabase/migrations/`](supabase/migrations/)
4. [Data-source permission & feasibility assessment](docs/04-source-permission-assessment.md) — **read this first**
5. [Development roadmap](docs/05-roadmap.md)

## Key finding

CourseFolder (coursefolder.net) was authorized 2026-12-16 on a scoped basis (facts/links only, conservative rate limits — see `docs/04-source-permission-assessment.md` §4.2.1); its adapter is implemented and passed a supervised 20-request live test against a local database, but `sync_enabled` stays **false** in the live project pending review (two gaps remain: the authorization evidence isn't archived, and commercial republication isn't addressed). Udemy's Affiliate API has been closed to access since January 2025. The MVP's active sources are **instructor submissions** and **manual admin import**.

## Stack

Next.js · TypeScript · Tailwind CSS · Python 3.12 · Supabase (Postgres + Auth) · GitHub Actions · Cloudflare Workers (or Vercel Hobby while non-commercial)

## Run the schema tests locally

Requires `psql` and a Postgres 15+ server where you can create databases:

```bash
DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres bash supabase/tests/run.sh
```

Or with Docker:

```bash
docker run -d --name cd-pg -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:16
DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres bash supabase/tests/run.sh
```

Expected last line: `ALL SCHEMA TESTS PASSED`.

## Apply the schema to Supabase

```bash
npm i -g supabase            # or: brew install supabase/tap/supabase
supabase login
supabase init                # creates supabase/config.toml (keeps existing migrations)
supabase link --project-ref dbdwphgptjfuaibwvfxx
supabase migration list      # both migrations should show as applied on the remote
```

Then make yourself an admin (SQL editor, after signing in once through the app or the Auth dashboard):

```sql
insert into public.admin_users (user_id)
select id from auth.users where email = 'you@example.com';
```

## Configuration

Copy `.env.example` to `.env.local` (web) or `.env` (ingestion) and fill in values. Never commit real keys. The service-role key bypasses all row-level security.
