"""Recorded monuments: the Sites and Monuments Record, National Monuments Service. CC BY 4.0.

One point per record, placed by the Service from the 6-inch map: it is not the
monument's extent. About 7% of records are published at ITM (0, 0), a dummy point
in the Atlantic, which means "no location". They are kept without one, never
dropped, because "no monument nearby" is only true of the records that can be placed.

The Service's zone polygons are left out: it says they are not screening areas.
"""

from __future__ import annotations

import json

from ..arcgis import Layer
from .base import Source
from .planning import AUTHORITY_COUNTY

LAYER = "https://services-eu1.arcgis.com/HyjXgkV6KGMSF3jt/arcgis/rest/services/SMROpenData/FeatureServer/0"
COUNTIES = frozenset(AUTHORITY_COUNTY.values())
RIDINGS = {"TIPPERARY NORTH": "TIPPERARY", "TIPPERARY SOUTH": "TIPPERARY"}
WEST, SOUTH, EAST, NORTH = -11.0, 51.0, -5.0, 55.6  # Ireland, in degrees
MAX_UNPLACED = 0.15  # 7% on 26 Dec 2026; far more would mean the service lost its locations


def _county(properties: dict) -> str:
    name = (properties.get("COUNTY") or "").strip().upper()
    return RIDINGS.get(name, name)


def _placed(geometry: dict) -> bool:
    lng, lat = geometry["coordinates"][:2]
    return WEST <= lng <= EAST and SOUTH <= lat <= NORTH


def transform(collection: dict) -> list[dict]:
    return [
        {
            "entity_id": f["properties"]["ENTITY_ID"].strip(),
            "smr_number": f["properties"]["SMRS"].strip(),
            "class": f["properties"]["MONUMENT_CLASS"].strip(),
            "county": _county(f["properties"]),
            "geometry": json.dumps(f["geometry"]) if _placed(f["geometry"]) else None,
        }
        for f in collection["features"]
    ]


def check(collection: dict) -> list[str]:
    """A county the site does not know, or too many records without a location, rejects the run."""
    features = collection["features"]
    problems = []
    unknown = sorted({_county(f["properties"]) for f in features} - COUNTIES)
    if unknown:
        problems.append(f"unknown counties: {', '.join(unknown)}")
    unplaced = sum(1 for f in features if f.get("geometry") and not _placed(f["geometry"]))
    if unplaced > MAX_UNPLACED * len(features):
        problems.append(f"{unplaced} of {len(features)} records have no location")
    return problems


SOURCE = Source(
    name="monuments",
    fetch=Layer(
        LAYER,
        fields=("OBJECTID", "ENTITY_ID", "SMRS", "MONUMENT_CLASS", "COUNTY"),
        order_by="OBJECTID",
        where="MONUMENT_CLASS <> 'Redundant record'",  # the Service's label for what proved not to be one
        keyset=True,
    ),
    required_fields=("ENTITY_ID", "SMRS", "MONUMENT_CLASS", "COUNTY"),
    min_rows=140_000,  # 151,308 on 26 Dec 2026
    table="monument",
    attribution="Sites and Monuments Record, National Monuments Service. CC BY 4.0.",
    transform=transform,
    check=check,
)
