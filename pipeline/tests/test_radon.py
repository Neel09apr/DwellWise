import gzip
import hashlib
import json
from dataclasses import replace

import pytest

from dwellwise_pipeline.arcgis import FetchError
from dwellwise_pipeline.raw_store import LocalStore
from dwellwise_pipeline.run import run_source
from dwellwise_pipeline.sources import SOURCES
from dwellwise_pipeline.sources.radon import URL, fetch
from dwellwise_pipeline.validate import ValidationError, validate

SOURCE = SOURCES["radon"]
RISK = "About 1 in {} homes in this area is likely to have high radon levels"


def area(one_in: int | str, west: float = -7.0, side: float = 0.01) -> dict:
    east, south, north = west + side, 53.0, 53.0 + side
    ring = [[west, south], [east, south], [east, north], [west, north], [west, south]]
    return {
        "type": "Feature",
        "properties": {"Risk": RISK.format(one_in)},
        "geometry": {"type": "MultiPolygon", "coordinates": [[ring]]},
    }


def test_each_statement_becomes_its_number():
    rows = SOURCE.transform({"features": [area(5), area(10), area(20)]})
    assert [r["one_in"] for r in rows] == [5, 10, 20]
    assert json.loads(rows[0]["geometry"])["type"] == "MultiPolygon"


def test_a_statement_the_map_never_made_rejects_the_run():
    validate(replace(SOURCE, min_rows=1), {"features": [area(5)]}, previous_rows=None)
    with pytest.raises(ValidationError, match="unknown statements.*1 in 50"):
        validate(replace(SOURCE, min_rows=1), {"features": [area(5), area(50)]}, previous_rows=None)


def test_only_the_published_file_is_read():
    data = gzip.compress(json.dumps({"features": []}).encode())
    asked = []

    def opener(url):
        asked.append(url)
        return data

    assert fetch(opener, sha256=hashlib.sha256(data).hexdigest()) == {"features": []}
    assert asked == [URL]
    with pytest.raises(FetchError, match="not the one published"):
        fetch(opener)


def test_a_source_that_is_not_nightly_is_not_registered(tmp_path):
    class NoConn:
        def execute(self, *args):
            raise AssertionError("registered: /ready would report it stale after two days")

    def failing_fetch():
        raise FetchError("stop here")

    with pytest.raises(FetchError, match="stop here"):
        run_source(SOURCE, LocalStore(tmp_path), NoConn(), fetch=failing_fetch)
