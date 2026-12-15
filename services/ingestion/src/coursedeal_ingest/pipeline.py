"""Runs one source: authorization gate -> fetch -> upsert -> staleness -> sync log."""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Any

from .adapters.base import RejectedItem, SourceAdapter, SourceRecord
from .errors import SourceNotAuthorized
from .models import RawListing
from .repository import Repository, RunCounters

log = logging.getLogger(__name__)

MAX_ERROR_SAMPLES = 20
ABORT_MIN_ERRORS = 50  # abort if errors exceed this many AND half of the items seen


@dataclass
class RunResult:
    run_id: str
    status: str  # succeeded | partial | failed
    counters: RunCounters
    details: dict[str, Any] = field(default_factory=dict)


def check_authorized(source: SourceRecord, trigger: str) -> None:
    """The application-level gate. The database enforces the same rule independently."""
    if source.access_status != "authorized":
        raise SourceNotAuthorized(
            f"source {source.slug!r} is {source.access_status!r}, not 'authorized'; "
            "refusing to collect from it"
        )
    if trigger == "schedule" and not source.sync_enabled:
        raise SourceNotAuthorized(f"source {source.slug!r} is not enabled for scheduled sync")


def run_source(
    repo: Repository,
    source: SourceRecord,
    adapter: SourceAdapter,
    *,
    trigger: str,
    run_ref: str | None = None,
    requested_by: str | None = None,
) -> RunResult:
    check_authorized(source, trigger)
    run_id, started_at = repo.start_run(source.id, trigger, run_ref, requested_by)  # may raise
    counters = RunCounters()
    errors: list[dict[str, str]] = []
    unmapped: dict[str, int] = {}
    possible_duplicates: list[dict[str, str]] = []
    status = "failed"
    error_summary: str | None = None
    log.info("sync started", extra={"source": source.slug, "run_id": run_id, "trigger": trigger})

    def record_error(ref: str, reason: str) -> None:
        counters.error_count += 1
        if len(errors) < MAX_ERROR_SAMPLES:
            errors.append({"ref": ref, "error": reason})
        log.warning("item rejected", extra={"source": source.slug, "ref": ref, "reason": reason})

    try:
        for item in adapter.listings():
            counters.items_seen += 1
            if isinstance(item, RejectedItem):
                record_error(item.ref, item.reason)
            else:
                _process(repo, source, adapter, item, run_id, counters, record_error,
                         unmapped, possible_duplicates)
            if (
                counters.error_count > ABORT_MIN_ERRORS
                and counters.error_count > counters.items_seen / 2
            ):
                raise RuntimeError(
                    f"aborting: {counters.error_count} errors in {counters.items_seen} items"
                )
        status = "succeeded" if counters.error_count == 0 else "partial"
        # Only a complete, error-free snapshot may declare unseen courses unavailable.
        if status == "succeeded" and adapter.is_full_snapshot:
            _, courses_marked = repo.mark_stale(source.id, started_at)
            counters.items_unavailable = courses_marked
    except Exception as exc:  # noqa: BLE001 - recorded in the sync log, then re-raised below
        status = "failed"
        error_summary = f"{type(exc).__name__}: {exc}"[:1000]
        log.exception("sync failed", extra={"source": source.slug, "run_id": run_id})
        raise
    finally:
        counters.requests_made = adapter.requests_made
        if status == "partial" and error_summary is None:
            error_summary = f"{counters.error_count} item(s) rejected; see details.errors"
        details: dict[str, Any] = {"errors": errors}
        if unmapped:
            details["unmapped_categories"] = unmapped
        if possible_duplicates:
            details["possible_duplicates"] = possible_duplicates[:MAX_ERROR_SAMPLES]
        repo.finish_run(run_id, status, counters, error_summary, details)
        log.info(
            "sync finished",
            extra={"source": source.slug, "run_id": run_id, "status": status,
                   **counters.__dict__},
        )
    return RunResult(run_id=run_id, status=status, counters=counters, details=details)


def _process(
    repo: Repository,
    source: SourceRecord,
    adapter: SourceAdapter,
    item: RawListing,
    run_id: str,
    counters: RunCounters,
    record_error: Any,
    unmapped: dict[str, int],
    possible_duplicates: list[dict[str, str]],
) -> None:
    if not adapter.can_report_verified_prices and any(p.kind == "verified" for p in item.prices):
        record_error(item.source_course_ref, "this source may not report verified prices")
        return
    try:
        outcome = repo.upsert_listing(source, item, run_id)
    except Exception as exc:  # noqa: BLE001 - one bad item must not sink the run
        record_error(item.source_course_ref, f"{type(exc).__name__}: {exc}"[:500])
        return
    if outcome.action == "inserted":
        counters.items_inserted += 1
    elif outcome.action == "updated":
        counters.items_updated += 1
    else:
        counters.items_unchanged += 1
    if outcome.unmapped_category:
        unmapped[outcome.unmapped_category] = unmapped.get(outcome.unmapped_category, 0) + 1
    if outcome.possible_duplicate_of:
        possible_duplicates.append(
            {"course_id": outcome.course_id, "similar_to": outcome.possible_duplicate_of}
        )
