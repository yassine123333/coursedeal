-- =============================================================================
-- CourseDeal — initial schema (Phase 0)
-- Target: Supabase PostgreSQL 15+
--
-- Design rules enforced in the database, not only in application code:
--   * A source cannot be enabled for synchronization unless its access status is
--     'authorized' and the basis for that authorization is recorded.
--   * Prices are append-only observations. List, advertised and verified prices
--     are different kinds of observation and are never merged.
--   * A 'verified' price must say when and how it was verified.
--   * Coupons carry an expiry; the public view never shows an expired coupon.
--   * One open request per (customer, course); completed requests keep history.
-- =============================================================================

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists citext  with schema extensions;

-- -----------------------------------------------------------------------------
-- Enumerations
-- -----------------------------------------------------------------------------
create type public.source_access_status as enum (
  'pending_review',      -- not yet assessed
  'pending_permission',  -- assessed; written permission requested, not granted
  'authorized',          -- official API, licensed feed, or written permission on file
  'denied',              -- permission refused or terms forbid collection
  'disabled'             -- previously authorized, now switched off
);

create type public.course_status as enum ('active', 'unavailable', 'removed');

create type public.price_kind as enum (
  'list',        -- the platform's regular (non-discounted) price, as reported by the source
  'advertised',  -- a discounted price/coupon claimed by a source or instructor, not independently checked
  'verified'     -- a price confirmed through an authorized channel at verified_at
);

create type public.request_status as enum (
  'new', 'in_progress', 'contacted', 'completed', 'cancelled', 'rejected'
);

create type public.sync_status  as enum ('running', 'succeeded', 'partial', 'failed');
create type public.sync_trigger as enum ('schedule', 'manual', 'cli');

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Admins are Supabase Auth users listed here. Managed by hand or via service role.
create table public.admin_users (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid());
$$;

-- -----------------------------------------------------------------------------
-- sources — every place data may come from, with its legal status
-- -----------------------------------------------------------------------------
create table public.sources (
  id                       uuid primary key default gen_random_uuid(),
  slug                     text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name                     text not null check (length(name) between 1 and 120),
  base_url                 text not null check (base_url ~ '^https://'),
  adapter_key              text not null,                -- Python adapter registry key
  access_status            public.source_access_status not null default 'pending_review',
  authorization_basis      text,                         -- e.g. 'Written permission from site owner, email 2027-01-10'
  authorization_evidence   text,                         -- link/path to the stored evidence
  authorized_at            timestamptz,
  terms_reviewed_at        timestamptz,
  robots_reviewed_at       timestamptz,
  min_request_interval_ms  integer not null default 5000 check (min_request_interval_ms >= 1000),
  max_requests_per_run     integer not null default 500  check (max_requests_per_run between 1 and 10000),
  sync_enabled             boolean not null default false,
  notes                    text,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),

  constraint sources_authorized_has_basis check (
    access_status <> 'authorized'
    or (authorization_basis is not null and authorized_at is not null)
  ),
  constraint sources_enabled_requires_authorization check (
    not sync_enabled or access_status = 'authorized'
  )
);
create trigger sources_updated_at before update on public.sources
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- categories — canonical, hierarchical (category -> subcategory)
-- -----------------------------------------------------------------------------
create table public.categories (
  id          uuid primary key default gen_random_uuid(),
  parent_id   uuid references public.categories (id) on delete restrict,
  slug        text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name        text not null check (length(name) between 1 and 120),
  description text,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint categories_not_own_parent check (parent_id is null or parent_id <> id)
);
-- Slugs unique among siblings; top-level slugs unique among top-level rows.
create unique index categories_parent_slug_uq
  on public.categories (coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), slug);
create index categories_parent_idx on public.categories (parent_id);
create trigger categories_updated_at before update on public.categories
  for each row execute function public.set_updated_at();

-- Maps a source's own category labels to canonical categories.
create table public.source_category_map (
  source_id        uuid not null references public.sources (id) on delete cascade,
  source_category  text not null,
  category_id      uuid not null references public.categories (id) on delete cascade,
  primary key (source_id, source_category)
);

-- array_to_string() is only STABLE; for text[] it is safe to treat as immutable,
-- which a generated column requires.
create or replace function public.text_array_to_string(arr text[])
returns text language sql immutable parallel safe set search_path = '' as $$
  select coalesce(array_to_string(arr, ' '), '')
$$;

-- -----------------------------------------------------------------------------
-- courses — one row per real course, however many sources list it
-- -----------------------------------------------------------------------------
create table public.courses (
  id                   uuid primary key default gen_random_uuid(),
  platform             text not null check (platform ~ '^[a-z0-9-]+$'),   -- 'udemy', 'coursera', ...
  platform_course_id   text,                                              -- platform's own id when known
  canonical_url        text not null check (canonical_url ~ '^https://'),  -- normalized: no query/fragment/trailing slash
  slug                 text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title                text not null check (length(title) between 1 and 300),
  summary              text check (length(summary) <= 2000),   -- short, own-written or licensed text only
  instructors          text[] not null default '{}',
  language             text check (language ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  category_id          uuid references public.categories (id) on delete set null,
  rating               numeric(3,2) check (rating between 0 and 5),
  rating_count         integer check (rating_count >= 0),
  image_url            text check (image_url ~ '^https://'),
  image_license        text,                                    -- why we may display image_url
  status               public.course_status not null default 'active',
  first_seen_at        timestamptz not null default now(),
  last_seen_at         timestamptz not null default now(),
  unavailable_since    timestamptz,
  popularity_score     numeric not null default 0,
  search_vector        tsvector generated always as (
                         setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
                         setweight(to_tsvector('simple', public.text_array_to_string(instructors)), 'B') ||
                         setweight(to_tsvector('simple', coalesce(summary, '')), 'C')
                       ) stored,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),

  constraint courses_unavailable_consistent check (
    (status = 'active' and unavailable_since is null)
    or (status <> 'active' and unavailable_since is not null)
  )
);
-- Duplicate prevention: same URL, or same platform id, is the same course.
create unique index courses_canonical_url_uq on public.courses (lower(canonical_url));
create unique index courses_platform_id_uq   on public.courses (platform, platform_course_id)
  where platform_course_id is not null;
create index courses_category_idx     on public.courses (category_id) where status = 'active';
create index courses_updated_idx      on public.courses (updated_at desc) where status = 'active';
create index courses_popularity_idx   on public.courses (popularity_score desc) where status = 'active';
create index courses_search_idx       on public.courses using gin (search_vector);
create index courses_title_trgm_idx   on public.courses using gin (title extensions.gin_trgm_ops);  -- fuzzy dup detection + typo search
create trigger courses_updated_at before update on public.courses
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- course_listings — where each source lists each course (provenance)
-- -----------------------------------------------------------------------------
create table public.course_listings (
  id                 uuid primary key default gen_random_uuid(),
  course_id          uuid not null references public.courses (id) on delete cascade,
  source_id          uuid not null references public.sources (id) on delete restrict,
  source_course_ref  text not null,                 -- source's id or slug for the listing
  source_url         text not null check (source_url ~ '^https://'),
  source_category    text,
  content_hash       text,                          -- hash of normalized fields; skip writes when unchanged
  raw                jsonb not null default '{}',   -- only fields we are permitted to keep
  is_present         boolean not null default true, -- false once the source stops listing it
  first_seen_at      timestamptz not null default now(),
  last_seen_at       timestamptz not null default now(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (source_id, source_course_ref)
);
create index course_listings_course_idx on public.course_listings (course_id);
create index course_listings_stale_idx  on public.course_listings (source_id, last_seen_at) where is_present;
create trigger course_listings_updated_at before update on public.course_listings
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- price_history — append-only price observations
-- -----------------------------------------------------------------------------
create table public.price_history (
  id                   bigint generated always as identity primary key,
  course_id            uuid not null references public.courses (id) on delete cascade,
  source_id            uuid not null references public.sources (id) on delete restrict,
  kind                 public.price_kind not null,
  amount               numeric(10,2) not null check (amount >= 0),
  currency             char(3) not null check (currency ~ '^[A-Z]{3}$'),
  region               text,                         -- platform prices can differ by country
  coupon_code          text check (length(coupon_code) <= 64),
  coupon_expires_at    timestamptz,
  observed_at          timestamptz not null default now(),
  verified_at          timestamptz,
  verification_method  text,                         -- e.g. 'affiliate-feed:<network>'
  sync_log_id          uuid,                         -- FK added below
  created_at           timestamptz not null default now(),

  constraint price_verified_requires_evidence check (
    kind <> 'verified' or (verified_at is not null and verification_method is not null)
  ),
  constraint price_only_verified_has_verified_at check (
    kind = 'verified' or verified_at is null
  ),
  constraint price_coupon_needs_expiry check (
    coupon_code is null or coupon_expires_at is not null
  ),
  constraint price_list_has_no_coupon check (
    kind <> 'list' or coupon_code is null
  )
);
create index price_history_course_kind_idx on public.price_history (course_id, kind, observed_at desc);
create index price_history_expiry_idx      on public.price_history (coupon_expires_at) where coupon_code is not null;

-- Append-only: block updates and deletes from non-service roles.
create or replace function public.price_history_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user not in ('postgres', 'service_role', 'supabase_admin') then
    raise exception 'price_history is append-only';
  end if;
  return coalesce(new, old);
end $$;
create trigger price_history_no_update before update or delete on public.price_history
  for each row execute function public.price_history_immutable();

-- -----------------------------------------------------------------------------
-- customers / course_requests
-- -----------------------------------------------------------------------------
create table public.customers (
  id                     uuid primary key default gen_random_uuid(),
  email                  extensions.citext not null unique
                           check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 254),
  facebook_profile_url   text check (
                           facebook_profile_url is null
                           or facebook_profile_url ~ '^https://(www\.|m\.)?facebook\.com/[A-Za-z0-9.\-_/?=&]+$'),
  consent_at             timestamptz not null,     -- privacy notice accepted
  consent_version        text not null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create trigger customers_updated_at before update on public.customers
  for each row execute function public.set_updated_at();

create table public.course_requests (
  id            uuid primary key default gen_random_uuid(),
  customer_id   uuid not null references public.customers (id) on delete cascade,
  course_id     uuid not null references public.courses (id) on delete restrict,
  message       text check (length(message) <= 2000),
  status        public.request_status not null default 'new',
  admin_notes   text,
  assigned_to   uuid references auth.users (id) on delete set null,
  contacted_at  timestamptz,
  completed_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint requests_completed_consistent check (
    (status = 'completed') = (completed_at is not null)
  )
);
-- One open request per customer per course.
create unique index course_requests_open_uq on public.course_requests (customer_id, course_id)
  where status in ('new', 'in_progress', 'contacted');
create index course_requests_status_idx on public.course_requests (status, created_at desc);
create trigger course_requests_updated_at before update on public.course_requests
  for each row execute function public.set_updated_at();

create table public.request_status_events (
  id          bigint generated always as identity primary key,
  request_id  uuid not null references public.course_requests (id) on delete cascade,
  from_status public.request_status,
  to_status   public.request_status not null,
  changed_by  uuid,
  changed_at  timestamptz not null default now()
);
create index request_status_events_req_idx on public.request_status_events (request_id, changed_at);

create or replace function public.log_request_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.request_status_events (request_id, from_status, to_status, changed_by)
    values (new.id, case when tg_op = 'UPDATE' then old.status end, new.status, auth.uid());
  end if;
  return new;
end $$;
create trigger course_requests_status_log after insert or update of status on public.course_requests
  for each row execute function public.log_request_status();

-- -----------------------------------------------------------------------------
-- synchronization_logs
-- -----------------------------------------------------------------------------
create table public.synchronization_logs (
  id                  uuid primary key default gen_random_uuid(),
  source_id           uuid not null references public.sources (id) on delete cascade,
  trigger             public.sync_trigger not null,
  status              public.sync_status not null default 'running',
  requested_by        uuid,                       -- admin user for manual runs
  run_ref             text,                       -- e.g. GitHub Actions run URL
  started_at          timestamptz not null default now(),
  finished_at         timestamptz,
  requests_made       integer not null default 0 check (requests_made >= 0),
  items_seen          integer not null default 0 check (items_seen >= 0),
  items_inserted      integer not null default 0 check (items_inserted >= 0),
  items_updated       integer not null default 0 check (items_updated >= 0),
  items_unchanged     integer not null default 0 check (items_unchanged >= 0),
  items_unavailable   integer not null default 0 check (items_unavailable >= 0),
  error_count         integer not null default 0 check (error_count >= 0),
  error_summary       text,
  details             jsonb not null default '{}',
  constraint sync_finished_consistent check (
    (status = 'running') = (finished_at is null)
  )
);
create index sync_logs_source_started_idx on public.synchronization_logs (source_id, started_at desc);
-- Only one running sync per source (prevents overlapping scheduled + manual runs).
create unique index sync_logs_one_running_uq on public.synchronization_logs (source_id)
  where status = 'running';

alter table public.price_history
  add constraint price_history_sync_log_fk
  foreign key (sync_log_id) references public.synchronization_logs (id) on delete set null;

-- -----------------------------------------------------------------------------
-- Public read model: what a course card is allowed to show
-- -----------------------------------------------------------------------------
create or replace view public.course_cards
with (security_invoker = true) as
with latest as (
  select distinct on (ph.course_id, ph.kind)
         ph.course_id, ph.kind, ph.amount, ph.currency, ph.coupon_code,
         ph.coupon_expires_at, ph.observed_at, ph.verified_at, ph.source_id
  from public.price_history ph
  where ph.kind = 'list'
     or (ph.kind in ('advertised', 'verified')
         and (ph.coupon_expires_at is null or ph.coupon_expires_at > now()))
  order by ph.course_id, ph.kind, ph.observed_at desc
)
select
  c.id, c.slug, c.title, c.image_url, c.instructors, c.rating, c.rating_count,
  c.language, c.canonical_url, c.updated_at, c.popularity_score,
  cat.slug  as category_slug,
  cat.name  as category_name,
  lp.amount as list_price,       lp.currency as list_currency,
  ap.amount as advertised_price, ap.currency as advertised_currency,
  ap.coupon_expires_at as advertised_expires_at,
  vp.amount as verified_price,   vp.currency as verified_currency,
  vp.verified_at          as last_verified_at,
  coalesce(vs.name, asrc.name, lsrc.name) as price_source_name,
  (select array_agg(distinct s.name)
     from public.course_listings l join public.sources s on s.id = l.source_id
    where l.course_id = c.id and l.is_present) as listed_by
from public.courses c
left join public.categories cat on cat.id = c.category_id
left join latest lp on lp.course_id = c.id and lp.kind = 'list'
left join latest ap on ap.course_id = c.id and ap.kind = 'advertised'
left join latest vp on vp.course_id = c.id and vp.kind = 'verified'
left join public.sources lsrc on lsrc.id = lp.source_id
left join public.sources asrc on asrc.id = ap.source_id
left join public.sources vs   on vs.id   = vp.source_id
where c.status = 'active';

-- Mark listings not seen in a successful run as gone, and courses with no
-- remaining listings as unavailable. Called by the ingestion service.
create or replace function public.mark_stale_listings(p_source_id uuid, p_run_started_at timestamptz)
returns table (listings_marked integer, courses_marked integer)
language plpgsql security definer set search_path = public as $$
declare
  v_listings integer;
  v_courses  integer;
begin
  update public.course_listings
     set is_present = false
   where source_id = p_source_id and is_present and last_seen_at < p_run_started_at;
  get diagnostics v_listings = row_count;

  update public.courses c
     set status = 'unavailable', unavailable_since = now()
   where c.status = 'active'
     and not exists (select 1 from public.course_listings l
                      where l.course_id = c.id and l.is_present);
  get diagnostics v_courses = row_count;

  return query select v_listings, v_courses;
end $$;
revoke all on function public.mark_stale_listings(uuid, timestamptz) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security
--   anon/authenticated: read public catalog only.
--   Customer requests are inserted by a server route using the service role
--   (after captcha + rate limiting), so no anon insert policy exists.
--   Admins (admin_users) can read/update operational tables.
--   service_role bypasses RLS (ingestion service, server routes).
-- -----------------------------------------------------------------------------
alter table public.sources               enable row level security;
alter table public.categories            enable row level security;
alter table public.source_category_map   enable row level security;
alter table public.courses               enable row level security;
alter table public.course_listings       enable row level security;
alter table public.price_history         enable row level security;
alter table public.customers             enable row level security;
alter table public.course_requests       enable row level security;
alter table public.request_status_events enable row level security;
alter table public.synchronization_logs  enable row level security;
alter table public.admin_users           enable row level security;

-- Public catalog
create policy categories_public_read on public.categories for select using (true);
create policy courses_public_read    on public.courses    for select using (status = 'active' or public.is_admin());
create policy listings_public_read   on public.course_listings for select using (is_present or public.is_admin());
create policy prices_public_read     on public.price_history   for select using (true);
create policy sources_public_read    on public.sources for select using (true);  -- name/url shown on cards

-- Admin
create policy sources_admin_write      on public.sources              for update using (public.is_admin()) with check (public.is_admin());
create policy categories_admin_all     on public.categories           for all    using (public.is_admin()) with check (public.is_admin());
create policy catmap_admin_all         on public.source_category_map  for all    using (public.is_admin()) with check (public.is_admin());
create policy courses_admin_update     on public.courses              for update using (public.is_admin()) with check (public.is_admin());
create policy customers_admin_read     on public.customers            for select using (public.is_admin());
create policy requests_admin_read      on public.course_requests      for select using (public.is_admin());
create policy requests_admin_update    on public.course_requests      for update using (public.is_admin()) with check (public.is_admin());
create policy req_events_admin_read    on public.request_status_events for select using (public.is_admin());
create policy sync_logs_admin_read     on public.synchronization_logs for select using (public.is_admin());
create policy admin_users_self_read    on public.admin_users          for select using (user_id = auth.uid());

grant select on public.course_cards to anon, authenticated;
