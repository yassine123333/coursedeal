class IngestError(Exception):
    """Base class for expected, reportable failures."""


class SourceNotAuthorized(IngestError):
    """The source is not authorized (or not enabled) for the requested kind of run."""


class SyncAlreadyRunning(IngestError):
    """Another run for this source is in progress (one running log row per source)."""


class UnknownSource(IngestError):
    pass


class UnknownAdapter(IngestError):
    pass
