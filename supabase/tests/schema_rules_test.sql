-- Behavioural tests for the initial schema.
-- Run on a scratch database after supabase_stubs.sql and the migrations:
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/schema_rules_test.sql
-- Any unexpected outcome raises an exception and stops the run.

create or replace function pg_temp.expect_error(sql text, label text) returns void
language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    raise notice 'PASS (rejected) %: %', label, sqlerrm;
    return;
  end;
  raise exception 'FAIL: "%" was accepted but should have been rejected', label;
end $$;

create or replace function pg_temp.expect_eq(actual anyelement, expected anyelement, label text) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', label, expected, actual;
  end if;
  raise notice 'PASS %', label;
end $$;

-- ---------------------------------------------------------------- sources
select pg_temp.expect_error($$
  insert into sources (slug, name, base_url, adapter_key, access_status)
  values ('x', 'X', 'https://x.example', 'x', 'authorized') $$,
  'authorized source without recorded basis');

select pg_temp.expect_error($$
  insert into sources (slug, name, base_url, adapter_key, access_status, sync_enabled)
  values ('cf', 'CourseFolder', 'https://coursefolder.net', 'coursefolder', 'pending_permission', true) $$,
  'sync enabled on a source without permission');

insert into sources (slug, name, base_url, adapter_key, access_status)
values ('coursefolder', 'CourseFolder', 'https://coursefolder.net', 'coursefolder', 'pending_permission');

insert into sources (slug, name, base_url, adapter_key, access_status,
                     authorization_basis, authorized_at, sync_enabled)
values ('instructor-submissions', 'Instructor submissions', 'https://coursedeal.example',
        'manual_import', 'authorized', 'Instructors submit their own courses and attest ownership', now(), true);

-- ---------------------------------------------------------------- categories
insert into categories (slug, name) values ('development', 'Development');
insert into categories (parent_id, slug, name)
  select id, 'web-development', 'Web Development' from categories where slug = 'development';
select pg_temp.expect_error($$ insert into categories (slug, name) values ('development', 'Dup') $$,
  'duplicate top-level category slug');
-- same child slug under a different parent is fine
insert into categories (slug, name) values ('design', 'Design');
insert into categories (parent_id, slug, name)
  select id, 'web-development', 'Web design' from categories where slug = 'design';

-- ---------------------------------------------------------------- courses
insert into courses (platform, platform_course_id, canonical_url, slug, title, instructors, language, category_id)
select 'udemy', '12345', 'https://www.udemy.com/course/learn-sql', 'learn-sql', 'Learn SQL',
       array['Jane Doe'], 'en', id
from categories where slug = 'web-development' and parent_id = (select id from categories where slug='development');

select pg_temp.expect_error($$
  insert into courses (platform, canonical_url, slug, title)
  values ('udemy', 'https://WWW.UDEMY.COM/course/learn-sql', 'learn-sql-2', 'Learn SQL again') $$,
  'duplicate course by canonical URL (case-insensitive)');
select pg_temp.expect_error($$
  insert into courses (platform, platform_course_id, canonical_url, slug, title)
  values ('udemy', '12345', 'https://www.udemy.com/course/other', 'other', 'Other') $$,
  'duplicate course by platform id');
select pg_temp.expect_error($$
  insert into courses (platform, canonical_url, slug, title, rating)
  values ('udemy', 'https://www.udemy.com/course/r', 'r', 'R', 5.5) $$,
  'rating above 5');
select pg_temp.expect_error($$
  update courses set status = 'unavailable' where slug = 'learn-sql' $$,
  'unavailable course without unavailable_since');

-- ---------------------------------------------------------------- listings
insert into course_listings (course_id, source_id, source_course_ref, source_url)
select c.id, s.id, 'learn-sql', 'https://coursedeal.example/submissions/1'
from courses c, sources s where c.slug = 'learn-sql' and s.slug = 'instructor-submissions';
select pg_temp.expect_error($$
  insert into course_listings (course_id, source_id, source_course_ref, source_url)
  select c.id, s.id, 'learn-sql', 'https://coursedeal.example/x'
  from courses c, sources s where c.slug = 'learn-sql' and s.slug = 'instructor-submissions' $$,
  'duplicate listing for same source reference');

-- ---------------------------------------------------------------- prices
select pg_temp.expect_error($$
  insert into price_history (course_id, source_id, kind, amount, currency)
  select c.id, s.id, 'verified', 9.99, 'USD' from courses c, sources s
  where c.slug='learn-sql' and s.slug='instructor-submissions' $$,
  'verified price without verified_at/method');
select pg_temp.expect_error($$
  insert into price_history (course_id, source_id, kind, amount, currency, coupon_code)
  select c.id, s.id, 'advertised', 0, 'USD', 'FREE100' from courses c, sources s
  where c.slug='learn-sql' and s.slug='instructor-submissions' $$,
  'coupon without expiry');
select pg_temp.expect_error($$
  insert into price_history (course_id, source_id, kind, amount, currency)
  select c.id, s.id, 'list', -1, 'USD' from courses c, sources s
  where c.slug='learn-sql' and s.slug='instructor-submissions' $$,
  'negative price');

insert into price_history (course_id, source_id, kind, amount, currency, observed_at)
select c.id, s.id, 'list', 49.99, 'USD', now() - interval '2 days'
from courses c, sources s where c.slug='learn-sql' and s.slug='instructor-submissions';
-- an expired coupon (newer) and a live coupon (older)
insert into price_history (course_id, source_id, kind, amount, currency, coupon_code, coupon_expires_at, observed_at)
select c.id, s.id, 'advertised', 12.99, 'USD', 'LIVE', now() + interval '3 days', now() - interval '1 day'
from courses c, sources s where c.slug='learn-sql' and s.slug='instructor-submissions';
insert into price_history (course_id, source_id, kind, amount, currency, coupon_code, coupon_expires_at, observed_at)
select c.id, s.id, 'advertised', 0, 'USD', 'EXPIRED', now() - interval '1 hour', now()
from courses c, sources s where c.slug='learn-sql' and s.slug='instructor-submissions';

select pg_temp.expect_eq((select advertised_price from course_cards where slug='learn-sql'), 12.99::numeric,
  'course card ignores expired coupon and shows the live one');
select pg_temp.expect_eq((select list_price from course_cards where slug='learn-sql'), 49.99::numeric,
  'course card shows list price separately');
select pg_temp.expect_eq((select verified_price from course_cards where slug='learn-sql'), null::numeric,
  'no verified price is invented');

-- ---------------------------------------------------------------- requests
insert into customers (email, consent_at, consent_version) values ('Student@Example.com', now(), 'v1');
select pg_temp.expect_error($$
  insert into customers (email, consent_at, consent_version) values ('student@example.com', now(), 'v1') $$,
  'duplicate customer email (case-insensitive)');
select pg_temp.expect_error($$
  insert into customers (email, facebook_profile_url, consent_at, consent_version)
  values ('a@b.co', 'https://evil.example/facebook.com/x', now(), 'v1') $$,
  'non-Facebook profile URL');

insert into course_requests (customer_id, course_id, message)
select cu.id, c.id, 'Interested' from customers cu, courses c where c.slug='learn-sql';
select pg_temp.expect_error($$
  insert into course_requests (customer_id, course_id)
  select cu.id, c.id from customers cu, courses c where c.slug='learn-sql' $$,
  'second open request for same customer and course');
select pg_temp.expect_error($$ update course_requests set status='completed' $$,
  'completed without completed_at');
update course_requests set status = 'completed', completed_at = now();
insert into course_requests (customer_id, course_id)
select cu.id, c.id from customers cu, courses c where c.slug='learn-sql';
select pg_temp.expect_eq((select count(*) from request_status_events)::int, 3,
  'status history recorded (new, completed, new)');

-- ---------------------------------------------------------------- sync logs
insert into synchronization_logs (source_id, trigger)
select id, 'schedule' from sources where slug='instructor-submissions';
select pg_temp.expect_error($$
  insert into synchronization_logs (source_id, trigger)
  select id, 'manual' from sources where slug='instructor-submissions' $$,
  'overlapping running sync for same source');

-- ---------------------------------------------------------------- staleness
update course_listings set last_seen_at = now() - interval '1 day';
select pg_temp.expect_eq(
  (select courses_marked from mark_stale_listings((select id from sources where slug='instructor-submissions'), now())),
  1, 'course with no remaining listings marked unavailable');
select pg_temp.expect_eq((select count(*) from course_cards)::int, 0, 'unavailable course hidden from cards');

-- ---------------------------------------------------------------- RLS
set role anon;
select pg_temp.expect_eq((select count(*) from customers)::int, 0, 'anon cannot read customers');
select pg_temp.expect_eq((select count(*) from course_requests)::int, 0, 'anon cannot read requests');
select pg_temp.expect_error($$ insert into course_requests (customer_id, course_id)
  values (gen_random_uuid(), gen_random_uuid()) $$, 'anon cannot insert requests directly');
delete from price_history;   -- RLS has no delete policy: affects 0 rows
select pg_temp.expect_error($$ select * from mark_stale_listings(gen_random_uuid(), now()) $$,
  'anon cannot call mark_stale_listings');
select pg_temp.expect_eq((select count(*) from course_cards)::int, 0, 'anon reads public view');
reset role;
select pg_temp.expect_eq((select count(*) from price_history)::int, 3, 'anon delete removed nothing');
-- Defence in depth: even a role that bypasses RLS cannot rewrite history
-- unless it is the service role / owner.
create role cd_rls_bypass_tester bypassrls;
grant all on price_history to cd_rls_bypass_tester;
set role cd_rls_bypass_tester;
select pg_temp.expect_error($$ update price_history set amount = 1 $$,
  'price history cannot be rewritten by non-service roles');
select pg_temp.expect_error($$ delete from price_history $$,
  'price history cannot be deleted by non-service roles');
reset role;
revoke all on price_history from cd_rls_bypass_tester;
drop role cd_rls_bypass_tester;

-- ---------------------------------------------------------------- admin access
insert into auth.users (id) values ('11111111-1111-1111-1111-111111111111');
insert into admin_users values ('11111111-1111-1111-1111-111111111111');
set role authenticated;
select pg_temp.expect_eq((select count(*) from customers)::int, 0, 'signed-in non-admin cannot read customers');
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select pg_temp.expect_eq((select count(*) from customers)::int, 1, 'admin can read customers');
reset request.jwt.claim.sub;
reset role;

\echo ALL SCHEMA TESTS PASSED
