"""URL canonicalisation, slugs and content hashes."""

from __future__ import annotations

import hashlib
import json
import re
import unicodedata
from urllib.parse import urlsplit, urlunsplit

from .models import RawListing

_SLUG_STRIP = re.compile(r"[^a-z0-9]+")


def canonicalize_url(url: str) -> str:
    """Lowercase scheme+host, drop query/fragment/default port/trailing slash.

    The result is what we store in courses.canonical_url, so two spellings of the same
    course URL collapse to one row. The path keeps its case (paths can be case-sensitive);
    the database also compares lower(canonical_url) as a second line of defence.
    """
    parts = urlsplit(url.strip())
    if parts.scheme.lower() != "https" or not parts.hostname:
        raise ValueError(f"only absolute https URLs are accepted: {url!r}")
    host = parts.hostname.lower()
    if parts.port not in (None, 443):
        host = f"{host}:{parts.port}"
    path = re.sub(r"/{2,}", "/", parts.path).rstrip("/")
    return urlunsplit(("https", host, path, "", ""))


def slugify(text: str, max_length: int = 80) -> str:
    ascii_text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    slug = _SLUG_STRIP.sub("-", ascii_text.lower()).strip("-")
    return slug[:max_length].strip("-") or "course"


def short_hash(value: str, length: int = 8) -> str:
    return hashlib.sha256(value.encode()).hexdigest()[:length]


def content_hash(listing: RawListing) -> str:
    """Stable hash of the descriptive fields (prices are tracked separately).

    If this is unchanged since the last run we skip the course update entirely.
    """
    payload = {
        "title": listing.title,
        "summary": listing.summary,
        "instructors": listing.instructors,
        "language": listing.language,
        "category": listing.source_category,
        "rating": str(listing.rating) if listing.rating is not None else None,
        "rating_count": listing.rating_count,
        "image_url": listing.image_url,
        "image_license": listing.image_license,
        "course_url": canonicalize_url(listing.course_url),
        "platform_course_id": listing.platform_course_id,
    }
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()
