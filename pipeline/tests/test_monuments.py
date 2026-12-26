import json
from dataclasses import replace

import pytest

from dwellwise_pipeline.sources import SOURCES
from dwellwise_pipeline.validate import ValidationError, validate

SOURCE = SOURCES["monuments"]
NOWHERE = (-15.8173142618676, 46.4881813151495)  # how the service writes "no location" (ITM 0, 0)


def monument(n: int, at: tuple[float, float] = (-9.2881, 53.11998), county: str = "CLARE") -> dict:
    return {
        "type": "Feature",
        "properties": {
            "OBJECTID": n,
            "ENTITY_ID": f"CL{n:05}",
            "SMRS": f"CL001-{n:03}----",
            "MONUMENT_CLASS": "Ringfort - rath",
            "COUNTY": county,
        },
        "geometry": {"type": "Point", "coordinates": list(at)},
    }


def test_a_record_without_a_location_is_kept_without_one():
    placed, unplaced = SOURCE.transform({"features": [monument(1), monument(2, NOWHERE)]})
    assert json.loads(placed["geometry"])["coordinates"] == [-9.2881, 53.11998]
    assert unplaced == {
        "entity_id": "CL00002",
        "smr_number": "CL001-002----",
        "class": "Ringfort - rath",
        "county": "CLARE",
        "geometry": None,
    }


def test_the_two_tipperary_ridings_are_one_county():
    rows = SOURCE.transform(
        {"features": [monument(1, county="TIPPERARY NORTH"), monument(2, county="TIPPERARY SOUTH")]}
    )
    assert {r["county"] for r in rows} == {"TIPPERARY"}


def run(features: list[dict]) -> None:
    validate(replace(SOURCE, min_rows=1), {"features": features}, previous_rows=None)


def test_an_unknown_county_rejects_the_run():
    run([monument(1)])
    with pytest.raises(ValidationError, match="unknown counties: ANTRIM"):
        run([monument(1), monument(2, county="ANTRIM")])


def test_losing_many_locations_rejects_the_run():
    run([monument(n, NOWHERE if n < 15 else (-9.0, 53.0)) for n in range(100)])
    with pytest.raises(ValidationError, match="16 of 100 records have no location"):
        run([monument(n, NOWHERE if n < 16 else (-9.0, 53.0)) for n in range(100)])


def test_the_layer_is_paged_by_its_id_and_leaves_out_redundant_records():
    layer = SOURCE.fetch
    assert layer.keyset and layer.order_by == "OBJECTID" and "OBJECTID" in layer.fields
    assert "Redundant record" in layer.where
