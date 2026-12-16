"""Adapter registry: sources.adapter_key -> adapter class."""

from __future__ import annotations

from typing import Any

from ..config import Settings
from ..errors import UnknownAdapter
from .base import RejectedItem, SourceAdapter, SourceRecord
from .coursefolder import CourseFolderAdapter
from .instructor_submissions import InstructorSubmissionsAdapter
from .manual_import import ManualImportAdapter

REGISTRY: dict[str, type[Any]] = {
    ManualImportAdapter.key: ManualImportAdapter,
    CourseFolderAdapter.key: CourseFolderAdapter,
    InstructorSubmissionsAdapter.key: InstructorSubmissionsAdapter,
}


def build_adapter(source: SourceRecord, settings: Settings | None, **options: Any) -> SourceAdapter:
    try:
        cls = REGISTRY[source.adapter_key]
    except KeyError:
        raise UnknownAdapter(
            f"no adapter registered for {source.adapter_key!r} (source {source.slug!r})"
        ) from None
    adapter: SourceAdapter = cls(source, settings, **options)
    return adapter


__all__ = ["REGISTRY", "RejectedItem", "SourceAdapter", "SourceRecord", "build_adapter"]
