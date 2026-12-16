"""End-to-end tests: real migrations, real Postgres, no network."""

from __future__ import annotations

import threading
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from coursedeal_ingest.adapters.coursefolder import CourseFolderAdapter
from coursedeal_ingest.adapters.instructor_submissions import InstructorSubmissionsAdapter
from coursedeal_ingest.adapters.manual_import import ManualImportAdapter
from coursedeal_ingest.config import Settings
from coursedeal_ingest.errors import SourceNotAuthorized, SyncAlreadyRunning
from coursedeal_ingest.pipeline import run_source
from coursedeal_ingest.repository import Repository

from .conftest import course_row, write_csv

FUTURE = (datetime.now(UTC) + timedelta(days=5)).isoformat()
PAST = (datetime.now(UTC) - timedelta(hours=2)).isoformat()


def one(repo: Repository, sql: str, *params: Any) -> Any:
    row = repo.conn.execute(sql, params).fetchone()
    assert row is not None
    return next(iter(row.values()))


def test_first_import_inserts_and_logs(repo: Repository, run_import: Any) -> None:
    result = run_import([course_row(1), course_row(2, category="Design")])
    assert result.status == "succeeded"
    assert (result.counters.items_seen, result.counters.items_inserted) == (2, 2)
    assert one(repo, "select count(*) from courses") == 2
    assert one(repo, "select count(*) from course_listings") == 2
    assert one(repo, "select count(*) from price_history where kind = 'list'") == 2
    # categories resolved by name against the seeded canonical categories
    assert one(repo, "select c.slug from courses co join categories c on c.id = co.category_id "
                     "where co.title = 'SQL Basics 2'") == "design"
    log = repo.conn.execute("select status, trigger, finished_at, items_inserted from synchronization_logs").fetchone()
    assert log is not None and log["status"] == "succeeded" and log["finished_at"] is not None


def test_rerun_is_idempotent_and_price_history_only_grows_on_change(repo: Repository, run_import: Any) -> None:
    run_import([course_row(1)])
    again = run_import([course_row(1)])
    assert (again.counters.items_unchanged, again.counters.items_inserted) == (1, 0)
    assert one(repo, "select count(*) from price_history") == 1

    run_import([course_row(1, list_price="39.99")])
    assert one(repo, "select count(*) from price_history") == 2  # history keeps the old price
    latest = one(repo, "select amount from price_history order by observed_at desc, id desc limit 1")
    assert float(latest) == 39.99
    assert float(one(repo, "select list_price from course_cards")) == 39.99


def test_expired_coupon_is_never_shown_as_active(repo: Repository, run_import: Any) -> None:
    run_import([course_row(1, advertised_price="0", coupon_code="FREE", coupon_expires_at=FUTURE)])
    assert one(repo, "select advertised_price from course_cards") == 0
    # time passes: the same offer, now expired, is simply no longer shown
    repo.conn.execute("update price_history set coupon_expires_at = now() - interval '1 minute' "
                      "where kind = 'advertised'")
    assert one(repo, "select advertised_price from course_cards") is None
    assert one(repo, "select verified_price from course_cards") is None  # nothing invented


def test_rows_with_expired_or_missing_expiry_are_handled(repo: Repository, run_import: Any) -> None:
    # An already-expired coupon is stored as history but never displayed; missing expiry is rejected.
    result = run_import([
        course_row(1, advertised_price="0", coupon_code="OLD", coupon_expires_at=PAST),
        course_row(2, advertised_price="0", coupon_code="NOEXP"),
    ])
    assert result.status == "partial" and result.counters.error_count == 1
    assert one(repo, "select advertised_price from course_cards where title = 'SQL Basics 1'") is None


def test_same_course_with_different_url_spelling_is_one_course(repo: Repository, run_import: Any) -> None:
    run_import([course_row(1, source_course_ref="a")])
    run_import([course_row(1, course_url="https://WWW.udemy.com/course/sql-basics-1?couponCode=X#t",
                           source_course_ref="b", title="SQL Basics 1")])
    assert one(repo, "select count(*) from courses") == 1
    assert one(repo, "select count(*) from course_listings") == 2  # two listings, one course


def test_two_sources_listing_one_course_share_it(repo: Repository, tmp_path: Path) -> None:
    for slug in ("manual-import", "instructor-submissions"):
        source = repo.get_source(slug)
        path = write_csv(tmp_path / f"{slug}.csv", [course_row(1)])
        run_source(repo, source, ManualImportAdapter(source, None, file=path), trigger="cli")
    assert one(repo, "select count(*) from courses") == 1
    assert sorted(one(repo, "select listed_by from course_cards")) == ["Instructor submissions", "Manual admin import"]


def test_full_snapshot_marks_missing_courses_unavailable_and_reactivates(repo: Repository, run_import: Any) -> None:
    run_import([course_row(1), course_row(2)])
    result = run_import([course_row(1)], full_snapshot=True)
    assert result.counters.items_unavailable == 1
    assert one(repo, "select status::text from courses where title = 'SQL Basics 2'") == "unavailable"
    assert one(repo, "select count(*) from course_cards") == 1  # hidden from the public view
    # it comes back
    run_import([course_row(1), course_row(2)], full_snapshot=True)
    assert one(repo, "select status::text from courses where title = 'SQL Basics 2'") == "active"
    assert one(repo, "select unavailable_since from courses where title = 'SQL Basics 2'") is None


def test_partial_import_never_marks_anything_unavailable(repo: Repository, run_import: Any) -> None:
    run_import([course_row(1), course_row(2)])
    result = run_import([course_row(1)], full_snapshot=False)
    assert result.counters.items_unavailable == 0
    assert one(repo, "select count(*) from courses where status = 'active'") == 2


def test_errors_make_run_partial_and_block_staleness(repo: Repository, run_import: Any) -> None:
    run_import([course_row(1), course_row(2)])
    result = run_import([course_row(1), course_row(3, title="")], full_snapshot=True)
    assert result.status == "partial"
    assert result.counters.items_unavailable == 0  # an unreliable run must not retire courses
    assert one(repo, "select count(*) from courses where status = 'active'") == 3 - 1  # 1 and 2 active
    details = one(repo, "select details from synchronization_logs order by started_at desc limit 1")
    assert details["errors"][0]["error"].startswith("title")


def test_verified_prices_are_refused_from_manual_import(repo: Repository, tmp_path: Path) -> None:
    source = repo.get_source("manual-import")
    path = tmp_path / "v.json"
    path.write_text('[{"course_url": "https://www.udemy.com/course/v/", "title": "V", "prices": ['
                    '{"kind": "verified", "amount": "9.99", "currency": "USD",'
                    ' "verified_at": "2026-12-15T00:00:00+00:00", "verification_method": "me"}]}]')
    result = run_source(repo, source, ManualImportAdapter(source, None, file=path), trigger="cli")
    assert result.status == "partial"
    assert one(repo, "select count(*) from price_history where kind = 'verified'") == 0


def test_similar_title_is_flagged_not_merged(repo: Repository, run_import: Any) -> None:
    run_import([course_row(1, title="Complete SQL Bootcamp")])
    result = run_import([course_row(2, title="Complete SQL Bootcamp!")])
    assert one(repo, "select count(*) from courses") == 2  # never auto-merged
    assert len(result.details["possible_duplicates"]) == 1


def test_category_mapping_table_and_unmapped_labels(repo: Repository, run_import: Any) -> None:
    source_id = repo.get_source("manual-import").id
    repo.conn.execute(
        "insert into source_category_map select %s, 'Web stuff', id from categories where slug = 'it-software'",
        (source_id,),
    )
    result = run_import([course_row(1, category="Web stuff"), course_row(2, category="Underwater Basket Weaving")])
    assert one(repo, "select c.slug from courses co join categories c on c.id = co.category_id "
                     "where co.title = 'SQL Basics 1'") == "it-software"
    assert result.details["unmapped_categories"] == {"Underwater Basket Weaving": 1}
    assert one(repo, "select category_id from courses where title = 'SQL Basics 2'") is None


# ---------------------------------------------------------------- authorization and concurrency
def test_unauthorized_source_is_refused_everywhere(repo: Repository, tmp_path: Path) -> None:
    # coursefolder is authorized but not sync_enabled in the seed data (see
    # docs/04-source-permission-assessment.md §4.2.1) -- override to a genuinely unauthorized
    # status here so this test doesn't depend on that real-world fact staying put.
    source = replace(repo.get_source("coursefolder"), access_status="pending_permission",
                      sync_enabled=False)
    with pytest.raises(SourceNotAuthorized):
        CourseFolderAdapter(source)
    path = write_csv(tmp_path / "x.csv", [course_row(1)])
    with pytest.raises(SourceNotAuthorized):  # even a different adapter cannot run it
        run_source(repo, source, ManualImportAdapter(source, None, file=path), trigger="cli")
    assert one(repo, "select count(*) from courses") == 0
    assert one(repo, "select count(*) from synchronization_logs") == 0


def test_coursefolder_authorized_but_sync_disabled_is_refused_for_scheduled_runs(
    repo: Repository,
) -> None:
    # Reflects the real seed state: access_status='authorized', sync_enabled=false. A manual
    # ("cli") run is gated by sync_enabled only inside CourseFolderAdapter's own constructor
    # (stricter than the generic pipeline gate, on purpose -- see the adapter's docstring).
    source = repo.get_source("coursefolder")
    assert source.access_status == "authorized"
    assert source.sync_enabled is False
    with pytest.raises(SourceNotAuthorized):
        CourseFolderAdapter(source)


def test_scheduled_trigger_requires_sync_enabled(repo: Repository, tmp_path: Path) -> None:
    source = repo.get_source("manual-import")  # authorized but not enabled for schedule
    path = write_csv(tmp_path / "x.csv", [course_row(1)])
    with pytest.raises(SourceNotAuthorized):
        run_source(repo, source, ManualImportAdapter(source, None, file=path), trigger="schedule")


def test_overlapping_runs_are_rejected(repo: Repository, run_import: Any) -> None:
    source = repo.get_source("manual-import")
    repo.start_run(source.id, "manual", None)  # a run is "in progress"
    with pytest.raises(SyncAlreadyRunning):
        run_import([course_row(1)])
    assert one(repo, "select count(*) from courses") == 0


def test_failed_run_is_logged_and_reraised(repo: Repository, tmp_path: Path) -> None:
    source = repo.get_source("manual-import")
    bad = tmp_path / "broken.txt"
    bad.write_text("nope")
    with pytest.raises(ValueError):
        run_source(repo, source, ManualImportAdapter(source, None, file=bad), trigger="cli")
    row = repo.conn.execute("select status::text, error_summary, finished_at from synchronization_logs").fetchone()
    assert row is not None and row["status"] == "failed" and "unsupported file type" in row["error_summary"]
    assert row["finished_at"] is not None
    # and the lock is released: a new run can start
    repo.start_run(source.id, "cli", None)


def test_concurrent_start_only_one_wins(repo: Repository, test_db_url: str) -> None:
    source = repo.get_source("manual-import")
    outcomes: list[str] = []

    def attempt() -> None:
        r = Repository.connect(test_db_url)
        try:
            r.start_run(source.id, "cli", None)
            outcomes.append("started")
        except SyncAlreadyRunning:
            outcomes.append("rejected")
        finally:
            r.close()

    threads = [threading.Thread(target=attempt) for _ in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(outcomes) == ["rejected", "rejected", "rejected", "started"]


def test_price_history_for_course_is_ordered_oldest_first(repo: Repository, run_import: Any) -> None:
    run_import([course_row(1, list_price="49.99")])
    run_import([course_row(1, list_price="39.99")])
    course_id = one(repo, "select id from courses")
    history = repo.price_history_for_course(str(course_id))
    assert [float(p.amount) for p in history] == [49.99, 39.99]
    assert history[0].observed_at <= history[1].observed_at
    assert all(p.source_name == "Manual admin import" for p in history)


def test_price_history_for_course_includes_expired_coupons(repo: Repository, run_import: Any) -> None:
    # Unlike course_cards, the raw history keeps everything that was ever observed.
    run_import([course_row(1, advertised_price="0", coupon_code="OLD", coupon_expires_at=PAST)])
    course_id = one(repo, "select id from courses")
    history = repo.price_history_for_course(str(course_id))
    kinds = {p.kind for p in history}
    assert "advertised" in kinds
    assert next(p for p in history if p.kind == "advertised").coupon_code == "OLD"


def test_count_expiring_coupons_only_counts_within_window(repo: Repository, run_import: Any) -> None:
    now = datetime.now(UTC)
    run_import([course_row(1, advertised_price="0", coupon_code="RECENT",
                            coupon_expires_at=(now - timedelta(hours=2)).isoformat())])
    run_import([course_row(2, advertised_price="0", coupon_code="OLDER",
                            coupon_expires_at=(now - timedelta(days=10)).isoformat())])
    run_import([course_row(3, advertised_price="0", coupon_code="FUTURE", coupon_expires_at=FUTURE)])
    assert repo.count_expiring_coupons(now - timedelta(hours=25), now) == 1
    assert repo.count_expiring_coupons(now - timedelta(days=11), now) == 2


# ---------------------------------------------------------------- instructor submissions
def _settings(test_db_url: str) -> Settings:
    return Settings(DATABASE_URL=test_db_url, _env_file=None)  # type: ignore[call-arg]


def _insert_submission(repo: Repository, **overrides: Any) -> str:
    row = {
        "instructor_email": "jane@example.com",
        "course_url": "https://www.udemy.com/course/my-course/",
        "title": "My Course",
        "status": "approved",
        "list_price": None,
        "currency": None,
        "advertised_price": None,
        "coupon_code": None,
        "coupon_expires_at": None,
    }
    row.update(overrides)
    row["reviewed_at"] = None if row["status"] == "pending" else datetime.now(UTC)
    result = repo.conn.execute(
        """insert into instructor_submissions
             (instructor_email, course_url, title, status, list_price, currency,
              advertised_price, coupon_code, coupon_expires_at, reviewed_at)
           values (%(instructor_email)s, %(course_url)s, %(title)s, %(status)s::instructor_submission_status,
                   %(list_price)s, %(currency)s, %(advertised_price)s, %(coupon_code)s, %(coupon_expires_at)s,
                   %(reviewed_at)s)
           returning id::text""",
        row,
    ).fetchone()
    assert result is not None
    return result["id"]


def test_instructor_submissions_imports_only_approved_rows(repo: Repository, test_db_url: str) -> None:
    _insert_submission(repo, status="pending", title="Still pending")
    _insert_submission(repo, status="rejected", title="Was rejected")
    _insert_submission(
        repo, status="approved", title="Approved Course",
        course_url="https://www.udemy.com/course/approved-course/",
        list_price="49.99", currency="USD",
        advertised_price="0", coupon_code="FREE100", coupon_expires_at=FUTURE,
    )
    source = repo.get_source("instructor-submissions")
    adapter = InstructorSubmissionsAdapter(source, _settings(test_db_url))
    result = run_source(repo, source, adapter, trigger="cli")
    assert result.status == "succeeded"
    assert result.counters.items_seen == 1  # only the approved row
    assert one(repo, "select count(*) from courses") == 1
    assert one(repo, "select title from courses") == "Approved Course"
    kinds = {
        r["kind"] for r in repo.conn.execute("select kind::text from price_history").fetchall()
    }
    assert kinds == {"list", "advertised"}


def test_instructor_submissions_rejects_unsupported_platform(repo: Repository, test_db_url: str) -> None:
    _insert_submission(repo, course_url="https://www.coursera.org/course/x")
    source = repo.get_source("instructor-submissions")
    adapter = InstructorSubmissionsAdapter(source, _settings(test_db_url))
    result = run_source(repo, source, adapter, trigger="cli")
    assert result.status == "partial"
    assert result.counters.error_count == 1
    assert one(repo, "select count(*) from courses") == 0


def test_instructor_submissions_is_full_snapshot_retires_unapproved_courses(
    repo: Repository, test_db_url: str,
) -> None:
    submission_id = _insert_submission(repo, title="Once Approved")
    source = repo.get_source("instructor-submissions")
    adapter = InstructorSubmissionsAdapter(source, _settings(test_db_url))
    run_source(repo, source, adapter, trigger="cli")
    assert one(repo, "select status::text from courses where title = 'Once Approved'") == "active"

    repo.conn.execute(
        "update instructor_submissions set status = 'rejected' where id = %s", (submission_id,)
    )
    adapter2 = InstructorSubmissionsAdapter(source, _settings(test_db_url))
    result = run_source(repo, source, adapter2, trigger="cli")
    assert result.counters.items_unavailable == 1
    assert one(repo, "select status::text from courses where title = 'Once Approved'") == "unavailable"
    assert one(repo, "select count(*) from course_cards") == 0  # hidden from the public view
