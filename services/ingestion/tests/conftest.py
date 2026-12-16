"""Test fixtures.

Unit tests need nothing. Integration tests need a Postgres server where the test user can create
databases and roles: set TEST_DATABASE_URL (e.g. postgres://postgres:postgres@localhost:5432/postgres).
Without it they are skipped. The real migrations and seed are applied to a scratch database.
"""

from __future__ import annotations

import csv
import os
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import psycopg
import pytest
from psycopg.conninfo import make_conninfo

from coursedeal_ingest.adapters.base import SourceRecord
from coursedeal_ingest.adapters.manual_import import ManualImportAdapter
from coursedeal_ingest.pipeline import RunResult, run_source
from coursedeal_ingest.repository import Repository

REPO_ROOT = Path(__file__).resolve().parents[3]
TEST_DB = "coursedeal_ingest_test"

CSV_FIELDS = [
    "course_url", "title", "platform", "platform_course_id", "source_course_ref", "summary",
    "instructors", "language", "category", "rating", "rating_count", "image_url",
    "image_license", "list_price", "currency", "advertised_price", "coupon_code",
    "coupon_expires_at",
]


def _admin_url() -> str | None:
    return os.environ.get("TEST_DATABASE_URL")


@pytest.fixture(scope="session")
def test_db_url() -> Iterator[str]:
    admin = _admin_url()
    if not admin:
        pytest.skip("TEST_DATABASE_URL not set; skipping Postgres integration tests")
    with psycopg.connect(admin, autocommit=True) as conn:
        conn.execute(f"drop database if exists {TEST_DB}")
        conn.execute(f"create database {TEST_DB}")
    url = make_conninfo(admin, dbname=TEST_DB)
    with psycopg.connect(url, autocommit=True) as conn:
        sql_files = [REPO_ROOT / "supabase/tests/supabase_stubs.sql"]
        sql_files += sorted((REPO_ROOT / "supabase/migrations").glob("*.sql"))
        sql_files.append(REPO_ROOT / "supabase/seed.sql")
        for path in sql_files:
            conn.execute(path.read_text(encoding="utf-8"))  # type: ignore[arg-type]
    yield url
    with psycopg.connect(admin, autocommit=True) as conn:
        conn.execute(f"drop database if exists {TEST_DB} with (force)")


@pytest.fixture
def repo(test_db_url: str) -> Iterator[Repository]:
    r = Repository.connect(test_db_url)
    r.conn.execute(
        """truncate price_history, course_listings, course_requests, courses,
                    synchronization_logs, instructor_submissions, contact_messages
                    restart identity cascade"""
    )
    r.conn.execute("delete from source_category_map")
    r.conn.execute("update sources set sync_enabled = (slug = 'instructor-submissions')")
    yield r
    r.close()


def write_csv(path: Path, rows: list[dict[str, Any]]) -> Path:
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=CSV_FIELDS)
        writer.writeheader()
        for row in rows:
            writer.writerow(row)
    return path


def course_row(n: int = 1, **overrides: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "course_url": f"https://www.udemy.com/course/sql-basics-{n}/",
        "title": f"SQL Basics {n}",
        "instructors": "Jane Doe",
        "language": "en",
        "category": "Development",
        "list_price": "49.99",
        "currency": "USD",
    }
    row.update(overrides)
    return row


@pytest.fixture
def run_import(repo: Repository, tmp_path: Path) -> Any:
    counter = {"n": 0}

    def _run(
        rows: list[dict[str, Any]],
        *,
        slug: str = "manual-import",
        full_snapshot: bool = False,
        trigger: str = "cli",
    ) -> RunResult:
        counter["n"] += 1
        path = write_csv(tmp_path / f"import-{counter['n']}.csv", rows)
        source: SourceRecord = repo.get_source(slug)
        adapter = ManualImportAdapter(source, None, file=path, full_snapshot=full_snapshot)
        return run_source(repo, source, adapter, trigger=trigger)

    return _run
