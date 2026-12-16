"""Instructor submissions adapter: reads admin-approved rows from `instructor_submissions`.

Authorized by construction: instructors submit their own courses through the public form and
attest ownership under the submission terms (see `sources.authorization_basis` for this row).
An admin has already reviewed and approved each row before this adapter ever sees it -- it only
turns `status = 'approved'` submissions into catalogue entries; it never touches review status.

Unlike every other adapter, the "source" here is a table in the same Postgres database, not an
external site or file -- so this adapter opens its own short-lived, read-only connection (using
`settings.database_url`, the same one Repository uses) rather than going through an HTTP client.
The actual write path is unchanged: the pipeline still upserts each yielded `RawListing` through
`Repository.upsert_listing()` exactly like any other source.

Every approved submission is read on every run (not just new ones) -- cheap, since it's a single
indexed query, not a rate-limited external fetch -- so `is_full_snapshot` is True: a submission
that stops being approved (rejected, or the row removed) correctly makes its course unavailable
on the next run, the same as a course disappearing from any other full-snapshot source.

Fields not collected by the submission form (instructor name, category, rating, image) are left
empty rather than guessed. `instructors` is deliberately left empty too: we only have the
submitter's *email*, which is not a published instructor name.
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import datetime
from typing import Any, ClassVar
from urllib.parse import urlsplit

import psycopg
from psycopg.rows import dict_row

from ..config import Settings
from ..models import PriceObservation, RawListing
from .base import RejectedItem, SourceRecord


class InstructorSubmissionsAdapter:
    key: ClassVar[str] = "instructor_submissions"
    can_report_verified_prices: ClassVar[bool] = False
    is_full_snapshot: ClassVar[bool] = True

    def __init__(self, source: SourceRecord, settings: Settings | None = None, **_: object) -> None:
        if settings is None:
            raise ValueError("instructor_submissions needs Settings (database_url) to read from")
        self._source = source
        self._database_url = settings.database_url

    @property
    def requests_made(self) -> int:
        return 0  # no HTTP requests; this adapter only queries Postgres

    def listings(self) -> Iterator[RawListing | RejectedItem]:
        with psycopg.connect(self._database_url, row_factory=dict_row) as conn:
            rows = conn.execute(
                """select id::text, instructor_email, course_url, title, list_price, currency,
                          advertised_price, coupon_code, coupon_expires_at
                     from instructor_submissions
                    where status = 'approved'
                    order by created_at"""
            ).fetchall()
        for row in rows:
            try:
                yield _row_to_listing(row)
            except ValueError as exc:
                yield RejectedItem(ref=row["id"], reason=str(exc)[:300])


def _row_to_listing(row: dict[str, Any]) -> RawListing:
    course_url = row["course_url"]
    platform = _platform_from_url(course_url)
    currency = row.get("currency")

    prices: list[PriceObservation] = []
    if row.get("list_price") is not None:
        prices.append(
            PriceObservation(
                kind="list", amount=row["list_price"], currency=_need_currency(currency),
            )
        )
    if row.get("advertised_price") is not None:
        expires = row.get("coupon_expires_at")
        prices.append(
            PriceObservation(
                kind="advertised",
                amount=row["advertised_price"],
                currency=_need_currency(currency),
                coupon_code=row.get("coupon_code"),
                coupon_expires_at=_as_aware(expires),
            )
        )

    return RawListing(
        source_course_ref=row["id"],
        source_url=course_url,
        course_url=course_url,
        platform=platform,
        title=row["title"],
        instructors=[],  # only the submitter's email is known, not a published instructor name
        prices=prices,
    )


def _platform_from_url(url: str) -> str:
    host = (urlsplit(url).hostname or "").lower()
    if host == "udemy.com" or host.endswith(".udemy.com"):
        return "udemy"
    raise ValueError(f"could not infer a supported platform from course_url {url!r}")


def _need_currency(currency: Any) -> str:
    if not currency:
        raise ValueError("currency is required when a price is given")
    return str(currency).upper()


def _as_aware(value: Any) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value
    return datetime.fromisoformat(str(value))
