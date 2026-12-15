-- Fixes from the Supabase security and performance advisors (2026-12-15).

-- 1. Privileged helpers must not be callable through the REST API (/rpc).
--    is_admin() moves to a schema PostgREST does not expose; policies still use it.
create schema if not exists private;
grant usage on schema private to anon, authenticated;

create or replace function private.is_admin()
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_users where user_id = (select auth.uid()));
$$;
revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to anon, authenticated;

-- Trigger functions run via triggers only; nobody needs to call them directly.
revoke execute on function public.log_request_status() from public, anon, authenticated;

-- 2. Re-point policies to private.is_admin(), wrapped in (select ...) so it is
--    evaluated once per statement rather than per row.
alter policy courses_public_read   on public.courses          using (status = 'active' or (select private.is_admin()));
alter policy listings_public_read  on public.course_listings  using (is_present or (select private.is_admin()));
alter policy sources_admin_write   on public.sources          using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy catmap_admin_all      on public.source_category_map using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy courses_admin_update  on public.courses          using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy customers_admin_read  on public.customers        using ((select private.is_admin()));
alter policy requests_admin_read   on public.course_requests  using ((select private.is_admin()));
alter policy requests_admin_update on public.course_requests  using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy req_events_admin_read on public.request_status_events using ((select private.is_admin()));
alter policy sync_logs_admin_read  on public.synchronization_logs  using ((select private.is_admin()));
alter policy admin_users_self_read on public.admin_users      using (user_id = (select auth.uid()));

-- categories: one SELECT policy only; admin writes split per action.
drop policy categories_admin_all on public.categories;
create policy categories_admin_insert on public.categories for insert with check ((select private.is_admin()));
create policy categories_admin_update on public.categories for update using ((select private.is_admin())) with check ((select private.is_admin()));
create policy categories_admin_delete on public.categories for delete using ((select private.is_admin()));

drop function public.is_admin();

-- 3. Index foreign keys used for joins and cascades.
create index if not exists course_requests_assigned_to_idx  on public.course_requests (assigned_to) where assigned_to is not null;
create index if not exists course_requests_course_idx       on public.course_requests (course_id);
create index if not exists price_history_source_idx         on public.price_history (source_id);
create index if not exists price_history_sync_log_idx       on public.price_history (sync_log_id) where sync_log_id is not null;
create index if not exists source_category_map_category_idx on public.source_category_map (category_id);
