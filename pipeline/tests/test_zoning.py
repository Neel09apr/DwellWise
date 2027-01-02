from dataclasses import replace

import pytest

from dwellwise_pipeline.sources import SOURCES
from dwellwise_pipeline.validate import ValidationError, validate

SOURCE = SOURCES["zoning"]


def area(west: float = -7.0, **properties) -> dict:
    east, south, north = west + 0.01, 53.0, 53.01
    return {
        "type": "Feature",
        "properties": {
            "OBJECTID": 1,
            "LA_NAME": "Meath",
            "PLAN_NAME": "Meath County Development Plan ",
            "PLAN_LEVEL": "DP",
            "PLAN_FROM": 1635897600000,
            "PLAN_TO": 1830211200000,
            "ZONE_ORIG": "A2",
            "ZONE_DESC": "To provide for homes",
            "ZONE_LINK": "https://example.ie/plan",
            "GZT_DESC": "New/proposed residential ",
            **properties,
        },
        "geometry": {
            "type": "Polygon",
            "coordinates": [[[west, south], [east, south], [east, north], [west, north], [west, south]]],
        },
    }


def test_a_zone_keeps_the_councils_words_and_its_plans_dates():
    (row,) = SOURCE.transform({"features": [area()]})
    del row["geometry"]
    assert row == {
        "authority": "Meath",
        "plan": "Meath County Development Plan",
        "plan_level": "DP",
        "plan_from": "2021-11-03",
        "plan_to": "2027-12-31",
        "zone": "A2",
        "objective": "To provide for homes",
        "category": "New/proposed residential",
        "link": "https://example.ie/plan",
    }


def test_a_blank_objective_is_none_and_only_a_web_link_is_kept():
    (row,) = SOURCE.transform({"features": [area(ZONE_DESC=" ", ZONE_LINK="javascript:alert(1)")]})
    assert (row["objective"], row["link"]) == (None, None)


def test_a_plan_level_the_table_does_not_know_rejects_the_run():
    source = replace(SOURCE, min_rows=1)
    validate(source, {"features": [area(), area(PLAN_LEVEL="LAP")]}, previous_rows=None)
    with pytest.raises(ValidationError, match="unknown plan levels.*SDZ"):
        validate(source, {"features": [area(PLAN_LEVEL="SDZ")]}, previous_rows=None)


def test_zoning_runs_only_when_named():
    assert SOURCE.nightly is False
