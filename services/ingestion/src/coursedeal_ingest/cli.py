"""Command line: `python -m coursedeal_ingest <command>`.

  sources                                   list sources and their authorization status
  validate --file courses.csv               check an import file without touching the database
  sync --source SLUG [--file F] [...]       run one source
  sync --all-scheduled                      run every authorized + sync_enabled source
  sweep-coupons [--since-hours N]           report coupons that expired in the last N hours

Exit codes: 0 ok, 1 partial/failed run, 2 refused (not authorized / already running / bad input).

Coupons are never "expired" by writing to price_history (it is append-only); the public
course_cards view already excludes any coupon whose coupon_expires_at has passed. sweep-coupons
is a read-only monitoring step for the nightly job: it reports how many coupons just expired so
that is visible in the Action logs, it changes nothing in the database.
"""

from __future__ import annotations

import argparse
import logging
import sys
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from pydantic import ValidationError

from .adapters import REGISTRY, build_adapter
from .adapters.base import RejectedItem, SourceRecord
from .adapters.manual_import import ManualImportAdapter
from .config import Settings
from .errors import IngestError
from .log import configure_logging
from .pipeline import run_source
from .repository import Repository

log = logging.getLogger("coursedeal_ingest.cli")


def main(argv: Sequence[str] | None = None) -> int:
    parser = _parser()
    args = parser.parse_args(argv)
    if args.command == "validate":
        return _validate(args.file)
    try:
        settings = Settings()  # type: ignore[call-arg,unused-ignore]
    except ValidationError as exc:
        print(f"configuration error: {exc}", file=sys.stderr)  # noqa: T201
        return 2
    configure_logging(settings.ingest_log_level)
    repo = Repository.connect(settings.database_url)
    try:
        if args.command == "sources":
            return _sources(repo)
        if args.command == "sync":
            return _sync(repo, settings, args)
        if args.command == "sweep-coupons":
            return _sweep_coupons(repo, args.since_hours)
    except IngestError as exc:
        log.error("refused", extra={"reason": str(exc)})
        print(f"refused: {exc}", file=sys.stderr)  # noqa: T201
        return 2
    finally:
        repo.close()
    return 2


def _parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="coursedeal-ingest")
    sub = p.add_subparsers(dest="command", required=True)
    sub.add_parser("sources", help="list sources")
    v = sub.add_parser("validate", help="validate an import file offline")
    v.add_argument("--file", required=True, type=Path)
    s = sub.add_parser("sync", help="run a sync")
    group = s.add_mutually_exclusive_group(required=True)
    group.add_argument("--source", help="source slug")
    group.add_argument("--all-scheduled", action="store_true")
    s.add_argument("--file", type=Path, help="input file (manual_import)")
    s.add_argument("--trigger", choices=["cli", "manual", "schedule"], default="cli")
    s.add_argument(
        "--full-snapshot",
        action="store_true",
        help="the file lists the source's entire catalogue; mark unseen courses unavailable",
    )
    s.add_argument(
        "--max-requests",
        type=int,
        default=None,
        help="override the source's configured request cap for this run only "
             "(e.g. a small supervised test run before enabling sync_enabled)",
    )
    sweep = sub.add_parser(
        "sweep-coupons", help="report coupons that expired recently (read-only, no writes)"
    )
    sweep.add_argument(
        "--since-hours",
        type=int,
        default=25,
        help="how many hours back to look (default 25h: covers a daily cron with margin)",
    )
    return p


def _validate(file: Path) -> int:
    dummy = SourceRecord("-", "validate", "validate", "https://x", "manual_import",
                         "authorized", False, 1000, 1)
    adapter = ManualImportAdapter(dummy, None, file=file)
    ok = bad = 0
    for item in adapter.listings():
        if isinstance(item, RejectedItem):
            bad += 1
            print(f"REJECTED {item.ref}: {item.reason}")  # noqa: T201
        else:
            ok += 1
    print(f"{ok} valid, {bad} rejected")  # noqa: T201
    return 0 if bad == 0 else 1


def _sources(repo: Repository) -> int:
    for s in repo.list_sources():
        flag = "sync ON " if s.sync_enabled else "sync off"
        print(f"{s.slug:26} {s.access_status:20} {flag}  adapter={s.adapter_key}")  # noqa: T201
    return 0


def _sync(repo: Repository, settings: Settings, args: argparse.Namespace) -> int:
    worst = 0
    if args.all_scheduled:
        targets = [s for s in repo.list_sources()
                   if s.sync_enabled and s.access_status == "authorized"]
        trigger = "schedule"
    else:
        targets = [repo.get_source(args.source)]
        trigger = args.trigger
    for source in targets:
        if source.adapter_key not in REGISTRY:
            log.warning("no adapter yet; skipping", extra={"source": source.slug})
            continue
        options: dict[str, Any] = {}
        if source.adapter_key == "manual_import":
            if not args.file:
                log.warning("manual_import needs --file; skipping", extra={"source": source.slug})
                continue
            options = {"file": args.file, "full_snapshot": args.full_snapshot}
        elif source.adapter_key == "coursefolder" and args.max_requests:
            options = {"max_requests_override": args.max_requests}
        adapter = build_adapter(source, settings, **options)
        result = run_source(repo, source, adapter, trigger=trigger, run_ref=settings.run_ref)
        if result.status != "succeeded":
            worst = max(worst, 1)
    return worst


def _sweep_coupons(repo: Repository, since_hours: int) -> int:
    until = datetime.now(UTC)
    since = until - timedelta(hours=since_hours)
    count = repo.count_expiring_coupons(since, until)
    log.info("coupons expired", extra={"since_hours": since_hours, "count": count})
    print(f"{count} coupon(s) expired in the last {since_hours}h (now hidden from course_cards)")  # noqa: T201
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
