# CourseDeal ingestion service

Loads courses from **authorized** sources into Supabase: validates, deduplicates, records price
observations, and marks courses that disappear from a complete source as unavailable.

## Install

```bash
cd services/ingestion
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
cp ../../.env.example .env        # then fill in DATABASE_URL (session pooler URL)
```

## Commands

```bash
python -m coursedeal_ingest sources                         # sources + authorization status
python -m coursedeal_ingest validate --file examples/courses.sample.csv   # offline check, no database
python -m coursedeal_ingest sync --source manual-import --file my-courses.csv
python -m coursedeal_ingest sync --source manual-import --file full-list.csv --full-snapshot
python -m coursedeal_ingest sync --all-scheduled            # what the GitHub Action runs (Phase 6)
python -m coursedeal_ingest sweep-coupons --since-hours 25   # read-only: report expired coupons
```

Exit codes: `0` ok · `1` run finished with rejected rows or failed · `2` refused
(source not authorized, run already in progress, bad configuration).

`--full-snapshot` says the file lists the source's **entire** catalogue. Only then, and only if
every row was valid, are courses missing from it marked unavailable. A partial file never retires anything.

## Import file format

CSV (UTF-8, header row) or JSON list. `course_url` and `title` are required.

| Column | Notes |
|---|---|
| `course_url` | https URL of the course on its platform |
| `title` | up to 300 characters |
| `platform` | e.g. `udemy`; inferred for udemy.com URLs |
| `platform_course_id`, `source_course_ref`, `source_url`, `summary` | optional |
| `instructors` | names separated by `;` |
| `language` | `en`, `fr`, `ar`, `es-MX`, ... |
| `category` | matched to a canonical category by name (or via `source_category_map`) |
| `rating` (0-5), `rating_count` | optional |
| `image_url` + `image_license` | an image is stored only together with the reason you may show it |
| `list_price` + `currency` | regular price |
| `advertised_price` + `coupon_code` + `coupon_expires_at` | expiry is **mandatory** (ISO 8601 with timezone) |

Verified prices cannot be imported by hand: they require an authorized feed adapter.
Write only facts, links and text of your own. Do not paste descriptions copied from other sites.

## How a run behaves

1. **Gate.** The source must be `authorized` in the database; scheduled runs also need `sync_enabled`.
2. **One run per source.** A second start is refused while one is `running`.
3. **Per item, one transaction.** A bad row is rejected and logged; the rest continue.
4. **Dedup.** Same platform id or same normalised URL = same course. A near-identical title with a shared
   instructor is *flagged* in `synchronization_logs.details.possible_duplicates`, never auto-merged.
5. **Prices.** A new `price_history` row is appended only when something changed. Nothing is overwritten.
6. **Staleness.** After a clean full snapshot, courses with no remaining listing become `unavailable`
   (and come back automatically if they reappear).
7. **Log.** Counts, rejected rows and unmapped categories are written to `synchronization_logs`.

## Price tracking (Phase 3)

`price_history` is append-only, so a coupon is never "expired" by writing to it. The public
`course_cards` view already excludes any `advertised`/`verified` row whose `coupon_expires_at` has
passed — that guarantee holds regardless of whether any job ever runs. `sweep-coupons` is a
read-only monitoring step for the nightly schedule (Phase 6): it reports how many coupons expired
in the window so that's visible in the Action logs; it writes nothing.

`Repository.price_history_for_course(course_id)` returns every observation for a course, oldest
first, including kinds and expired coupons the public view hides — this is what the web app's
course-page price chart (Phase 4) reads through a server route.

## Adding a source

1. Record the legal basis in `sources` (`access_status = 'authorized'`, `authorization_basis`, evidence).
2. Add `adapters/<name>.py` implementing `listings()`; web adapters must fetch through `PoliteClient`.
3. Register it in `adapters/__init__.py` and add recorded-fixture tests (no live network in tests).

## Tests

```bash
pytest                                  # unit tests only (integration tests are skipped)
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres pytest   # + Postgres tests
ruff check . && mypy src
```

The integration tests create a scratch database and apply the real migrations and seed.
