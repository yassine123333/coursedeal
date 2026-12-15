# 1. System architecture

## 1.1 Overview

```mermaid
flowchart LR
  subgraph Sources["Authorized sources"]
    S1[Instructor submission form]
    S2[Admin CSV/JSON import]
    S3["CourseFolder adapter<br/>(disabled until permission)"]
    S4["Affiliate feed adapter<br/>(future)"]
  end

  subgraph GH["GitHub Actions (free)"]
    CRON["sync.yml<br/>daily cron + workflow_dispatch"]
    CI["ci.yml<br/>lint, tests, schema tests"]
  end

  subgraph ING["Python ingestion service"]
    REG[Adapter registry] --> GATE{"Source authorized<br/>and sync_enabled?"}
    GATE -- no --> SKIP[Log + skip]
    GATE -- yes --> FETCH["Polite fetcher<br/>rate limit, robots, retries"]
    FETCH --> NORM["Normalize<br/>URL canonicalisation, hashing"]
    NORM --> DEDUP["Dedup<br/>URL / platform id / fuzzy title"]
    DEDUP --> UPSERT["Upsert courses, listings<br/>append price_history"]
    UPSERT --> STALE["mark_stale_listings()"]
  end

  subgraph DB["Supabase (free)"]
    PG[(PostgreSQL + RLS)]
    AUTH[Supabase Auth<br/>admin login]
  end

  subgraph WEB["Next.js on Cloudflare Workers (free)"]
    PUB["Public pages<br/>ISR / cached"]
    API["Server routes<br/>request form, admin actions"]
    ADM[Admin dashboard]
  end

  S1 --> API
  S2 --> ING
  S3 --> ING
  S4 --> ING
  CRON --> ING
  ING -- service role --> PG
  PUB -- anon key, read-only views --> PG
  API -- "service role after captcha + rate limit" --> PG
  ADM -- user JWT, RLS is_admin() --> PG
  ADM -- "Refresh now" --> API -- "GitHub API: workflow_dispatch" --> CRON
  AUTH --- ADM
```

## 1.2 Components

| Component | Tech | Responsibility | Free-tier home |
|---|---|---|---|
| Web app | Next.js (App Router), TypeScript, Tailwind | Public catalog, search, request form, contact, admin dashboard | Cloudflare Workers via `@opennextjs/cloudflare` (Vercel Hobby only while non-commercial) |
| Database | Supabase Postgres | Catalog, prices, requests, sync logs; RLS for access control; full-text + trigram search | Supabase Free (500 MB/project) |
| Auth | Supabase Auth | Admin login (e-mail magic link); admins listed in `admin_users` | Supabase Free |
| Ingestion | Python 3.12, `httpx`, `pydantic`, `psycopg` | Source adapters, normalization, dedup, upsert, staleness | Runs inside GitHub Actions |
| Scheduler | GitHub Actions cron + `workflow_dispatch` | Daily sync; manual refresh from admin | Free (public repo) / 2,000 min/month (private) |
| Anti-spam | Cloudflare Turnstile | Captcha on request and contact forms | Free |
| E-mail | Resend or Brevo free tier (Phase 5) | Notify admin of new requests; reply to customers | Free tier |

## 1.3 Key design decisions

1. **Authorization lives in the database.** `sources.access_status` and `sync_enabled` gate every run. The ingestion service refuses to run an adapter whose source is not `authorized`, and Postgres refuses to enable such a source in the first place. Code alone can't bypass the policy.
2. **Canonical course plus per-source listing.** `courses` holds one row per real course. `course_listings` records which source lists it, with what reference, and when it was last seen. This handles duplicates across sources and keeps provenance.
3. **Prices are append-only observations.** `price_history` is never updated. List, advertised and verified prices are separate `kind`s. The public `course_cards` view chooses the latest non-expired price of each kind. "Never show an expired coupon" is enforced by the view, not by remembering to filter.
4. **Staleness is measured, not guessed.** Each successful run updates `last_seen_at`. `mark_stale_listings()` flags listings that were not seen in the run, and a course with no remaining listings becomes `unavailable`. Partial or failed runs skip this step so a network error cannot wipe the catalog.
5. **Polite fetching by default.** A per-source minimum interval (`min_request_interval_ms`, at least 1 s), a per-run request cap, robots.txt checks, a descriptive User-Agent with contact URL, conditional requests (ETag / Last-Modified), and exponential back-off on 429/5xx. No CAPTCHA solving, no login, no proxy rotation.
6. **Content minimisation.** Store facts (title, instructor names, rating, language, category, URL) and short text that is our own or licensed. Don't copy full descriptions or rehost images unless the source grants that. `courses.image_license` records why an image may be shown.
7. **Server-side writes for public forms.** Anonymous users have read-only access. The request form posts to a server route that validates (zod), checks Turnstile, rate-limits, then writes with the service role.
8. **One sync per source at a time.** A partial unique index on `synchronization_logs` prevents a manual refresh from overlapping a scheduled run.

## 1.4 Data flow of a sync run

1. The workflow starts and the CLI loads enabled, authorized sources.
2. For each source, insert a `synchronization_logs` row (`running`). This fails if one is already running.
3. The adapter yields `RawListing` items (discover categories → paginate listings → details).
4. Normalize: canonicalize the URL (lowercase host, strip query, fragment and trailing slash), map the source category to a canonical category, compute `content_hash`.
5. Dedup, in order: `(platform, platform_course_id)` → `lower(canonical_url)` → trigram title similarity ≥ 0.9 with the same instructor (flagged for review, never auto-merged).
6. Upsert the course and listing. Skip the write when `content_hash` is unchanged and only bump `last_seen_at`.
7. Append price observations when the price or coupon changed.
8. On full success, call `mark_stale_listings(source, run_started_at)`.
9. Close the log row with counts, status, errors, and the Actions run URL.

## 1.5 Environments and secrets

| Variable | Used by | Secret? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Web (browser + server) | No (public by design; RLS protects data) |
| `SUPABASE_SERVICE_ROLE_KEY` | Web server routes | **Yes** |
| `DATABASE_URL` (Supabase *session pooler* connection string) | Ingestion (direct SQL via psycopg) | **Yes** (contains the DB password) |
| `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | Web | Secret key: yes |
| `GITHUB_DISPATCH_TOKEN` (fine-grained, Actions: write on this repo only) | Web admin "Refresh now" | **Yes** |
| `INGEST_USER_AGENT` | Ingestion | No |
