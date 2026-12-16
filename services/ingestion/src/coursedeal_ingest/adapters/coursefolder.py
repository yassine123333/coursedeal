"""CourseFolder adapter.

Authorized 2026-12-16, scoped (see `sources.authorization_basis` and
docs/04-source-permission-assessment.md §4.2.1): facts and links only, 5 s between requests,
300 requests per run, stop on 403/429/CAPTCHA or any anti-bot page -- never bypass.
`sync_enabled` stays `false` until a supervised test run has been reviewed.

Findings backing this implementation are in docs/sources/coursefolder-findings.md:
  * A category listing page (`/category/<Slug>[/<page>]`) lists up to 30 course cards. Each
    card's own price ("FREE") and category tags are the only things usable directly from the
    listing -- the coupon code, expiry and rating all require following the card's link to its
    CourseFolder detail page. The listing's sidebar also doubles as the category/subcategory
    directory, so no separate taxonomy request is needed.
  * A course detail page embeds a `schema.org` `Course` JSON-LD block with the real Udemy URL
    (including `?couponCode=...`), the coupon's price/currency/`priceValidUntil`, and a rating.
    CourseFolder never shows Udemy's regular price -- this adapter only ever reports
    `advertised` prices, never `list`.
  * `priceValidUntil` is a bare date with no time of day; it's treated as midnight UTC on that
    date, deliberately the earliest the coupon could expire rather than a guessed later cutoff.
  * The description present in that same JSON-LD block is deliberately never read: rule 3 (no
    copied descriptions) and the second-order rights issue in docs/04 §4.2 both rule it out.
    The "instructor" name CourseFolder exposes is a literal placeholder ("Udemy Instructor") on
    every course checked, not a real name, so `instructors` is left empty rather than storing it.

A run only ever crawls a request-budget-limited slice of the catalogue (one detail-page fetch
per course, and the catalogue is in the thousands) -- it can never certify "nothing else
exists", so `is_full_snapshot` is always `False`. Nothing from a CourseFolder run ever marks a
course unavailable.
"""

from __future__ import annotations

import json
import logging
import re
from collections.abc import Iterator
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any, ClassVar
from urllib.parse import parse_qs, urlsplit

from selectolax.lexbor import LexborHTMLParser

from ..config import Settings
from ..errors import IngestError, SourceNotAuthorized
from ..http import PoliteClient, RequestBudgetExceeded
from ..models import PriceObservation, RawListing
from .base import RejectedItem, SourceRecord

log = logging.getLogger(__name__)

BASE_URL = "https://coursefolder.net"

# Discovered from category-page sidebars (docs/sources/coursefolder-findings.md). A run rotates
# through these in order and stops early once the request budget is spent -- this list is a
# crawl order, not a claim of completeness.
DEFAULT_CATEGORY_SLUGS: tuple[str, ...] = (
    "Development", "Web-Development", "Programming-Languages", "Game-Development",
    "Software-Engineering", "Data-Science",
    "Business", "Finance-and-Accounting", "IT-and-Software", "Office-Productivity",
    "Personal-Development", "Design", "Marketing", "Lifestyle", "Photography-Video",
    "Health", "Music", "Teaching-and-Academics",
)

# Bounds crawl depth per category; the request budget (sources.max_requests_per_run) is the
# real limit in practice, this just avoids looping forever if a category has an unusual amount
# of pagination.
MAX_PAGES_PER_CATEGORY = 3

_JSON_LD_RE = re.compile(r'<script type="application/ld\+json">(.*?)</script>', re.S)
_COURSE_ID_RE = re.compile(r"courseId=(\d+)")
_ANTI_BOT_MARKERS = (
    "captcha", "cf-chl", "checking your browser", "attention required",
    "access denied", "are you a robot", "cloudflare ray id", "just a moment",
)


class AntiBotPageDetected(IngestError):
    """A response looked like a CAPTCHA/anti-bot challenge rather than real content."""


class CourseFolderAdapter:
    key: ClassVar[str] = "coursefolder"
    can_report_verified_prices: ClassVar[bool] = False
    is_full_snapshot: ClassVar[bool] = False

    def __init__(
        self,
        source: SourceRecord,
        settings: Settings | None = None,
        *,
        category_slugs: tuple[str, ...] | None = None,
        max_requests_override: int | None = None,
        client: PoliteClient | None = None,
    ) -> None:
        if source.access_status != "authorized" or not source.sync_enabled:
            raise SourceNotAuthorized(
                "CourseFolder is not enabled for sync "
                f"(access_status={source.access_status!r}, sync_enabled={source.sync_enabled})."
            )
        self._source = source
        self._category_slugs = category_slugs or DEFAULT_CATEGORY_SLUGS
        user_agent = settings.ingest_user_agent if settings else "CourseDealBot/0.2"
        self._client = client or PoliteClient(
            user_agent=user_agent,
            min_interval_s=source.min_request_interval_ms / 1000,
            max_requests=max_requests_override or source.max_requests_per_run,
        )
        self._owns_client = client is None

    @property
    def requests_made(self) -> int:
        return self._client.requests_made

    def listings(self) -> Iterator[RawListing | RejectedItem]:
        try:
            for category_slug in self._category_slugs:
                yield from self._crawl_category(category_slug)
        finally:
            if self._owns_client:
                self._client.close()

    # -- crawling -------------------------------------------------------------------------
    def _crawl_category(self, category_slug: str) -> Iterator[RawListing | RejectedItem]:
        for page in range(1, MAX_PAGES_PER_CATEGORY + 1):
            url = f"{BASE_URL}/category/{category_slug}" + (f"/{page}" if page > 1 else "")
            try:
                response = self._client.get(url)
            except RequestBudgetExceeded:
                return
            _check_not_anti_bot(response.text, url)
            cards = _parse_listing_cards(response.text)
            if not cards:
                return  # no more pages in this category
            for card_url, category_label in cards:
                try:
                    detail = self._client.get(card_url)
                except RequestBudgetExceeded:
                    return
                _check_not_anti_bot(detail.text, card_url)
                try:
                    yield _parse_course_detail(detail.text, card_url, category_label)
                except (ValueError, KeyError) as exc:
                    yield RejectedItem(ref=card_url, reason=str(exc)[:300])


def _check_not_anti_bot(html: str, url: str) -> None:
    lowered = html.lower()
    if len(html) < 500 or any(marker in lowered for marker in _ANTI_BOT_MARKERS):
        raise AntiBotPageDetected(
            f"response from {url} looks like a CAPTCHA/anti-bot page, not real content; stopping"
        )


def _parse_listing_cards(html: str) -> list[tuple[str, str]]:
    """Each card's detail-page URL plus its most specific category tag text."""
    tree = LexborHTMLParser(html)
    cards: list[tuple[str, str]] = []
    for card in tree.css(".edu-course"):
        title_link = card.css_first("h6.title a")
        href = title_link.attributes.get("href") if title_link else None
        if not href:
            continue
        labels = []
        for a in card.css('a[href*="/category/"]'):
            text = (a.text() or "").strip()
            if text and text != "-":
                labels.append(text)
        category_label = labels[-1] if labels else ""
        cards.append((href, category_label))
    return cards


def _find_json_ld(html: str, type_name: str) -> dict[str, Any] | None:
    for match in _JSON_LD_RE.finditer(html):
        try:
            data = json.loads(match.group(1))
        except json.JSONDecodeError:
            continue
        if isinstance(data, dict) and data.get("@type") == type_name:
            return data
    return None


def _find_image(html: str) -> tuple[str | None, str | None]:
    video = _find_json_ld(html, "VideoObject")
    thumbnail = video.get("thumbnailUrl") if video else None
    if not thumbnail:
        return None, None
    return (
        str(thumbnail),
        "Hotlinked from Udemy's own CDN; not rehosted by CourseFolder or CourseDeal.",
    )


def _find_udemy_course_id(html: str) -> str | None:
    match = _COURSE_ID_RE.search(html)
    return match.group(1) if match else None


def _parse_date_as_utc_midnight(date_str: str) -> datetime:
    try:
        parsed = datetime.fromisoformat(date_str)
    except ValueError as exc:
        raise ValueError(f"unparseable priceValidUntil {date_str!r}") from exc
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


def _parse_course_detail(html: str, detail_url: str, category_label: str) -> RawListing:
    course = _find_json_ld(html, "Course")
    if course is None:
        raise ValueError("no schema.org Course block found on the detail page")

    offers = course.get("offers")
    if not isinstance(offers, dict):
        raise ValueError("Course block has no offers")
    course_url = offers.get("url")
    price = offers.get("price")
    currency = offers.get("priceCurrency")
    expires_raw = offers.get("priceValidUntil")
    if not (course_url and price is not None and currency and expires_raw):
        raise ValueError("offers block is missing url/price/priceCurrency/priceValidUntil")

    host = (urlsplit(str(course_url)).hostname or "").lower()
    if not (host == "udemy.com" or host.endswith(".udemy.com")):
        raise ValueError(f"unexpected course platform host {host!r}; only udemy.com is supported")

    title = course.get("name")
    if not title:
        raise ValueError("Course block has no name")

    coupon_code = parse_qs(urlsplit(str(course_url)).query).get("couponCode", [None])[0]
    expires_at = _parse_date_as_utc_midnight(str(expires_raw))

    rating_block = course.get("aggregateRating") or {}
    rating = rating_block.get("ratingValue")
    rating_count = rating_block.get("reviewCount")

    image_url, image_license = _find_image(html)

    prices = [
        PriceObservation(
            kind="advertised",
            amount=Decimal(str(price)),
            currency=str(currency).upper(),
            coupon_code=coupon_code,
            coupon_expires_at=expires_at,
        )
    ]

    return RawListing(
        source_course_ref=urlsplit(detail_url).path.strip("/") or detail_url,
        source_url=detail_url,
        course_url=str(course_url),
        platform="udemy",
        platform_course_id=_find_udemy_course_id(html),
        title=str(title),
        instructors=[],
        source_category=category_label or None,
        rating=Decimal(str(rating)) if rating is not None else None,
        rating_count=int(rating_count) if rating_count is not None else None,
        image_url=image_url,
        image_license=image_license,
        prices=prices,
    )
