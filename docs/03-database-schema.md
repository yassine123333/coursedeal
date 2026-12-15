# 3. Database schema

Source of truth: the files in [`supabase/migrations/`](../supabase/migrations/), applied in order:
`20261215000000_initial_schema.sql`, then `20261215000100_advisor_fixes.sql` (Supabase advisor fixes).
Tested against PostgreSQL 16 with `supabase/tests/run.sh` (32 checks, all passing). Applied to the live project with the Supabase security advisor reporting no issues.

## 3.1 Entity relationships

```mermaid
erDiagram
  sources ||--o{ course_listings : lists
  sources ||--o{ price_history : reports
  sources ||--o{ synchronization_logs : runs
  sources ||--o{ source_category_map : maps
  categories ||--o{ categories : "parent of"
  categories ||--o{ courses : groups
  categories ||--o{ source_category_map : "mapped to"
  courses ||--o{ course_listings : "listed as"
  courses ||--o{ price_history : priced
  courses ||--o{ course_requests : requested
  customers ||--o{ course_requests : makes
  course_requests ||--o{ request_status_events : history
  synchronization_logs ||--o{ price_history : produced
```

The seven tables in the spec are all present. Four supporting tables were added: `course_listings` (provenance and duplicate handling), `source_category_map`, `request_status_events` (request audit trail), and `admin_users` (who may use the dashboard).

## 3.2 Tables

| Table | Purpose | Key constraints and indexes |
|---|---|---|
| `sources` | Each data source and its legal status | `access_status` enum; **cannot be `authorized` without `authorization_basis` + `authorized_at`**; **cannot be `sync_enabled` unless `authorized`**; request interval ≥ 1 s; per-run request cap |
| `categories` | Canonical category tree | Self-referencing `parent_id`; slug unique among siblings |
| `source_category_map` | Source label → canonical category | PK `(source_id, source_category)` |
| `courses` | One row per real course | Unique on `lower(canonical_url)` and on `(platform, platform_course_id)`; rating 0–5; `status`/`unavailable_since` must agree; generated `search_vector` (GIN); trigram index on title |
| `course_listings` | Where a source lists a course | Unique `(source_id, source_course_ref)`; `content_hash` to skip unchanged writes; `is_present`, `last_seen_at` for staleness |
| `price_history` | Append-only price observations | `kind` ∈ list / advertised / verified; **verified requires `verified_at` + `verification_method`**; **coupon requires expiry**; list prices carry no coupon; amount ≥ 0; ISO currency; update/delete blocked by trigger |
| `customers` | Request submitters | Case-insensitive unique e-mail; Facebook URL must be a facebook.com profile URL; consent timestamp + version required |
| `course_requests` | Customer course requests | **One open request per (customer, course)** via partial unique index; `completed_at` must match status; message ≤ 2,000 chars |
| `request_status_events` | Status change history | Written by trigger on insert/status change |
| `synchronization_logs` | One row per source run | Counters ≥ 0; `finished_at` matches status; **only one `running` row per source** |
| `admin_users` | Supabase Auth users with admin rights | Used by `private.is_admin()` |

## 3.3 Views and functions

- **`course_cards`** (view, `security_invoker`): everything a course card shows. The latest list price, latest **non-expired** advertised price, latest **non-expired** verified price with `last_verified_at`, the price source, the category, and the sources currently listing the course. Active courses only.
- **`mark_stale_listings(source_id, run_started_at)`**: marks listings not seen in the run and makes courses with no live listing `unavailable`. Callable only by the service role.
- **`private.is_admin()`**: RLS helper. It lives in the `private` schema so it is not exposed as a REST endpoint.

## 3.4 Row Level Security

| Role | Can read | Can write |
|---|---|---|
| `anon` / `authenticated` | categories, active courses, present listings, prices, sources, `course_cards` | nothing |
| admin (authenticated + in `admin_users`) | everything above, plus customers, requests, request history, sync logs | update requests, courses, sources; manage categories |
| `service_role` (server routes, ingestion) | everything | everything (bypasses RLS); still the only role allowed to alter `price_history` |
