"""Screening a marked location without a database: the request's limits, the refusals, the questions."""

import json
from datetime import date

import pytest
from pydantic import ValidationError

from dwellwise_api.brief import Size
from dwellwise_api.schemas import ProtectedSite, RadonArea, ScreenRequest
from dwellwise_api.screen import MAX_AREA_M2, Refused, questions, radon, screen

from .test_stats import CountingConn

TODAY = date(2026, 12, 3)
POINT = {"location": {"type": "Point", "coordinates": [-6.99, 53.005]}}
ROW = {
    "area_m2": 0,
    "county": "KILDARE",
    "settlement": {"code": "1", "name": "Athy", "distance_m": 0},
    "residential": {"granted": 2, "pending": 1},
    "all_total": 5,
    "recent": [
        {
            "authority": "Kildare County Council",
            "application_number": "26/1",
            "received": "2026-10-02",
            "decided": None,
            "decision": None,
            "decision_class": "pending",
            "units_stated": 12,
            "link": None,
            "distance_m": 340,
        }
    ],
    "sparse_units": [],
    "captured_at": None,
    "protected": [
        {"designation": "NHA", "site_code": "000009", "name": "Fen NHA", "url": None, "distance_m": 0},
        {
            "designation": "SPA",
            "site_code": "004001",
            "name": "Lake SPA",
            "url": "https://npws/4001",
            "distance_m": 480,
        },
    ],  # fmt: skip
    "protected_captured_at": None,
    "radon": [{"one_in": 10, "distance_m": 0}, {"one_in": 5, "distance_m": 380}],
    "zoning": {
        "covered": True,
        "zones": [
            {
                "zone": "C - New Residential",
                "objective": "To provide for new homes",
                "category": "New/proposed residential",
                "authority": "Kildare",
                "plan": "Athy Local Area Plan",
                "plan_level": "LAP",
                "plan_from": "2021-06-01",
                "plan_to": "2026-12-03",
                "link": "https://kildare.ie/athy",
                "distance_m": 0,
            }
        ],
        "captured_at": None,
    },
    "monuments": {
        "total": 12,
        "nearest": [
            {"smr_number": "KD035-022----", "kind": "Ringfort - rath", "distance_m": 0},
            {"smr_number": "KD035-023*", "kind": "Castle - motte", "distance_m": 420},
        ],
        "unplaced": 31,
        "captured_at": None,
    },
}


def site(designation: str, distance_m: int) -> ProtectedSite:
    return ProtectedSite(
        designation=designation, site_code="1", name="Bog", url=None, distance_m=distance_m, band="1km"
    )


def test_one_round_trip_with_the_location_as_geojson_and_the_size_as_bounds():
    conn = CountingConn(ROW)
    s = screen(conn, ScreenRequest(**POINT, size="10-99"), TODAY)
    assert conn.queries == 1
    assert json.loads(conn.params["geojson"]) == POINT["location"]
    assert (conn.params["low"], conn.params["high"], conn.params["near"]) == (10, 99, 1000)
    assert conn.params["since"] == date(2021, 12, 3)
    assert s.county == "KILDARE" and s.settlement.name == "Athy"
    r = s.applications.residential
    assert (r.granted, r.pending, r.refused, r.total) == (2, 1, 0, 3)
    assert s.applications.recent[0].distance_m == 340
    assert [(p.site_code, p.band) for p in s.protected.sites] == [("000009", "touches"), ("004001", "1km")]
    assert [q.topic for q in s.questions] == ["appropriate-assessment", "archaeology", "part-v", "wastewater"]
    assert s.pending == ["landslide"]


def test_no_town_within_10_km_names_only_the_county():
    s = screen(CountingConn({**ROW, "settlement": None}), ScreenRequest(**POINT), TODAY)
    assert s.settlement is None and s.county == "KILDARE"


def test_a_location_outside_every_county_is_refused():
    with pytest.raises(Refused, match="not in any county"):
        screen(CountingConn({**ROW, "county": None}), ScreenRequest(**POINT), TODAY)


def test_a_boundary_over_200_hectares_is_refused():
    with pytest.raises(Refused, match="200 hectares"):
        too_big = {**ROW, "area_m2": MAX_AREA_M2 + 1, "county": None}
        screen(CountingConn(too_big), ScreenRequest(**POINT), TODAY)
    screen(CountingConn({**ROW, "area_m2": MAX_AREA_M2}), ScreenRequest(**POINT), TODAY)


RING = [[-7.0, 53.0], [-6.99, 53.0], [-6.99, 53.01], [-7.0, 53.0]]


def test_a_boundary_must_be_closed_before_any_query():
    conn = CountingConn(ROW)
    open_ring = {"location": {"type": "Polygon", "coordinates": [RING[:-1] + [[-7.0, 53.01]]]}}
    with pytest.raises(Refused, match="end where it starts"):
        screen(conn, ScreenRequest(**open_ring), TODAY)
    assert conn.queries == 0
    screen(conn, ScreenRequest(location={"type": "Polygon", "coordinates": [RING]}), TODAY)
    assert conn.queries == 1


@pytest.mark.parametrize(
    "body",
    [
        {"location": {"type": "Point", "coordinates": [0.1, 51.5]}},  # London
        {"location": {"type": "Point", "coordinates": [-6.99, 56.0]}},  # north of Ireland's box
        {"location": {"type": "LineString", "coordinates": [[-7.0, 53.0], [-6.9, 53.0]]}},
        {"location": {"type": "Polygon", "coordinates": [RING, RING]}},  # a hole
        {"location": {"type": "Polygon", "coordinates": [RING[:3]]}},  # too few positions
        {"location": {"type": "Polygon", "coordinates": [[[-7.0, 53.0]] * 201]}},  # too many
        {**POINT, "size": "huge"},
    ],
)
def test_the_request_refuses_what_cannot_be_screened(body):
    with pytest.raises(ValidationError):
        ScreenRequest(**body)


def test_questions_follow_findings_and_size_only():
    assert questions([], [], None) == []
    assert questions([site("NHA", 0)], [], None) == []  # an NHA raises no appropriate assessment question
    aa = questions([site("SPA", 480), site("SAC", 900)], [], None)
    assert [q.topic for q in aa] == ["appropriate-assessment"]
    assert aa[0].because == "Bog (SPA) is 480 m away."
    assert questions([site("SAC", 0)], [], None)[0].because == "Bog (SAC) is on the location."
    named = site("SAC", 0).model_copy(update={"name": "Bog SAC"})  # as the NPWS publishes most names
    assert questions([named], [], None)[0].because == "Bog SAC is on the location."
    assert [q.topic for q in questions([], [], Size.ONE)] == []
    assert [q.topic for q in questions([], [], Size.SMALL)] == ["wastewater"]
    assert [q.topic for q in questions([], [], Size.MEDIUM)] == ["part-v", "wastewater"]
    assert [q.topic for q in questions([], [], Size.LARGE)] == ["part-v", "wastewater"]


def test_no_coordinate_finer_than_four_decimals_reaches_the_database():
    conn = CountingConn(ROW)
    precise = {"type": "Point", "coordinates": [-6.987654321, 53.012345678]}
    screen(conn, ScreenRequest(location=precise), TODAY)
    assert json.loads(conn.params["geojson"]) == {"type": "Point", "coordinates": [-6.9877, 53.0123]}
    ring = [[-7.000049, 53.0], [-6.99, 53.000051], [-6.99, 53.01], [-7.000049, 53.0]]
    screen(conn, ScreenRequest(location={"type": "Polygon", "coordinates": [ring]}), TODAY)
    sent = json.loads(conn.params["geojson"])["coordinates"][0]
    assert sent[0] == [-7.0, 53.0] and sent[1] == [-6.99, 53.0001] and sent[0] == sent[-1]


def test_monuments_carry_their_total_their_records_and_how_many_have_no_location():
    s = screen(CountingConn(ROW), ScreenRequest(**POINT), TODAY)
    assert (s.monuments.total, len(s.monuments.nearest), s.monuments.unplaced) == (12, 2, 31)
    assert s.monuments.nearest[0].url.endswith("%2CSMRS%2CKD035-022----")
    assert s.monuments.nearest[1].url.endswith("%2CSMRS%2CKD035-023%2A")
    asked = next(q for q in s.questions if q.topic == "archaeology")
    assert asked.because == "The nearest recorded monument (Ringfort - rath) is on the location."
    assert asked.link == s.monuments.nearest[0].url


def test_no_monument_nearby_raises_no_archaeology_question():
    none = {**ROW, "monuments": {**ROW["monuments"], "total": 0, "nearest": []}}
    s = screen(CountingConn(none), ScreenRequest(**POINT), TODAY)
    assert "archaeology" not in [q.topic for q in s.questions]
    assert s.monuments.unplaced == 31  # still said: these could be anywhere in the county


def test_the_credits_are_the_pipelines():
    from dwellwise_pipeline.sources import SOURCES

    from dwellwise_api.screen import MONUMENT_ATTRIBUTION, RADON_ATTRIBUTION, ZONING_ATTRIBUTION

    assert SOURCES["monuments"].attribution == MONUMENT_ATTRIBUTION
    assert SOURCES["radon"].attribution == RADON_ATTRIBUTION
    assert SOURCES["zoning"].attribution == ZONING_ATTRIBUTION


def test_a_plan_has_ended_the_day_after_its_last_and_a_cut_objective_says_so():
    (found,) = ROW["zoning"]["zones"]

    def read(day=TODAY, **changes):
        row = {**ROW, "zoning": {**ROW["zoning"], "zones": [{**found, **changes}]}}
        return screen(CountingConn(row), ScreenRequest(**POINT), day).zoning.zones[0]

    assert read().plan_ended is False  # its last day
    assert read(date(2026, 12, 4)).plan_ended is True
    assert read().objective == "To provide for new homes"
    assert read(objective="x" * 254).objective == "x" * 254
    assert read(objective="x" * 255).objective == "x" * 255 + "…"
    assert read(objective=None).objective is None


def test_radon_is_the_locations_own_area_and_any_higher_risk_nearby():
    s = screen(CountingConn(ROW), ScreenRequest(**POINT), TODAY)
    assert (s.radon.one_in, [(a.one_in, a.distance_m) for a in s.radon.higher]) == (10, [(5, 380)])

    def read(*areas):
        found = radon([RadonArea(one_in=n, distance_m=d) for n, d in areas])
        return found.one_in, [a.one_in for a in found.higher]

    assert read((5, 0), (10, 900)) == (5, [])  # lower risk nearby is not listed
    assert read((20, 0), (5, 170), (10, 540)) == (20, [5, 10])
    assert read((20, 100), (10, 110)) == (20, [10])  # in a thin gap: the nearest area's statement
    assert read((20, 110), (10, 300)) == (None, [20, 10])  # a real blank: no statement, but what is near
    assert read() == (None, [])
