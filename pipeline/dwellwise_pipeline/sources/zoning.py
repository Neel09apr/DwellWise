"""Generalised Zoning Types, current plans: Department of Housing, Local Government and Heritage. CC BY 4.0.

Each area carries the council's own zone and the national type the Department matched it to. The
Department says it is not the legal zoning: that is the council's plan, which each zone links to.
Donegal is not in it (26 December 2026), and some plans in it have passed their end date.

Loaded by hand and not each night: it changes a few times a year and is the database's largest map
after radon, so ``python -m dwellwise_pipeline run zoning`` after a new edition.
"""

from __future__ import annotations

import json

from ..arcgis import Layer
from .base import Source
from .planning import _date, file_link

LAYER = "https://services.arcgis.com/NzlPQPKn5QF9v2US/arcgis/rest/services/GZT_Current_Plan/FeatureServer/0"
MAX_OFFSET = 0.00002  # degrees, about 2 m: a third of the size, with the total area within 0.1%
LEVELS = frozenset({"DP", "LAP"})
REQUIRED = ("LA_NAME", "PLAN_NAME", "PLAN_LEVEL", "PLAN_FROM", "PLAN_TO", "ZONE_ORIG", "GZT_DESC")


def transform(collection: dict) -> list[dict]:
    return [
        {
            "authority": p["LA_NAME"].strip(),
            "plan": p["PLAN_NAME"].strip(),
            "plan_level": p["PLAN_LEVEL"],
            "plan_from": _date(p["PLAN_FROM"]),
            "plan_to": _date(p["PLAN_TO"]),
            "zone": p["ZONE_ORIG"].strip(),
            "objective": (p["ZONE_DESC"] or "").strip() or None,
            "category": p["GZT_DESC"].strip(),
            "link": file_link(p["ZONE_LINK"]),
            "geometry": json.dumps(f["geometry"]),
        }
        for f in collection["features"]
        for p in (f["properties"],)
    ]


def check(collection: dict) -> list[str]:
    unknown = {f["properties"]["PLAN_LEVEL"] for f in collection["features"]} - LEVELS
    return [f"unknown plan levels: {sorted(map(str, unknown))}"] if unknown else []


SOURCE = Source(
    name="zoning",
    fetch=Layer(
        LAYER,
        fields=("OBJECTID", *REQUIRED, "ZONE_DESC", "ZONE_LINK"),
        order_by="OBJECTID",
        where="Shape__Area >= 1",  # m2: some 500 are slivers or nothing, left by digitising
        max_offset=MAX_OFFSET,
        keyset=True,
    ),
    required_fields=REQUIRED,
    min_rows=80_000,  # 86,686 on 26 Dec 2026
    table="zoning_area",
    attribution=(
        "Generalised Zoning Types, Department of Housing, Local Government and Heritage. CC BY 4.0."
    ),
    transform=transform,
    check=check,
    nightly=False,
)
