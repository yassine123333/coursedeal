"""Polite HTTP client for adapters that fetch from the web.

Rules enforced here, so no adapter can forget them:
  * a descriptive User-Agent;
  * robots.txt is fetched once per host and respected (including Crawl-delay);
  * a minimum interval between requests, and a hard per-run request cap;
  * retries with exponential back-off on 429/5xx only, honouring Retry-After;
  * no cookies, no login, no CAPTCHA handling, no proxy rotation.

A 401/403/CAPTCHA page is treated as "access denied": we stop and raise, we never work around it.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Callable
from urllib import robotparser
from urllib.parse import urlsplit

import httpx

log = logging.getLogger(__name__)


class RequestBudgetExceeded(RuntimeError):
    """The per-run request cap (sources.max_requests_per_run) was reached."""


class DisallowedByRobots(RuntimeError):
    pass


class AccessDenied(RuntimeError):
    """The site refused us (401/403/429 after retries). We stop; we do not bypass."""


class PoliteClient:
    def __init__(
        self,
        *,
        user_agent: str,
        min_interval_s: float,
        max_requests: int,
        transport: httpx.BaseTransport | None = None,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
        max_retries: int = 3,
        timeout_s: float = 20.0,
    ) -> None:
        if min_interval_s < 1.0:
            raise ValueError("min_interval_s must be at least 1 second")
        self._ua = user_agent
        self._min_interval = min_interval_s
        self._max_requests = max_requests
        self._sleep = sleep
        self._clock = clock
        self._max_retries = max_retries
        self._client = httpx.Client(
            headers={"User-Agent": user_agent, "Accept": "text/html,application/xml,*/*;q=0.5"},
            transport=transport,
            timeout=timeout_s,
            follow_redirects=True,
            max_redirects=3,
        )
        self._robots: dict[str, robotparser.RobotFileParser] = {}
        self._last_request_at: float | None = None
        self.requests_made = 0

    # -- public -------------------------------------------------------------------------
    def get(self, url: str) -> httpx.Response:
        parser = self._robots_for(url)
        if not parser.can_fetch(self._ua, url):
            raise DisallowedByRobots(f"robots.txt disallows {url}")
        delay = parser.crawl_delay(self._ua)
        return self._request(url, extra_interval=float(delay) if delay else 0.0)

    def close(self) -> None:
        self._client.close()

    def __enter__(self) -> PoliteClient:
        return self

    def __exit__(self, *exc: object) -> None:
        self.close()

    # -- internals ----------------------------------------------------------------------
    def _robots_for(self, url: str) -> robotparser.RobotFileParser:
        parts = urlsplit(url)
        origin = f"{parts.scheme}://{parts.netloc}"
        if origin not in self._robots:
            parser = robotparser.RobotFileParser()
            response = self._request(f"{origin}/robots.txt", allow_missing=True)
            if response.status_code == 200:
                parser.parse(response.text.splitlines())
            elif response.status_code in (401, 403):
                parser.parse(["User-agent: *", "Disallow: /"])  # robots.txt forbidden: no access
            else:
                parser.parse([])  # no robots.txt: nothing disallowed
            self._robots[origin] = parser
        return self._robots[origin]

    def _wait_turn(self, extra_interval: float) -> None:
        if self._last_request_at is None:
            return
        wait = max(self._min_interval, extra_interval) - (self._clock() - self._last_request_at)
        if wait > 0:
            self._sleep(wait)

    def _request(
        self, url: str, *, extra_interval: float = 0.0, allow_missing: bool = False
    ) -> httpx.Response:
        for attempt in range(self._max_retries + 1):
            if self.requests_made >= self._max_requests:
                raise RequestBudgetExceeded(f"request cap of {self._max_requests} reached")
            self._wait_turn(extra_interval)
            self.requests_made += 1
            self._last_request_at = self._clock()
            response = self._client.get(url)
            status = response.status_code
            if status in (429, 500, 502, 503, 504) and attempt < self._max_retries:
                backoff = self._retry_after(response) or (2.0 ** (attempt + 1)) * self._min_interval
                log.warning("retrying", extra={"url": url, "status": status, "wait_s": backoff})
                self._sleep(backoff)
                continue
            if status in (401, 403, 429):
                if allow_missing and status != 429:
                    return response
                raise AccessDenied(f"{status} from {url}; stopping (no workaround attempted)")
            if status == 404 and allow_missing:
                return response
            response.raise_for_status()
            return response
        raise AssertionError("unreachable")  # pragma: no cover

    @staticmethod
    def _retry_after(response: httpx.Response) -> float | None:
        value = response.headers.get("Retry-After")
        try:
            return min(float(value), 300.0) if value else None
        except ValueError:
            return None
