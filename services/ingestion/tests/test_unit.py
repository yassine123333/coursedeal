"""Fast tests with no database and no network."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path

import httpx
import pytest
from pydantic import ValidationError

from coursedeal_ingest.adapters.base import RejectedItem, SourceRecord
from coursedeal_ingest.adapters.coursefolder import CourseFolderAdapter
from coursedeal_ingest.adapters.manual_import import ManualImportAdapter
from coursedeal_ingest.errors import SourceNotAuthorized
from coursedeal_ingest.http import (
    AccessDenied,
    DisallowedByRobots,
    PoliteClient,
    RequestBudgetExceeded,
)
from coursedeal_ingest.models import PriceObservation, RawListing
from coursedeal_ingest.normalize import canonicalize_url, content_hash, slugify
from coursedeal_ingest.pipeline import check_authorized


def source(**kw: object) -> SourceRecord:
    base = dict(id="s1", slug="x", name="X", base_url="https://x.example", adapter_key="manual_import",
                access_status="authorized", sync_enabled=True, min_request_interval_ms=1000,
                max_requests_per_run=10)
    base.update(kw)
    return SourceRecord(**base)  # type: ignore[arg-type]


# ---------------------------------------------------------------- normalize
@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("https://WWW.Udemy.com/course/learn-sql/", "https://www.udemy.com/course/learn-sql"),
        ("https://www.udemy.com/course/learn-sql?couponCode=ABC#top", "https://www.udemy.com/course/learn-sql"),
        ("https://www.udemy.com:443//course//learn-sql", "https://www.udemy.com/course/learn-sql"),
        ("  https://a.example/x/  ", "https://a.example/x"),
    ],
)
def test_canonicalize_url(raw: str, expected: str) -> None:
    assert canonicalize_url(raw) == expected


@pytest.mark.parametrize("bad", ["http://a.example/x", "ftp://a.example", "/relative", ""])
def test_canonicalize_rejects_non_https(bad: str) -> None:
    with pytest.raises(ValueError):
        canonicalize_url(bad)


def test_slugify() -> None:
    assert slugify("Café: Python & SQL — 2026!") == "cafe-python-sql-2026"
    assert slugify("!!!") == "course"


def test_content_hash_ignores_prices_but_not_title() -> None:
    a = RawListing(source_course_ref="1", source_url="https://s.example/1", course_url="https://u.example/c",
                   platform="udemy", title="T")
    b = a.model_copy(update={"prices": [PriceObservation(kind="list", amount=Decimal("5"), currency="USD")]})
    c = a.model_copy(update={"title": "T2"})
    assert content_hash(a) == content_hash(b)
    assert content_hash(a) != content_hash(c)


# ---------------------------------------------------------------- models
FUTURE = datetime.now(UTC) + timedelta(days=3)


def test_price_rules_mirror_database() -> None:
    with pytest.raises(ValidationError):  # verified without evidence
        PriceObservation(kind="verified", amount=Decimal("1"), currency="USD")
    with pytest.raises(ValidationError):  # coupon without expiry
        PriceObservation(kind="advertised", amount=Decimal("0"), currency="USD", coupon_code="X")
    with pytest.raises(ValidationError):  # advertised without expiry
        PriceObservation(kind="advertised", amount=Decimal("0"), currency="USD")
    with pytest.raises(ValidationError):  # list with coupon
        PriceObservation(kind="list", amount=Decimal("1"), currency="USD", coupon_code="X", coupon_expires_at=FUTURE)
    with pytest.raises(ValidationError):  # naive datetime
        PriceObservation(kind="advertised", amount=Decimal("0"), currency="USD",
                         coupon_expires_at=datetime(2030, 1, 1))
    with pytest.raises(ValidationError):  # negative
        PriceObservation(kind="list", amount=Decimal("-1"), currency="USD")
    ok = PriceObservation(kind="advertised", amount=Decimal("0"), currency="USD", coupon_code="X",
                          coupon_expires_at=FUTURE)
    assert ok.amount == 0


def test_listing_image_needs_license() -> None:
    kwargs = dict(source_course_ref="1", source_url="https://s.example/1",
                  course_url="https://u.example/c", platform="udemy", title="T",
                  image_url="https://img.example/a.png")
    with pytest.raises(ValidationError):
        RawListing(**kwargs)  # type: ignore[arg-type]
    assert RawListing(**kwargs, image_license="Provided by instructor").image_url  # type: ignore[arg-type]


def test_listing_cleans_instructors_and_rejects_http() -> None:
    listing = RawListing(source_course_ref="1", source_url="https://s.example/1",
                         course_url="https://u.example/c", platform="udemy", title="T",
                         instructors=["  Jane   Doe ", "Jane Doe", ""])
    assert listing.instructors == ["Jane Doe"]
    with pytest.raises(ValidationError):
        RawListing(source_course_ref="1", source_url="http://s.example/1",
                   course_url="https://u.example/c", platform="udemy", title="T")


# ---------------------------------------------------------------- gates
def test_check_authorized() -> None:
    check_authorized(source(), "schedule")
    check_authorized(source(sync_enabled=False), "cli")  # on-demand runs don't need sync_enabled
    with pytest.raises(SourceNotAuthorized):
        check_authorized(source(sync_enabled=False), "schedule")
    for status in ("pending_permission", "pending_review", "denied", "disabled"):
        with pytest.raises(SourceNotAuthorized):
            check_authorized(source(access_status=status), "cli")


def test_coursefolder_adapter_is_locked() -> None:
    with pytest.raises(SourceNotAuthorized):
        CourseFolderAdapter(source(adapter_key="coursefolder", access_status="pending_permission",
                                   sync_enabled=False))
    with pytest.raises(SourceNotAuthorized):  # authorized but not enabled
        CourseFolderAdapter(source(adapter_key="coursefolder", sync_enabled=False))
    adapter = CourseFolderAdapter(source(adapter_key="coursefolder"))
    with pytest.raises(NotImplementedError):  # even when permitted, parsing must be written first
        list(adapter.listings())


# ---------------------------------------------------------------- manual import parsing
def test_manual_import_csv_and_json(tmp_path: Path) -> None:
    csv_path = tmp_path / "c.csv"
    csv_path.write_text(
        "course_url,title,instructors,list_price,currency,advertised_price,coupon_code,coupon_expires_at\n"
        "https://www.udemy.com/course/a/,Course A,Jane Doe;John Roe,49.99,USD,0,FREE,2099-01-01T00:00:00+00:00\n"
        "https://www.udemy.com/course/b/,,,,,,,\n"  # missing title
        "https://other.example/c,Course C,,,,,,\n",  # platform cannot be inferred
        encoding="utf-8",
    )
    items = list(ManualImportAdapter(source(), None, file=csv_path).listings())
    good = [i for i in items if isinstance(i, RawListing)]
    bad = [i for i in items if isinstance(i, RejectedItem)]
    assert len(good) == 1 and len(bad) == 2
    assert good[0].instructors == ["Jane Doe", "John Roe"]
    assert {p.kind for p in good[0].prices} == {"list", "advertised"}

    json_path = tmp_path / "c.json"
    json_path.write_text('[{"course_url": "https://www.udemy.com/course/z/", "title": "Z",'
                         ' "instructors": ["A", "B"]}]', encoding="utf-8")
    (item,) = list(ManualImportAdapter(source(), None, file=json_path).listings())
    assert isinstance(item, RawListing) and item.instructors == ["A", "B"]


def test_manual_import_rejects_advertised_price_without_expiry(tmp_path: Path) -> None:
    path = tmp_path / "c.csv"
    path.write_text("course_url,title,advertised_price,currency\n"
                    "https://www.udemy.com/course/a/,A,0,USD\n", encoding="utf-8")
    (item,) = list(ManualImportAdapter(source(), None, file=path).listings())
    assert isinstance(item, RejectedItem) and "coupon_expires_at" in item.reason


# ---------------------------------------------------------------- polite http client
class FakeTime:
    def __init__(self) -> None:
        self.now = 0.0
        self.sleeps: list[float] = []

    def sleep(self, seconds: float) -> None:
        self.sleeps.append(seconds)
        self.now += seconds

    def clock(self) -> float:
        return self.now


def make_client(handler, t: FakeTime, *, max_requests: int = 20, interval: float = 2.0) -> PoliteClient:  # type: ignore[no-untyped-def]
    return PoliteClient(user_agent="TestBot/1.0", min_interval_s=interval, max_requests=max_requests,
                        transport=httpx.MockTransport(handler), sleep=t.sleep, clock=t.clock)


def test_http_respects_robots_and_interval() -> None:
    t = FakeTime()
    seen: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.url.path)
        assert request.headers["user-agent"] == "TestBot/1.0"
        if request.url.path == "/robots.txt":
            return httpx.Response(200, text="User-agent: *\nDisallow: /private\nCrawl-delay: 5\n")
        return httpx.Response(200, text="ok")

    with make_client(handler, t) as client:
        client.get("https://s.example/a")
        client.get("https://s.example/b")
        with pytest.raises(DisallowedByRobots):
            client.get("https://s.example/private/x")
    assert seen == ["/robots.txt", "/a", "/b"]  # robots fetched once; disallowed URL never requested
    assert all(s >= 2.0 for s in t.sleeps) and max(t.sleeps) >= 5.0  # honours Crawl-delay


def test_http_retries_then_succeeds_and_honours_retry_after() -> None:
    t = FakeTime()
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        calls["n"] += 1
        if calls["n"] == 1:
            return httpx.Response(503, headers={"Retry-After": "7"})
        return httpx.Response(200, text="ok")

    with make_client(handler, t) as client:
        assert client.get("https://s.example/a").text == "ok"
    assert 7.0 in t.sleeps


def test_http_stops_on_403_without_workaround() -> None:
    t = FakeTime()
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.path)
        return httpx.Response(404) if request.url.path == "/robots.txt" else httpx.Response(403)

    with make_client(handler, t) as client, pytest.raises(AccessDenied):
        client.get("https://s.example/a")
    assert calls == ["/robots.txt", "/a"]  # one attempt, no retries, no alternative route


def test_http_forbidden_robots_means_no_access() -> None:
    t = FakeTime()

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(403)

    with make_client(handler, t) as client, pytest.raises(DisallowedByRobots):
        client.get("https://s.example/a")


def test_http_request_cap() -> None:
    t = FakeTime()

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(404 if request.url.path == "/robots.txt" else 200, text="ok")

    with make_client(handler, t, max_requests=3) as client:
        client.get("https://s.example/a")  # robots + a = 2 requests
        client.get("https://s.example/b")  # 3
        with pytest.raises(RequestBudgetExceeded):
            client.get("https://s.example/c")


def test_http_minimum_interval_is_enforced_by_constructor() -> None:
    with pytest.raises(ValueError):
        PoliteClient(user_agent="x", min_interval_s=0.2, max_requests=1)
