"""Radon Risk Map of Ireland, Environmental Protection Agency. CC BY 4.0.

The EPA's server refuses automated requests, so this is one copy downloaded by hand on
26 December 2026 and published as a release of this repository (DESIGN.md §17). It is loaded by
hand, once, and not each night: ``python -m dwellwise_pipeline run radon``.

Each area says how many of its homes are likely to have high radon levels. It is a prediction for
the area, never a reading for a site.
"""

from __future__ import annotations

import gzip
import hashlib
import json

from ..arcgis import FetchError, Opener, http_get
from .base import Source

URL = (
    "https://github.com/Neel09apr/DwellWise/releases/download/data-radon-2026-12-26/"
    "radon-risk-map-2026-12-26.geojson.gz"
)
SHA256 = "62d6831b36bac9ec6aaf75eab0cb363f8ef84cc92b6ab001cf7bbf449f34cd2e"
AREAS = 68_007
ONE_IN = {f"About 1 in {n} homes in this area is likely to have high radon levels": n for n in (5, 10, 20)}


def fetch(opener: Opener = http_get, sha256: str = SHA256) -> dict:
    data = opener(URL)
    found = hashlib.sha256(data).hexdigest()
    if found != sha256:
        raise FetchError(f"the radon file is not the one published: its SHA-256 is {found}")
    return json.loads(gzip.decompress(data))


def check(collection: dict) -> list[str]:
    unknown = {f["properties"]["Risk"] for f in collection["features"]} - set(ONE_IN)
    return [f"unknown statements: {sorted(map(str, unknown))}"] if unknown else []


def transform(collection: dict) -> list[dict]:
    return [
        {"one_in": ONE_IN[f["properties"]["Risk"]], "geometry": json.dumps(f["geometry"])}
        for f in collection["features"]
    ]


SOURCE = Source(
    name="radon",
    fetch=fetch,
    required_fields=("Risk",),
    min_rows=AREAS,
    table="radon_area",
    attribution="Radon Risk Map of Ireland (26 December 2026), Environmental Protection Agency. CC BY 4.0.",
    transform=transform,
    check=check,
    nightly=False,
)
