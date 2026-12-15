"""Manual import from a CSV or JSON file written by the site operator.

Authorized by construction: the operator curates the file themselves. Keep to facts
(title, instructor names, links, prices) and text you wrote; do not paste course
descriptions copied from other sites.

CSV columns (header row required; empty cells are ignored):
  course_url*            https URL of the course on its platform
  title*
  platform               e.g. udemy; inferred as "udemy" for udemy.com URLs
  platform_course_id, source_course_ref, source_url, summary
  instructors            names separated by ";"
  language               e.g. en, fr, ar, es-MX
  category               label; mapped to a canonical category
  rating (0-5), rating_count
  image_url + image_license   (an image is kept only with a stated licence)
  list_price + currency  regular price
  advertised_price + coupon_code + coupon_expires_at (ISO 8601 with timezone, e.g.
                         2026-12-31T23:59:00+00:00); expiry is mandatory for an advertised price

JSON: a list of objects with the same keys (instructors may be a list; "prices" may be a list
of price objects instead of the flat price columns).
"""

from __future__ import annotations

import csv
import json
from collections.abc import Iterator
from datetime import datetime
from pathlib import Path
from typing import Any, ClassVar
from urllib.parse import urlsplit

from pydantic import ValidationError

from ..config import Settings
from ..models import PriceObservation, RawListing
from .base import RejectedItem, SourceRecord


class ManualImportAdapter:
    key: ClassVar[str] = "manual_import"
    can_report_verified_prices: ClassVar[bool] = False

    def __init__(
        self,
        source: SourceRecord,
        settings: Settings | None = None,
        *,
        file: str | Path,
        full_snapshot: bool = False,
    ) -> None:
        self._source = source
        self._file = Path(file)
        self.is_full_snapshot = full_snapshot

    @property
    def requests_made(self) -> int:
        return 0

    def listings(self) -> Iterator[RawListing | RejectedItem]:
        for index, row in enumerate(self._read_rows(), start=1):
            ref = str(row.get("source_course_ref") or row.get("course_url") or f"row {index}")
            try:
                yield self._row_to_listing(row)
            except (ValidationError, ValueError, KeyError) as exc:
                yield RejectedItem(ref=ref, reason=_short_error(exc))

    # -- parsing ------------------------------------------------------------------------
    def _read_rows(self) -> Iterator[dict[str, Any]]:
        suffix = self._file.suffix.lower()
        if suffix == ".csv":
            with self._file.open(newline="", encoding="utf-8-sig") as handle:
                for row in csv.DictReader(handle):
                    yield {k.strip(): (v.strip() if v and v.strip() else None)
                           for k, v in row.items() if k}
        elif suffix == ".json":
            data = json.loads(self._file.read_text(encoding="utf-8"))
            if not isinstance(data, list):
                raise ValueError("JSON import must be a list of course objects")
            for item in data:
                yield item if isinstance(item, dict) else {}
        else:
            raise ValueError(f"unsupported file type {suffix!r}; use .csv or .json")

    def _row_to_listing(self, row: dict[str, Any]) -> RawListing:
        course_url = _require(row, "course_url")
        platform = row.get("platform") or _platform_from_url(course_url)
        instructors = row.get("instructors") or []
        if isinstance(instructors, str):
            instructors = instructors.split(";")
        prices = [PriceObservation(**p) for p in row.get("prices", [])]
        prices += _flat_prices(row)
        return RawListing(
            source_course_ref=str(row.get("source_course_ref") or course_url),
            source_url=row.get("source_url") or course_url,
            course_url=course_url,
            platform=platform,
            platform_course_id=_opt_str(row.get("platform_course_id")),
            title=_require(row, "title"),
            summary=row.get("summary"),
            instructors=list(instructors),
            language=row.get("language"),
            source_category=row.get("category") or row.get("source_category"),
            rating=row.get("rating"),
            rating_count=row.get("rating_count"),
            image_url=row.get("image_url"),
            image_license=row.get("image_license"),
            prices=prices,
        )


def _flat_prices(row: dict[str, Any]) -> list[PriceObservation]:
    out: list[PriceObservation] = []
    currency = row.get("currency")
    if row.get("list_price") is not None:
        out.append(
            PriceObservation(kind="list", amount=row["list_price"], currency=_need(currency))
        )
    if row.get("advertised_price") is not None:
        expires = row.get("coupon_expires_at")
        out.append(
            PriceObservation(
                kind="advertised",
                amount=row["advertised_price"],
                currency=_need(currency),
                coupon_code=row.get("coupon_code"),
                coupon_expires_at=datetime.fromisoformat(expires) if expires else None,
            )
        )
    return out


def _need(currency: Any) -> str:
    if not currency:
        raise ValueError("currency is required when a price is given")
    return str(currency).upper()


def _require(row: dict[str, Any], key: str) -> str:
    value = row.get(key)
    if not value:
        raise ValueError(f"{key} is required")
    return str(value)


def _opt_str(value: Any) -> str | None:
    return None if value is None else str(value)


def _platform_from_url(url: str) -> str:
    host = (urlsplit(url).hostname or "").lower()
    if host == "udemy.com" or host.endswith(".udemy.com"):
        return "udemy"
    raise ValueError("platform is required (could not infer it from course_url)")


def _short_error(exc: Exception) -> str:
    if isinstance(exc, ValidationError):
        return "; ".join(
            f"{'.'.join(str(p) for p in e['loc']) or 'row'}: {e['msg']}" for e in exc.errors()
        )[:500]
    return str(exc)[:500]
