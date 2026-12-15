"""Adapter contract. One adapter per data source; the pipeline knows nothing source-specific."""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass
from typing import ClassVar, Protocol

from ..models import RawListing


@dataclass(frozen=True)
class SourceRecord:
    """A row of the `sources` table."""

    id: str
    slug: str
    name: str
    base_url: str
    adapter_key: str
    access_status: str
    sync_enabled: bool
    min_request_interval_ms: int
    max_requests_per_run: int


@dataclass(frozen=True)
class RejectedItem:
    """An input row the adapter could not turn into a valid listing."""

    ref: str
    reason: str


class SourceAdapter(Protocol):
    key: ClassVar[str]
    # True only for adapters whose data comes from an authorized price feed that confirms
    # prices independently. Everything else may only report list/advertised prices.
    can_report_verified_prices: ClassVar[bool]
    # True when one run yields the source's *entire* catalogue, so anything not seen can be
    # marked unavailable. A partial import must leave this False.
    is_full_snapshot: bool

    def listings(self) -> Iterator[RawListing | RejectedItem]: ...

    @property
    def requests_made(self) -> int: ...
