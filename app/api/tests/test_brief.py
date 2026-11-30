"""The brief's rules without a database: the window and the single round trip."""

from datetime import date

import pytest

from dwellwise_api.brief import PRECEDENT_YEARS, Size, band, brief, years_before

from .test_stats import CountingConn

TODAY = date(2026, 11, 21)


def test_the_window_is_five_years_to_the_day():
    assert PRECEDENT_YEARS == 5
    assert years_before(TODAY, 5) == date(2021, 11, 21)


def test_a_leap_day_falls_back_to_the_28th():
    assert years_before(date(2028, 2, 29), 5) == date(2023, 2, 28)


ROW = {
    "found": True,
    "residential": {"granted": 3, "refused": 1},
    "all_total": 9,
    "recent": [
        {
            "authority": "Mayo County Council",
            "application_number": "25/101",
            "received": "2026-10-02",
            "decided": None,
            "decision": None,
            "decision_class": "pending",
            "units_stated": 1,
            "link": "https://www.eplanning.ie/MayoCC/AppFileRefDetails/25101/0",
        }
    ],
    "sparse_units": [{"authority": "Mayo County Council", "share": 4}],
    "captured_at": None,
    "protected": [
        {"designation": "SAC", "site_code": "000006", "name": "Bog SAC", "url": None, "distance_m": 0},
        {"designation": "NHA", "site_code": "000009", "name": "Fen NHA", "url": None, "distance_m": 2400},
    ],
    "protected_captured_at": None,
}


def test_the_brief_needs_one_round_trip_and_fills_missing_classes_with_zero():
    conn = CountingConn(ROW)
    b = brief(conn, "3", TODAY)
    assert conn.queries == 1
    r = b.precedents.residential
    assert (r.granted, r.refused, r.pending, r.withdrawn, r.other, r.total) == (3, 1, 0, 0, 0, 4)
    assert b.precedents.all_applications == 9
    assert b.precedents.since == date(2021, 11, 21)
    assert b.precedents.recent[0].received == date(2026, 10, 2)
    assert b.pending == ["wastewater", "alternatives"]
    assert [(s.site_code, s.band) for s in b.protected.sites] == [("000006", "touches"), ("000009", "5km")]
    assert b.protected.radius_m == 5000
    assert b.precedents.recent[0].link.endswith("/25101/0")
    assert [(u.authority, u.share) for u in b.precedents.sparse_units] == [("Mayo County Council", 4)]
    assert (b.precedents.size, conn.params["low"], conn.params["high"]) == (None, None, None)  # every size


@pytest.mark.parametrize(
    ("size", "low", "high"),
    [(Size.ONE, 1, 1), (Size.SMALL, 2, 9), (Size.MEDIUM, 10, 99), (Size.LARGE, 100, 2_147_483_647)],
)
def test_a_size_reaches_the_query_as_its_bounds(size, low, high):
    conn = CountingConn(ROW)
    assert brief(conn, "3", TODAY, size).precedents.size == size
    assert (conn.params["low"], conn.params["high"]) == (low, high)


def test_distance_bands_meet_at_one_kilometre():
    assert [band(d) for d in (0, 1, 1000, 1001, 5000)] == ["touches", "1km", "1km", "5km", "5km"]


def test_an_unknown_settlement_is_none():
    assert brief(CountingConn({**ROW, "found": False}), "999", TODAY) is None
