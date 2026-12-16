-- CourseDeal seed data. Idempotent: safe to run more than once.
-- Canonical top-level categories (subcategories are added as sources map into them).

insert into public.categories (slug, name, sort_order)
select v.slug, v.name, v.sort_order
from (values
  ('development',            'Development',            1),
  ('business',               'Business',               2),
  ('finance-accounting',     'Finance & Accounting',   3),
  ('it-software',            'IT & Software',          4),
  ('office-productivity',    'Office Productivity',    5),
  ('personal-development',   'Personal Development',   6),
  ('design',                 'Design',                 7),
  ('marketing',              'Marketing',              8),
  ('lifestyle',              'Lifestyle',              9),
  ('photography-video',      'Photography & Video',   10),
  ('health-fitness',         'Health & Fitness',      11),
  ('music',                  'Music',                 12),
  ('teaching-academics',     'Teaching & Academics',  13)
) as v(slug, name, sort_order)
where not exists (
  select 1 from public.categories c where c.parent_id is null and c.slug = v.slug
);

-- Sources. Access status reflects the assessment in docs/04-source-permission-assessment.md.
insert into public.sources
  (slug, name, base_url, adapter_key, access_status,
   authorization_basis, authorized_at, terms_reviewed_at, robots_reviewed_at,
   min_request_interval_ms, max_requests_per_run, sync_enabled, notes)
values
  ('instructor-submissions', 'Instructor submissions', 'https://coursedeal.example', 'instructor_submissions',
   'authorized',
   'Instructors submit their own courses and coupons through the CourseDeal form and attest ownership under the submission terms.',
   now(), null, null, 1000, 1000, true,
   'First-party data. Replace base_url with the production domain.'),

  ('manual-import', 'Manual admin import', 'https://coursedeal.example', 'manual_import',
   'authorized',
   'Entries curated by the site operator: facts and links only, text written by the operator.',
   now(), null, null, 1000, 10000, false,
   'Run on demand from the CLI; not scheduled.'),

  ('coursefolder', 'CourseFolder', 'https://coursefolder.net', 'coursefolder',
   'authorized',
   'Email attributed to CourseFolder Support (support@coursefolder.net), reported by the operator on 2026-12-16 (received at the operator''s personal mailbox; original not verified by the developer). It permits automated access to publicly available pages for data collection, subject to CourseFolder terms of service, rate limits and data-protection requirements, and asks that activity not disrupt the platform. Scope kept narrow: facts and links only (title, canonical URL, category, listed price, coupon code and expiry), each linking back to the original source; no copied descriptions; images hotlinked or omitted. It does not explicitly address commercial republication, so confirm with CourseFolder if the site monetises. Conservative limits: 5 s between requests, 300 requests per run. Stop on 403/429 or any removal of permission.',
   '2026-12-16', '2026-12-15', '2026-12-15', 5000, 300, false,
   'Authorized 2026-12-16, scoped (see docs/04-source-permission-assessment.md §4.2.1). authorization_evidence is still null (email not stored) and commercial republication is not addressed -- close both before relying on this commercially. sync_enabled stays false until a supervised test run is reviewed.')
on conflict (slug) do nothing;

-- Development subcategories CourseFolder actually tags courses with (observed in
-- course_listings.source_category after the first live sync -- see
-- docs/sources/coursefolder-findings.md). All eight are real, standard Udemy subcategories
-- under "Development", not invented here. Must come after the top-level categories insert
-- above (needs 'development' to already exist) -- this is why it lives in seed.sql rather
-- than a migration: a migration can't assume seed data has already run.
insert into public.categories (parent_id, slug, name, sort_order)
select (select id from public.categories where parent_id is null and slug = 'development'),
       v.slug, v.name, v.sort_order
from (values
  ('web-development',      'Web Development',      1),
  ('mobile-development',   'Mobile Development',    2),
  ('programming-languages','Programming Languages', 3),
  ('game-development',     'Game Development',      4),
  ('software-testing',     'Software Testing',      5),
  ('software-engineering', 'Software Engineering',  6),
  ('no-code-development',  'No-Code Development',   7),
  ('data-science',         'Data Science',          8)
) as v(slug, name, sort_order)
where not exists (
  select 1 from public.categories c
   where c.parent_id = (select id from public.categories where parent_id is null and slug = 'development')
     and c.slug = v.slug
);

-- The generic category-resolution fallback in repository.py only matches *top-level*
-- categories (parent_id is null), so each of these needs an explicit source_category_map
-- entry to resolve at all -- adding the category row alone isn't enough.
insert into public.source_category_map (source_id, source_category, category_id)
select (select id from public.sources where slug = 'coursefolder'), v.label, c.id
from (values
       ('Web Development',       'web-development'),
       ('Mobile Development',    'mobile-development'),
       ('Programming Languages', 'programming-languages'),
       ('Game Development',      'game-development'),
       ('Software Testing',      'software-testing'),
       ('Software Engineering',  'software-engineering'),
       ('No-Code Development',   'no-code-development'),
       ('Data Science',          'data-science')
     ) as v(label, slug)
join public.categories c
  on c.slug = v.slug
 and c.parent_id = (select id from public.categories where parent_id is null and slug = 'development')
on conflict (source_id, source_category) do nothing;
