from __future__ import annotations

from pathlib import Path

import pytest

from coursedeal_ingest.cli import main
from coursedeal_ingest.repository import Repository

from .conftest import course_row, write_csv

SAMPLE = Path(__file__).resolve().parents[1] / "examples" / "courses.sample.csv"


def test_validate_sample_file_offline(capsys: pytest.CaptureFixture[str]) -> None:
    assert main(["validate", "--file", str(SAMPLE)]) == 0
    assert "0 rejected" in capsys.readouterr().out


def test_validate_reports_bad_rows(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    path = write_csv(tmp_path / "bad.csv", [course_row(1), course_row(2, title="")])
    assert main(["validate", "--file", str(path)]) == 1
    out = capsys.readouterr().out
    assert "REJECTED" in out and "1 valid, 1 rejected" in out


def test_cli_sync_and_refusals(
    repo: Repository, test_db_url: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    monkeypatch.setenv("DATABASE_URL", test_db_url)
    path = write_csv(tmp_path / "c.csv", [course_row(1)])

    assert main(["sources"]) == 0
    assert "coursefolder" in capsys.readouterr().out

    assert main(["sync", "--source", "manual-import", "--file", str(path)]) == 0
    assert repo.conn.execute("select count(*) as n from courses").fetchone()["n"] == 1  # type: ignore[index]

    # unauthorized source: refused with exit code 2, nothing written or logged
    before = repo.conn.execute("select count(*) as n from synchronization_logs").fetchone()["n"]  # type: ignore[index]
    assert main(["sync", "--source", "coursefolder"]) == 2
    after = repo.conn.execute("select count(*) as n from synchronization_logs").fetchone()["n"]  # type: ignore[index]
    assert before == after

    assert main(["sync", "--source", "does-not-exist"]) == 2
    # scheduled run: manual-import is not enabled for schedule; instructor-submissions has no
    # adapter yet (Phase 5) so it is skipped rather than failing
    assert main(["sync", "--all-scheduled"]) == 0


def test_sweep_coupons_is_read_only_and_reports_count(
    repo: Repository, test_db_url: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    monkeypatch.setenv("DATABASE_URL", test_db_url)
    path = write_csv(tmp_path / "c.csv", [course_row(1, advertised_price="0", coupon_code="X",
                                                      coupon_expires_at="2026-12-14T00:00:00+00:00")])
    assert main(["sync", "--source", "manual-import", "--file", str(path)]) == 0
    before = repo.conn.execute("select count(*) as n from price_history").fetchone()["n"]  # type: ignore[index]

    assert main(["sweep-coupons", "--since-hours", "9999"]) == 0
    assert "1 coupon(s) expired" in capsys.readouterr().out

    after = repo.conn.execute("select count(*) as n from price_history").fetchone()["n"]  # type: ignore[index]
    assert before == after  # read-only: no row was added, changed, or removed
