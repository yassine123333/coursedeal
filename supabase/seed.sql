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
   'pending_permission', null, null, '2026-12-15', '2026-12-15', 5000, 300, false,
   'No API/feed/licence found on 2026-12-15; terms page unreachable. Written permission requested. Do not enable without recorded permission.')
on conflict (slug) do nothing;
