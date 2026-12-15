"""CourseFolder adapter: a locked skeleton.

This adapter is deliberately NOT functional. As of 2026-12-15 CourseFolder offered no API,
feed or published licence, and its terms page could not be retrieved (see
docs/04-source-permission-assessment.md). Two gates stand in the way, on purpose:

  1. Construction fails unless the `sources` row is `authorized` AND `sync_enabled`. The
     database itself refuses to enable a source that is not authorized, so this can only
     happen after written permission has been recorded in `authorization_basis`.
  2. Even then, `listings()` raises until someone implements the parsing against the format
     the site owner agrees to (an API/feed if they have one; otherwise the sitemap
     `sitemap-courses.xml` and page markup that their permission covers).

Once permission exists, implement `listings()` using `PoliteClient` (robots.txt, 5 s minimum
interval, request cap, no workarounds), keep only the fields the permission allows, and add
recorded-fixture tests. Do not copy descriptions or images unless the permission says so.
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import ClassVar

from ..config import Settings
from ..errors import SourceNotAuthorized
from ..models import RawListing
from .base import RejectedItem, SourceRecord


class CourseFolderAdapter:
    key: ClassVar[str] = "coursefolder"
    can_report_verified_prices: ClassVar[bool] = False
    is_full_snapshot = True

    def __init__(self, source: SourceRecord, settings: Settings | None = None, **_: object) -> None:
        if source.access_status != "authorized" or not source.sync_enabled:
            raise SourceNotAuthorized(
                "CourseFolder has no recorded permission for automated collection "
                f"(access_status={source.access_status!r}, sync_enabled={source.sync_enabled}). "
                "Obtain written permission, record it in sources.authorization_basis, then enable."
            )
        self._source = source
        self._settings = settings

    @property
    def requests_made(self) -> int:
        return 0

    def listings(self) -> Iterator[RawListing | RejectedItem]:
        raise NotImplementedError(
            "CourseFolder parsing is not implemented: it must follow the format and limits "
            "agreed with the site owner. See the module docstring."
        )
