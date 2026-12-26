"""One source, one run: fetch, store raw, validate, transform, load, record."""

from __future__ import annotations

import gzip
import hashlib
import json
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path

from . import metrics
from .load import LOADERS, SQL_DIR, LoadError
from .raw_store import raw_key
from .sources import SOURCES
from .sources.base import Source
from .validate import ValidationError, validate

# Every line that shapes the rows. A change to any of it loads every source again, so a new column is
# filled even on a night when its data did not change.
CODE_SHA256 = hashlib.sha256(
    b"".join(
        path.read_bytes()
        for path in [*sorted(Path(__file__).parent.rglob("*.py")), *sorted(SQL_DIR.glob("*.sql"))]
    )
).hexdigest()


@dataclass
class RunResult:
    source: str
    run_id: str
    raw_uri: str
    sha256: str
    rows: int
    status: str
    detail: dict = field(default_factory=dict)


def _last_loaded_rows(conn, source: str) -> int | None:
    row = conn.execute(
        "select rows_loaded from dw.snapshot where source = %s and status = 'loaded' "
        "order by fetched_at desc limit 1",
        (source,),
    ).fetchone()
    return row[0] if row else None


def _is_unchanged(conn, source: Source, sha256: str) -> bool:
    """Whether the table already holds these rows: same data, same code, same sources read by the loader."""
    last = conn.execute(
        "select id, sha256, code_sha256, fetched_at from dw.snapshot "
        "where source = %s and status = 'loaded' and not unchanged order by fetched_at desc limit 1",
        (source.name,),
    ).fetchone()
    if last is None or last[1:3] != (sha256, CODE_SHA256):
        return False
    return conn.execute(
        f"select exists (select from dw.{source.table} where snapshot_id = %s) "  # noqa: S608 - table names are constants
        "and not exists (select from dw.snapshot where source = any(%s) and status = 'loaded' "
        "and not unchanged and fetched_at >= %s)",
        (last[0], list(source.after), last[3]),
    ).fetchone()[0]


def register(conn, source: Source) -> None:
    """Declare the source in dw.source before it runs, so a failing first run is still known."""
    position = list(SOURCES).index(source.name) if source.name in SOURCES else len(SOURCES)
    conn.execute(
        "insert into dw.source (name, attribution, position) values (%s, %s, %s) "
        "on conflict (name) do update set attribution = excluded.attribution, "
        "position = excluded.position, registered_at = now()",
        (source.name, source.attribution, position),
    )


def _require_after(cur, source: Source) -> None:
    """Refuse to load before the sources this one's loader reads (``after``) have rows."""
    for name in source.after:
        cur.execute(f"select exists (select from dw.{SOURCES[name].table})")  # noqa: S608 - table names are constants
        if not cur.fetchone()[0]:
            raise LoadError(f"load {name} before {source.name}: its loader reads their rows")


def _record(
    conn, run: RunResult, fetched_at: datetime, detail: str | None, *, unchanged: bool = False
) -> None:
    conn.execute(
        "insert into dw.snapshot (id, source, fetched_at, raw_uri, sha256, rows_loaded, status, detail, "
        "code_sha256, unchanged) values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
        (
            *(run.run_id, run.source, fetched_at, run.raw_uri, run.sha256, run.rows, run.status, detail),
            *(CODE_SHA256, unchanged),
        ),
    )


def run_source(
    source: Source,
    store,
    conn=None,
    *,
    fetch: Callable[[], dict] | None = None,
    now: datetime | None = None,
) -> RunResult:
    """Run one source. With no connection it stops after validation (a dry run).

    ``fetch`` stands in for the source's own reader (tests).
    """
    fetched_at = now or datetime.now(UTC)
    run_id = str(uuid.uuid4())
    if conn is not None and source.nightly:
        register(conn, source)
    collection = (fetch or source.fetch)()

    data = json.dumps(collection, separators=(",", ":")).encode("utf-8")
    run = RunResult(
        source=source.name,
        run_id=run_id,
        raw_uri=store.put(raw_key(source.name, fetched_at, run_id), gzip.compress(data, mtime=0)),
        sha256=hashlib.sha256(data).hexdigest(),
        rows=len(collection["features"]),
        status="validated",
    )

    if conn is None:
        validate(source, collection, previous_rows=None)
        return run

    try:
        previous_rows = _last_loaded_rows(conn, source.name)
        validate(source, collection, previous_rows=previous_rows)
    except ValidationError as exc:
        run.status = "rejected"
        _record(conn, run, fetched_at, str(exc))
        metrics.emit(source.name, succeeded=False, rows=0)
        raise

    if _is_unchanged(conn, source, run.sha256):
        # Still a successful load to everything that reads the log: the data is as fresh as this fetch.
        run.status, run.rows, run.detail = "loaded", previous_rows, {"unchanged": True}
        _record(conn, run, fetched_at, None, unchanged=True)
        metrics.emit(source.name, succeeded=True, rows=run.rows)
        return run

    rows = source.transform(collection)
    run.rows = len(rows)
    try:
        with conn.transaction():
            run.status = "loaded"
            _record(conn, run, fetched_at, None)
            with conn.cursor() as cur:
                _require_after(cur, source)
                run.detail = LOADERS[source.table](cur, rows, run_id)
    except Exception as exc:
        run.status = "failed"
        _record(conn, run, fetched_at, f"{type(exc).__name__}: {exc}")
        metrics.emit(source.name, succeeded=False, rows=0)
        raise

    metrics.emit(source.name, succeeded=True, rows=run.rows)
    return run
