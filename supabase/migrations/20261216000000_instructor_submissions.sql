-- =============================================================================
-- CourseDeal — instructor submissions + contact messages (Phase 5)
--
-- Two small queues for the public forms, both written only by server routes
-- (service role, after validation + Turnstile + rate limiting) and readable
-- only by admins through their own session, gated by private.is_admin() —
-- the same pattern as course_requests. No anon/authenticated access at all.
-- =============================================================================

create type public.instructor_submission_status as enum ('pending', 'approved', 'rejected');

create table public.instructor_submissions (
  id                    uuid primary key default gen_random_uuid(),
  instructor_email      extensions.citext not null
                          check (instructor_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(instructor_email) <= 254),
  course_url            text not null check (course_url ~ '^https://'),
  title                 text not null check (length(title) between 1 and 300),
  list_price            numeric(10,2) check (list_price >= 0),
  currency              char(3) check (currency ~ '^[A-Z]{3}$'),
  advertised_price      numeric(10,2) check (advertised_price >= 0),
  coupon_code           text check (length(coupon_code) <= 64),
  coupon_expires_at     timestamptz,
  status                public.instructor_submission_status not null default 'pending',
  admin_notes           text,
  reviewed_by           uuid references auth.users (id) on delete set null,
  reviewed_at           timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),

  constraint instructor_submissions_coupon_needs_expiry check (
    coupon_code is null or coupon_expires_at is not null
  ),
  constraint instructor_submissions_reviewed_consistent check (
    (status = 'pending') = (reviewed_at is null)
  )
);
create index instructor_submissions_status_idx on public.instructor_submissions (status, created_at desc);
create trigger instructor_submissions_updated_at before update on public.instructor_submissions
  for each row execute function public.set_updated_at();

alter table public.instructor_submissions enable row level security;

-- No anon/authenticated access at all. Admins read/update via their own session
-- (private.is_admin()), same pattern as course_requests. The public submission
-- route always writes through the service role, which bypasses RLS.
create policy instructor_submissions_admin_read on public.instructor_submissions
  for select using ((select private.is_admin()));
create policy instructor_submissions_admin_update on public.instructor_submissions
  for update using ((select private.is_admin())) with check ((select private.is_admin()));

-- -----------------------------------------------------------------------------
-- contact_messages — general contact form submissions
-- -----------------------------------------------------------------------------
create table public.contact_messages (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (length(name) between 1 and 200),
  email        extensions.citext not null
                 check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 254),
  message      text not null check (length(message) between 1 and 2000),
  admin_notes  text,
  read_at      timestamptz,
  created_at   timestamptz not null default now()
);
create index contact_messages_unread_idx on public.contact_messages (created_at desc) where read_at is null;

alter table public.contact_messages enable row level security;

create policy contact_messages_admin_read on public.contact_messages
  for select using ((select private.is_admin()));
create policy contact_messages_admin_update on public.contact_messages
  for update using ((select private.is_admin())) with check ((select private.is_admin()));
