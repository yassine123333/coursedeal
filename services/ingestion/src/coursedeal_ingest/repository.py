"""All database access. Plain SQL through psycopg; one transaction per listing."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Literal

import psycopg
from psycopg import errors as pg_errors
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from .adapters.base import SourceRecord
from .errors import SyncAlreadyRunning, UnknownSource
from .models import PriceHistoryPoint, PriceObservation, RawListing, UpsertOutcome
from .normalize import canonicalize_url, content_hash, short_hash, slugify

DUPLICATE_TITLE_SIMILARITY = 0.9


@dataclass
class RunCounters:
    requests_made: int = 0
    items_seen: int = 0
    items_inserted: int = 0
    items_updated: int = 0
    items_unchanged: int = 0
    items_unavailable: int = 0
    error_count: int = 0


@dataclass
class Repository:
    conn: psycopg.Connection[dict[str, Any]]
    _category_cache: dict[tuple[str, str], str | None] = field(default_factory=dict)

    @classmethod
    def connect(cls, database_url: str) -> Repository:
        # autocommit: sync-log rows must be visible to other sessions immediately; item work
        # uses explicit transactions below.
        conn = psycopg.connect(database_url, autocommit=True, row_factory=dict_row)
        return cls(conn)

    def close(self) -> None:
        self.conn.close()

    # -- sources ------------------------------------------------------------------------
    def get_source(self, slug: str) -> SourceRecord:
        row = self.conn.execute(
            """select id::text, slug, name, base_url, adapter_key, access_status::text,
                      sync_enabled, min_request_interval_ms, max_requests_per_run
                 from sources where slug = %s""",
            (slug,),
        ).fetchone()
        if row is None:
            raise UnknownSource(f"no source with slug {slug!r}")
        return SourceRecord(**row)

    def list_sources(self) -> list[SourceRecord]:
        rows = self.conn.execute(
            """select id::text, slug, name, base_url, adapter_key, access_status::text,
                      sync_enabled, min_request_interval_ms, max_requests_per_run
                 from sources order by slug"""
        ).fetchall()
        return [SourceRecord(**r) for r in rows]

    # -- sync log -----------------------------------------------------------------------
    def start_run(
        self, source_id: str, trigger: str, run_ref: str | None, requested_by: str | None = None
    ) -> tuple[str, datetime]:
        try:
            row = self.conn.execute(
                """insert into synchronization_logs (source_id, trigger, run_ref, requested_by)
                   values (%s, %s::sync_trigger, %s, %s) returning id::text, started_at""",
                (source_id, trigger, run_ref, requested_by),
            ).fetchone()
        except pg_errors.UniqueViolation:
            raise SyncAlreadyRunning("another sync for this source is already running") from None
        assert row is not None
        return row["id"], row["started_at"]

    def finish_run(
        self,
        run_id: str,
        status: str,
        counters: RunCounters,
        error_summary: str | None,
        details: dict[str, Any],
    ) -> None:
        self.conn.execute(
            """update synchronization_logs
                  set status = %s::sync_status, finished_at = now(),
                      requests_made = %s, items_seen = %s, items_inserted = %s,
                      items_updated = %s, items_unchanged = %s, items_unavailable = %s,
                      error_count = %s, error_summary = %s, details = %s
                where id = %s""",
            (
                status, counters.requests_made, counters.items_seen, counters.items_inserted,
                counters.items_updated, counters.items_unchanged, counters.items_unavailable,
                counters.error_count, error_summary, Jsonb(details), run_id,
            ),
        )

    def mark_stale(self, source_id: str, run_started_at: datetime) -> tuple[int, int]:
        row = self.conn.execute(
            "select listings_marked, courses_marked from mark_stale_listings(%s, %s)",
            (source_id, run_started_at),
        ).fetchone()
        assert row is not None
        return row["listings_marked"], row["courses_marked"]

    # -- upsert -------------------------------------------------------------------------
    def upsert_listing(
        self, source: SourceRecord, listing: RawListing, run_id: str
    ) -> UpsertOutcome:
        """Insert or update one course + its listing + new price observations, atomically."""
        with self.conn.transaction():
            return self._upsert(source, listing, run_id)

    def _upsert(self, source: SourceRecord, listing: RawListing, run_id: str) -> UpsertOutcome:
        canonical = canonicalize_url(listing.course_url)
        digest = content_hash(listing)
        category_id = self._resolve_category(source.id, listing.source_category)
        label = listing.source_category
        unmapped = label if (label and not category_id) else None

        existing = self.conn.execute(
            """select id::text, course_id::text, content_hash from course_listings
                where source_id = %s and source_course_ref = %s""",
            (source.id, listing.source_course_ref),
        ).fetchone()

        possible_dup: str | None = None
        if existing:
            course_id = existing["course_id"]
            changed = existing["content_hash"] != digest
            action: Literal["inserted", "updated", "unchanged"] = (
                "updated" if changed else "unchanged"
            )
            if changed:
                self._update_course(course_id, listing, canonical, category_id)
            self.conn.execute(
                """update course_listings
                      set source_url = %s, source_category = %s, content_hash = %s,
                          is_present = true, last_seen_at = now()
                    where id = %s""",
                (listing.source_url, listing.source_category, digest, existing["id"]),
            )
        else:
            course_id_found = self._find_course(
                listing.platform, listing.platform_course_id, canonical
            )
            if course_id_found:
                # Same real course already known (e.g. listed by another source): link, don't copy.
                course_id = course_id_found
                action = "updated"
            else:
                possible_dup = self._find_similar(listing)
                course_id = self._insert_course(listing, canonical, category_id)
                action = "inserted"
            self.conn.execute(
                """insert into course_listings
                     (course_id, source_id, source_course_ref, source_url, source_category,
                      content_hash)
                   values (%s, %s, %s, %s, %s, %s)""",
                (course_id, source.id, listing.source_course_ref, listing.source_url,
                 listing.source_category, digest),
            )

        # A course we can see again is available again.
        self.conn.execute(
            """update courses set last_seen_at = now(), status = 'active', unavailable_since = null
                where id = %s""",
            (course_id,),
        )
        added = sum(
            self._add_price_if_changed(course_id, source.id, p, run_id) for p in listing.prices
        )
        return UpsertOutcome(
            action=action,
            course_id=course_id,
            prices_added=added,
            possible_duplicate_of=possible_dup,
            unmapped_category=unmapped,
        )

    # -- courses ------------------------------------------------------------------------
    def _find_course(self, platform: str, platform_id: str | None, canonical: str) -> str | None:
        if platform_id:
            row = self.conn.execute(
                "select id::text from courses where platform = %s and platform_course_id = %s",
                (platform, platform_id),
            ).fetchone()
            if row:
                return str(row["id"])
        row = self.conn.execute(
            "select id::text from courses where lower(canonical_url) = lower(%s)", (canonical,)
        ).fetchone()
        return str(row["id"]) if row else None

    def _find_similar(self, listing: RawListing) -> str | None:
        """Flag (never merge) a near-identical title with an overlapping instructor."""
        if not listing.instructors:
            return None
        row = self.conn.execute(
            """select id::text from courses
                where instructors && %s::text[]
                  and extensions.similarity(title, %s) >= %s
                order by extensions.similarity(title, %s) desc limit 1""",
            (listing.instructors, listing.title, DUPLICATE_TITLE_SIMILARITY, listing.title),
        ).fetchone()
        return str(row["id"]) if row else None

    def _unique_slug(self, title: str, canonical: str) -> str:
        base = slugify(title)
        taken = self.conn.execute("select 1 from courses where slug = %s", (base,)).fetchone()
        return f"{base}-{short_hash(canonical)}" if taken else base

    def _insert_course(
        self, listing: RawListing, canonical: str, category_id: str | None
    ) -> str:
        row = self.conn.execute(
            """insert into courses
                 (platform, platform_course_id, canonical_url, slug, title, summary, instructors,
                  language, category_id, rating, rating_count, image_url, image_license)
               values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) returning id::text""",
            (
                listing.platform, listing.platform_course_id, canonical,
                self._unique_slug(listing.title, canonical), listing.title, listing.summary,
                listing.instructors, listing.language, category_id, listing.rating,
                listing.rating_count, listing.image_url, listing.image_license,
            ),
        ).fetchone()
        assert row is not None
        return str(row["id"])

    def _update_course(
        self, course_id: str, listing: RawListing, canonical: str, category_id: str | None
    ) -> None:
        self.conn.execute(
            """update courses
                  set title = %s, summary = %s, instructors = %s, language = %s,
                      category_id = coalesce(%s, category_id), rating = %s, rating_count = %s,
                      image_url = %s, image_license = %s,
                      platform_course_id = coalesce(platform_course_id, %s)
                where id = %s""",
            (
                listing.title, listing.summary, listing.instructors, listing.language,
                category_id, listing.rating, listing.rating_count, listing.image_url,
                listing.image_license, listing.platform_course_id, course_id,
            ),
        )

    # -- categories ---------------------------------------------------------------------
    def _resolve_category(self, source_id: str, label: str | None) -> str | None:
        if not label:
            return None
        key = (source_id, label.lower())
        if key in self._category_cache:
            return self._category_cache[key]
        row = self.conn.execute(
            """select category_id::text from source_category_map
                where source_id = %s and lower(source_category) = lower(%s)""",
            (source_id, label),
        ).fetchone()
        if row is None:
            row = self.conn.execute(
                """select id::text as category_id from categories
                    where parent_id is null and (lower(name) = lower(%s) or slug = %s)""",
                (label, slugify(label)),
            ).fetchone()
        result = str(row["category_id"]) if row else None
        self._category_cache[key] = result
        return result

    # -- prices -------------------------------------------------------------------------
    def price_history_for_course(self, course_id: str) -> list[PriceHistoryPoint]:
        """Every price observation for a course, oldest first, for the course-page chart.

        Reads straight from the append-only price_history table, so this always reflects the
        full history even for kinds/coupons the public course_cards view currently hides.
        """
        rows = self.conn.execute(
            """select ph.kind, ph.amount, ph.currency, ph.coupon_code, ph.coupon_expires_at,
                      ph.verified_at, ph.observed_at, s.name as source_name
                 from price_history ph
                 join sources s on s.id = ph.source_id
                where ph.course_id = %s
                order by ph.observed_at asc, ph.id asc""",
            (course_id,),
        ).fetchall()
        return [PriceHistoryPoint(**r) for r in rows]

    def count_expiring_coupons(self, since: datetime, until: datetime) -> int:
        """How many coupons (advertised/verified) expired in a window. Read-only; the public
        course_cards view already hides any expired coupon on its own — this is only the
        number a monitoring job (CLI `sweep-coupons`, the nightly GitHub Action) reports."""
        row = self.conn.execute(
            """select count(*) as n from price_history
                where coupon_code is not null
                  and coupon_expires_at > %s and coupon_expires_at <= %s""",
            (since, until),
        ).fetchone()
        assert row is not None
        return int(row["n"])

    def _add_price_if_changed(
        self, course_id: str, source_id: str, obs: PriceObservation, run_id: str
    ) -> int:
        latest = self.conn.execute(
            """select amount, currency, coupon_code, coupon_expires_at, verified_at,
                      verification_method
                 from price_history
                where course_id = %s and kind = %s::price_kind
                  and region is not distinct from %s
                order by observed_at desc, id desc limit 1""",
            (course_id, obs.kind, obs.region),
        ).fetchone()
        if latest and (
            latest["amount"] == obs.amount
            and latest["currency"].strip() == obs.currency
            and latest["coupon_code"] == obs.coupon_code
            and latest["coupon_expires_at"] == obs.coupon_expires_at
            and latest["verified_at"] == obs.verified_at
            and latest["verification_method"] == obs.verification_method
        ):
            return 0
        self.conn.execute(
            """insert into price_history
                 (course_id, source_id, kind, amount, currency, region, coupon_code,
                  coupon_expires_at, verified_at, verification_method, sync_log_id)
               values (%s,%s,%s::price_kind,%s,%s,%s,%s,%s,%s,%s,%s)""",
            (
                course_id, source_id, obs.kind, obs.amount, obs.currency, obs.region,
                obs.coupon_code, obs.coupon_expires_at, obs.verified_at,
                obs.verification_method, run_id,
            ),
        )
        return 1
