# CourseFolder (coursefolder.net) — adapter findings

Investigated 2026-12-16, against the scope recorded in `sources.authorization_basis` (see
`docs/04-source-permission-assessment.md` §4.2.1): facts and links only, 5 s between requests,
300 requests per run, stop on 403/429/CAPTCHA. Total requests made during this investigation: 4
(`robots.txt`, one category listing page, two course detail pages), all `200`, none blocked.

## robots.txt (re-checked)

Open for our paths. `/category/*` is explicitly `Allow`-listed. Disallowed: `/server.php`,
`/cron.php`, `/generate_*.php`, `/sitemap_cron.log`, `/.git/`. AhrefsBot and SemrushBot are fully
blocked (irrelevant to us — we don't impersonate either). The general `User-agent: *` block's
crawl-delay lines conflict (0 in one place, 1 in another); irrelevant here too, since the
authorization basis's 5 s interval is more conservative than either and that's what we use.

## Category listing page (`/category/<Name>` and `/category/<Name>/<page>`)

- `GET https://coursefolder.net/category/Development` → the first page; `GET
  https://coursefolder.net/category/Development/2` → page 2, etc. 30 course cards per page.
  Pagination links are directly in the HTML (`<ul class="edu-pagination">`), giving the last page
  number without needing to probe past the end.
- **The category sidebar on every category page lists the full category + subcategory set** —
  no separate taxonomy endpoint is needed. Observed on one `/category/Development` page:
  top-level: Business, Design, Development, Finance-and-Accounting, Health, IT-and-Software,
  Lifestyle, Marketing, Music, Office-Productivity, Personal-Development, Photography-Video,
  Teaching-and-Academics (13, matching the header count already in docs/04 and our own seeded
  categories — slugs differ in case/hyphenation and need mapping, not a 1:1 string match).
  Subcategories seen alongside them: Data-Science, Game-Development, Programming-Languages,
  Software-Engineering, Web-Development. This **corrects** the earlier docs/04 note
  ("subcategories could not be confirmed") — they exist and are visible without extra requests.
- Each course card:
  ```html
  <div class="edu-course course-style-1 ...">
    <a href="https://coursefolder.net/<slug>"><img src="https://img-c.udemycdn.com/..."></a>
    <h6 class="title"><a href="https://coursefolder.net/<slug>">Title</a></h6>
    <div class="course-price">FREE</div>
    <a href="/category/Development">Development</a>, <a href="/category/Web-Development">Web Development</a>
  </div>
  ```
  The card's own link and `course-price` are **not enough on their own** — "FREE" is not a real
  price kind we can store (it's not a currency amount, and it's not the Udemy list price; it's
  just the coupon result), and the card has no coupon code or expiry. Every course card must be
  followed to its CourseFolder detail page to get real data. 30 detail-page fetches per listing
  page is expensive at 5 s/request (~2.5 min/page) — acceptable for a daily/weekly job, not for
  anything more frequent.

## Course detail page (`/<slug>`)

The page embeds multiple `<script type="application/ld+json">` blocks (`schema.org`). The useful
one is `@type: "Course"`, confirmed identically structured across two unrelated courses:

```json
{
  "@type": "Course",
  "name": "Salesforce Fundamentals : A Complete Guide for Beginners",
  "description": "Salesforce Completely Beginners Course. ...",
  "provider": { "name": "Udemy" },
  "offers": {
    "price": "0",
    "priceCurrency": "USD",
    "validFrom": "2026-12-16",
    "priceValidUntil": "2026-12-17",
    "url": "https://www.udemy.com/course/salesforce-fundamentals-a-complete-guide-for-beginners/?couponCode=DC3629C461167EB84AA4"
  },
  "aggregateRating": { "ratingValue": "3.68", "reviewCount": "211" }
}
```

Mapping to our model, and what's deliberately **not** taken even though it's present:

| Field we use | Source | Notes |
|---|---|---|
| `course_url` | `offers.url`, query string stripped | The real Udemy URL + platform course slug. `platform_course_id` isn't in this JSON but a numeric Udemy `courseId` appears separately in an embedded preview URL (`?courseId=49869`) on some pages — worth capturing if present, optional. |
| `title` | `name` | |
| `source_category` / subcategory | the card's category links on the **listing** page, not the detail page (the detail page's JSON-LD has no category field) | Adapter must remember which category/subcategory a course was found under while crawling. |
| `rating`, `rating_count` | `aggregateRating.ratingValue` / `reviewCount` | Facts; fine to keep. |
| `advertised` price | `offers.price` (= `"0"` for every course seen — this site only lists 100%-off coupons, per its own description), `offers.priceCurrency`, `coupon_code` from the `couponCode` query param on `offers.url`, `coupon_expires_at` from `offers.priceValidUntil` | **No `list` price exists anywhere on this site.** CourseFolder never shows Udemy's regular price — only the coupon outcome. The adapter must never synthesize one; it only ever produces `advertised` price observations, never `list`. |
| image | `thumbnailUrl` inside the `VideoObject` JSON-LD block, which is an `img-c.udemycdn.com` URL (Udemy's own CDN) | Hotlink only (store the URL, never fetch/rehost the bytes); `image_license` records it as "hotlinked from Udemy's own CDN, not rehosted by CourseFolder or CourseDeal." |
| **not used** | `description` (present in the `Course` JSON-LD, plain text) | Explicitly excluded — rule 3 says no descriptions copied, and this is Udemy/instructor content CourseFolder has no license to redistribute (docs/04 §4.2 "second-order rights issue"), so neither do we. |
| **not used** | instructor name (`hasCourseInstance.instructor.name` = literally the placeholder string `"Udemy Instructor"` on every course checked) | Not a real instructor name — CourseFolder doesn't expose one. Leaving `instructors` empty rather than storing a fake placeholder. |

`priceValidUntil` is a bare date (`"2026-12-17"`, no time-of-day). The adapter treats it as
midnight UTC on that date — a deliberately conservative choice (expires the coupon as early as
the date allows, never later than CourseFolder's own claim) rather than guessing a cutoff time.

## Anti-bot / CAPTCHA

None encountered in 4 requests (plain `curl` with a descriptive UA, no special headers). No
Cloudflare challenge page, no CAPTCHA, no 403/429. If one appears during the actual adapter runs
(fixtures or the live test), the adapter must stop and surface it — never attempt to solve or
work around it, per the hard rule and the authorization basis's own "stop on 403/429" condition.

## Open question carried over

The authorization basis doesn't address commercial republication (see docs/04 §4.2.1). Nothing in
these findings resolves that; it's a question for CourseFolder, not something discoverable from
the site itself.
