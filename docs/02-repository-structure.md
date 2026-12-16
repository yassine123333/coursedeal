# 2. Repository structure

Single repository, two deployable parts (web app, ingestion service) plus database migrations. Files marked ✅ exist now. Everything else is added in the phase shown.

```
coursedeal/
├── README.md                                  ✅
├── .env.example                               ✅
├── .gitignore                                 ✅
├── docs/
│   ├── 01-architecture.md                     ✅
│   ├── 02-repository-structure.md             ✅
│   ├── 03-database-schema.md                  ✅
│   ├── 04-source-permission-assessment.md     ✅
│   ├── 05-roadmap.md                          ✅
│   └── sources/                               P2  one file per source: terms review + evidence
├── supabase/
│   ├── migrations/
│   │   ├── 20261215000000_initial_schema.sql  ✅
│   │   └── 20261215000100_advisor_fixes.sql   ✅
│   ├── seed.sql                               ✅  13 top-level + 8 Development subcategories, 3 sources
│   └── tests/
│       ├── supabase_stubs.sql                 ✅
│       ├── schema_rules_test.sql              ✅  32 behavioural checks
│       └── run.sh                             ✅
├── services/
│   └── ingestion/                             ✅
│       ├── pyproject.toml
│       ├── src/coursedeal_ingest/
│       │   ├── cli.py                         `python -m coursedeal_ingest sync --source <slug>`
│       │   ├── config.py                      pydantic-settings, env vars
│       │   ├── log.py                         structured JSON logs
│       │   ├── errors.py
│       │   ├── models.py                      RawListing, NormalizedCourse, PriceObservation
│       │   ├── http.py                        polite client: rate limit, robots, retries, ETag
│       │   ├── normalize.py                   URL canonicalisation, hashing, category mapping
│       │   ├── dedup.py
│       │   ├── repository.py                  Supabase upserts, sync log lifecycle
│       │   ├── pipeline.py                    orchestrates one source run
│       │   └── adapters/
│       │       ├── base.py                    SourceAdapter protocol + registry
│       │       ├── manual_import.py           CSV/JSON import (authorized)
│       │       ├── instructor_submissions.py  reads approved submissions (authorized)
│       │       └── coursefolder.py            implemented; refuses to run unless sync_enabled
│       └── tests/                             pytest, recorded fixtures, no live network
├── apps/
│   └── web/                                   P4–P5
│       ├── package.json
│       ├── next.config.ts
│       ├── wrangler.jsonc / open-next.config.ts   Cloudflare deploy
│       ├── tailwind.config.ts
│       └── src/
│           ├── app/
│           │   ├── page.tsx                   Homepage
│           │   ├── categories/page.tsx        All categories
│           │   ├── categories/[...slug]/page.tsx  Category / subcategory
│           │   ├── courses/[slug]/page.tsx    Course details
│           │   ├── search/page.tsx
│           │   ├── popular/page.tsx
│           │   ├── recent/page.tsx
│           │   ├── request/page.tsx           Customer request form
│           │   ├── contact/page.tsx
│           │   ├── privacy/page.tsx, terms/page.tsx
│           │   ├── admin/(protected)/...      requests, sources, sync logs, refresh
│           │   └── api/
│           │       ├── requests/route.ts      Turnstile + rate limit + service-role insert
│           │       ├── contact/route.ts
│           │       └── admin/sync/route.ts    workflow_dispatch
│           ├── components/CourseCard.tsx, PriceBlock.tsx, ...
│           └── lib/supabase/{server,browser,admin}.ts, lib/validation.ts
└── .github/
    └── workflows/
        ├── ci.yml                             ✅  schema tests + seed check on Postgres 16
        └── sync.yml                           P6  cron + workflow_dispatch(source)
```

Conventions: TypeScript strict mode; ESLint + Prettier; Python with `ruff` + `mypy --strict` + `pytest`; Conventional Commits; database changes only through new migration files.
