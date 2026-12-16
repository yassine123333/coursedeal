# 4. Data-source permission and feasibility assessment

Assessment date: **15 December 2026**. Re-check before enabling any adapter. Terms change.

## 4.1 Summary

| Source | What it offers | Automated collection allowed? | Status in `sources` | MVP decision |
|---|---|---|---|---|
| CourseFolder (coursefolder.net) | Listings of Udemy 100%-off coupons | **Authorized (2026-12-16)**, scoped — see 4.2.1. `sync_enabled` stays `false` until a supervised test run is reviewed. | `authorized` | Adapter being implemented against the scope below; facts/links only, conservative rate limits. |
| Udemy (official) | Course catalog, prices | Affiliate API **closed to access since 1 Jan 2025** (per third-party client notice; confirm in Udemy's partner portal). Instructor API only covers your own courses. | not created | Use only through an authorized channel (affiliate programme feed, if one is offered to you). |
| Instructor submissions (own form) | Instructors list their own courses and coupons and confirm they own them | **Yes.** Data is given to us by its owner under our submission terms | `authorized` | **Primary MVP source.** |
| Manual admin import (CSV/JSON) | Curated entries you add yourself | Yes, provided the text is your own and only facts and links are used | `authorized` | Bootstrap and test data |

## 4.2 CourseFolder: findings

**What the site is.** CourseFolder lists Udemy courses that are available free through instructor coupons. It says instructors submit their coupons through a Telegram bot and that the site removes expired coupons. Course images load from Udemy's CDN (`img-c.udemycdn.com`). "Enroll Now" buttons go to CourseFolder's own course pages, not directly to Udemy.

**Category structure.** The header lists 13 top-level categories: Development, Business, Finance & Accounting, IT & Software, Office Productivity, Personal Development, Design, Marketing, Lifestyle, Photography & Video, Health & Fitness, Music, Teaching & Academics. These match Udemy's top-level taxonomy. Subcategories could not be confirmed: `/category` returned a client error to our fetcher.

**robots.txt.** Most paths are open to general crawlers. `/server.php`, `/cron.php`, `/generate_*.php` and a cron log are disallowed. AhrefsBot and SemrushBot are blocked entirely. Crawl delays are set per bot (2–20 s), and the general crawl-delay lines conflict with each other. Sitemaps are published (`sitemap-courses.xml` and others).

> robots.txt is a courtesy signal to crawlers. It is **not** a licence to copy or republish content. Being allowed to crawl a page does not mean you may republish what is on it.

**Terms of service.** The footer links to `terms.php`, but the page could not be retrieved. The header links "Terms & Condition" and "Disclaimer" point to `#` placeholders. There is no DMCA page, no API, no RSS or data feed, and no published licence. The About page does not claim any partnership with Udemy.

**Second-order rights issue.** Even with CourseFolder's permission, most of what it shows is not CourseFolder's to license. Course titles are facts, but descriptions, thumbnails and instructor material belong to the instructors or Udemy. CourseFolder's own contribution is the coupon list and its availability checks.

**Conclusion (as of 2026-12-15).** Collecting from CourseFolder automatically and republishing it is **not authorized** at this date. The system records it as `pending_permission`. The database will refuse `sync_enabled = true` until its status is `authorized` and an authorization basis is recorded (constraint `sources_enabled_requires_authorization`).

### 4.2.1 Update — 2026-12-16: permission granted, scoped

`sources.access_status` is now `authorized`; `authorization_basis` on the live row reads:

> Email attributed to CourseFolder Support (support@coursefolder.net), reported by the operator on 2026-12-16 (received at the operator's personal mailbox; original not verified by the developer). It permits automated access to publicly available pages for data collection, subject to CourseFolder terms of service, rate limits and data-protection requirements, and asks that activity not disrupt the platform. Scope kept narrow: facts and links only (title, canonical URL, category, listed price, coupon code and expiry), each linking back to the original source; no copied descriptions; images hotlinked or omitted. It does not explicitly address commercial republication, so confirm with CourseFolder if the site monetises. Conservative limits: 5 s between requests, 300 requests per run. Stop on 403/429 or any removal of permission.

**Two gaps worth closing before going live** (both acknowledged in the basis text itself, not new findings):
1. `authorization_evidence` is currently `null` — the email itself isn't stored anywhere retrievable. Save it (PDF or e-mail export) and put its location in `sources.authorization_evidence`.
2. The permission doesn't explicitly cover **commercial republication**. If CourseDeal monetises (affiliate links, etc.), confirm that with CourseFolder before relying on this basis commercially.

`sync_enabled` stays `false` pending a supervised test run (fixtures + a small capped live run against a local database) and explicit review — the adapter being authorized in the database is not the same as it being switched on.

### Permission request (template)

Send to the support e-mail listed on coursefolder.net:

> Subject: Request for permission to list CourseFolder coupons on CourseDeal
>
> Hello,
>
> I'm building CourseDeal, a course discovery site. I would like to show course titles, categories, coupon expiry dates and a link back to your course pages, credited to CourseFolder.
>
> Could you tell me whether you permit this? If so:
> 1. Do you have a feed or API you would prefer we use instead of crawling?
> 2. What request rate is acceptable?
> 3. Which fields may we display, and how should CourseFolder be credited?
>
> We would not copy course descriptions or images, and we would link to your pages rather than deep-linking coupon codes.
>
> Thank you,
> [name, site URL, contact]

Store the reply (PDF or e-mail export) and put its location in `sources.authorization_evidence`.

## 4.3 Udemy

- **Affiliate API:** a widely used client library notes that access was discontinued on 1 January 2025. Treat this as closed unless Udemy's partner portal says otherwise.
- **Affiliate programme:** still listed by Udemy, with its own terms and restricted promotional methods (for example, no bidding on Udemy trademarks). If you join, ask the affiliate network whether a product or deep-link feed is available. That would be the authorized way to get list prices and canonical URLs.
- **Scraping Udemy pages** is out of scope. Udemy's terms prohibit circumventing its policies, and prices vary by country, time and logged-in state, so scraped prices are unreliable anyway.

## 4.4 What this means for price monitoring

The spec requires never inventing a price and keeping advertised prices separate from verified ones. Without an authorized Udemy feed, **nothing can be independently verified**, so the MVP has to be honest about that:

| Shown on card | Comes from | Label |
|---|---|---|
| List price | Instructor submission or authorized feed | "List price (reported by …)" |
| Advertised price / coupon | Instructor submission (with mandatory expiry) | "Advertised by the instructor, not verified" + expiry |
| Verified current price | Only an authorized feed with `verified_at` + `verification_method` | "Verified on <date>" |

The schema enforces the rules: a `verified` row must carry `verified_at` and `verification_method`, coupons must have an expiry, and the `course_cards` view hides expired coupons.

## 4.5 Customer request system: compliance notes

- **Fulfilment:** a request must end in an official route. Either the customer enrols themselves using the official link and coupon, or a purchase is made through Udemy's own gifting or business channels. Never share account logins, never resell licences, and never "buy once, give to many."
- **Personal data:** e-mail and Facebook profile URL are personal data. Collect consent with a versioned privacy notice (`customers.consent_version`), keep the Facebook field optional, and support deletion on request. If you operate from Tunisia, check whether processing must be declared to the national personal-data authority (INPDP). If EU residents use the site, GDPR applies too. This is general information, not legal advice.
- **Spam:** the form posts to a server route that checks a captcha (Cloudflare Turnstile has a free tier) and rate-limits before writing with the service role. Anonymous users cannot insert directly (RLS).

## 4.6 Hosting terms that affect "free tier"

- **Vercel Hobby** is restricted to personal, non-commercial use. A marketplace that earns money (affiliate commissions, paid services) needs Vercel Pro. **Cloudflare Workers/Pages** (Next.js via OpenNext) is the free-tier default in this plan.
- **Supabase Free** pauses a project after about a week of low activity and allows two active projects. The daily sync workflow also keeps the project active.
