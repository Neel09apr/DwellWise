"""Runs against a real PostGIS in CI (DATABASE_URL); skipped where none is available."""

import math
import os
from dataclasses import replace

import pytest

from dwellwise_pipeline.load import LoadError, migrate
from dwellwise_pipeline.raw_store import LocalStore
from dwellwise_pipeline.run import run_source
from dwellwise_pipeline.sources import SOURCES
from dwellwise_pipeline.validate import ValidationError

pytestmark = pytest.mark.integration
psycopg = pytest.importorskip("psycopg")
URL = os.environ.get("DATABASE_URL")

# The real minimums (26 counties, 800 settlements) are lowered for small fixtures.
COUNTIES = replace(SOURCES["counties"], min_rows=1)
SETTLEMENTS = replace(SOURCES["settlements"], min_rows=1)
PLANNING = replace(SOURCES["planning"], min_rows=1)


@pytest.fixture
def conn():
    if not URL:
        pytest.skip("DATABASE_URL not set")
    with psycopg.connect(URL, autocommit=True) as c:
        c.execute("drop schema if exists dw cascade")
        migrate(c)
        yield c


def test_settlements_get_the_containing_or_nearest_county(conn, tmp_path, counties, settlements):
    store = LocalStore(tmp_path)
    run_source(COUNTIES, store, conn, fetch=lambda *a: counties)
    result = run_source(SETTLEMENTS, store, conn, fetch=lambda *a: settlements)

    got = dict(conn.execute("select code, county from dw.settlement order by code").fetchall())
    assert got == {"1001": "CORK", "1002": "KERRY"}
    assert result.detail == {"county_by_nearest": 1}
    srid = conn.execute("select distinct ST_SRID(boundary) from dw.settlement").fetchall()
    assert srid == [(2157,)]


def test_settlements_refuse_to_load_without_counties(conn, tmp_path, settlements):
    with pytest.raises(LoadError, match="load counties before settlements"):
        run_source(SETTLEMENTS, LocalStore(tmp_path), conn, fetch=lambda *a: settlements)
    status = conn.execute("select status from dw.snapshot").fetchall()
    assert status == [("failed",)]


def test_a_rejected_run_leaves_yesterdays_data_in_place(conn, tmp_path, counties):
    store = LocalStore(tmp_path)
    run_source(COUNTIES, store, conn, fetch=lambda *a: counties)

    bad = {"type": "FeatureCollection", "features": [dict(counties["features"][0], geometry=None)]}
    with pytest.raises(ValidationError):
        run_source(COUNTIES, store, conn, fetch=lambda *a: bad)

    names = [r[0] for r in conn.execute("select name from dw.county order by name").fetchall()]
    assert names == ["CORK", "KERRY"]
    statuses = [r[0] for r in conn.execute("select status from dw.snapshot order by fetched_at").fetchall()]
    assert statuses == ["loaded", "rejected"]


def application(number: str, lon: float, lat: float, **props) -> dict:
    base = {
        "PlanningAuthority": "Cork County Council",
        "ApplicationNumber": number,
        "ReceivedDate": 1752451200000,
        "DecisionDate": None,
        "WithdrawnDate": None,
        "Decision": "CONDITIONAL",
        "ApplicationStatus": "",
        "NumResidentialUnits": 2,
        "OneOffHouse": "",
    }
    return {
        "type": "Feature",
        "properties": {**base, **props},
        "geometry": {"type": "Point", "coordinates": [lon, lat]},
    }


def test_planning_loads_with_settlement_classes_and_no_duplicates(conn, tmp_path, counties, settlements):
    store = LocalStore(tmp_path)
    run_source(COUNTIES, store, conn, fetch=lambda *a: counties)
    run_source(SETTLEMENTS, store, conn, fetch=lambda *a: settlements)
    apps = {
        "type": "FeatureCollection",
        "features": [
            application("A1", -8.55, 51.95, LinkAppDetails="https://www.eplanning.ie/CorkCC/A1"),  # in 1001
            application("A2", -8.2, 52.1, Decision="Something new"),  # open country, unknown wording
            application("A1", -8.55, 51.95, ReceivedDate=1700000000000, Decision="REFUSED"),  # older copy
        ],
    }
    result = run_source(PLANNING, store, conn, fetch=lambda *a: apps)

    got = conn.execute(
        "select application_number, decision_class, settlement, county, received::text, link "
        "from dw.planning_application order by application_number"
    ).fetchall()
    assert got == [
        ("A1", "granted", "1001", "CORK", "2025-07-14", "https://www.eplanning.ie/CorkCC/A1"),
        ("A2", "other", None, "CORK", "2025-07-14", None),
    ]
    assert result.detail == {"duplicates_dropped": 1, "decisions_unrecognised": 1}
    assert conn.execute("select distinct ST_SRID(location) from dw.planning_application").fetchall() == [
        (2157,)
    ]


def test_planning_refuses_to_load_without_settlements(conn, tmp_path):
    apps = {"type": "FeatureCollection", "features": [application("A1", -8.55, 51.95)]}
    with pytest.raises(LoadError, match="load settlements before planning"):
        run_source(PLANNING, LocalStore(tmp_path), conn, fetch=lambda *a: apps)


def site(code: str, name: str, west: float) -> dict:
    return {
        "type": "Feature",
        "properties": {"SITECODE": code, "SITE_NAME": name, "URL": f"https://www.npws.ie/x/{code}"},
        "geometry": {
            "type": "Polygon",
            "coordinates": [[[west, 52.0], [west + 0.01, 52.0], [west + 0.01, 52.01], [west, 52.0]]],
        },
    }


def test_protected_sites_merge_split_sites_and_replace_only_their_designation(conn, tmp_path):
    store = LocalStore(tmp_path)
    sac = replace(SOURCES["sac"], min_rows=1)
    nha = replace(SOURCES["nha"], min_rows=1)
    split = [site("000001", "Bog SAC", -8.5), site("000001", "Bog SAC", -8.4)]  # one site, two features
    result = run_source(sac, store, conn, fetch=lambda *a: {"features": split})
    run_source(nha, store, conn, fetch=lambda *a: {"features": [site("000001", "Bog NHA", -8.5)]})
    # A new SAC edition replaces the SACs and leaves the NHA alone. Two features, so the
    # row count stays within the drift check of the first run's two.
    edition = [site("000002", "Fen SAC", -8.3), site("000003", "Moss SAC", -8.2)]
    run_source(sac, store, conn, fetch=lambda *a: {"features": edition})

    got = conn.execute(
        "select designation, site_code, name, ST_NumGeometries(boundary), ST_SRID(boundary) "
        "from dw.protected_site order by designation, site_code"
    ).fetchall()
    assert got == [
        ("NHA", "000001", "Bog NHA", 1, 2157),
        ("SAC", "000002", "Fen SAC", 1, 2157),
        ("SAC", "000003", "Moss SAC", 1, 2157),
    ]
    assert result.detail == {"features_merged": 1}


def test_commencements_are_placed_in_their_settlement(conn, tmp_path, counties, settlements):
    from dwellwise_pipeline.sources.commencements import NAMED_FROM

    store = LocalStore(tmp_path)
    run_source(COUNTIES, store, conn, fetch=lambda *a: counties)
    run_source(SETTLEMENTS, store, conn, fetch=lambda *a: settlements)

    def notice(number: str, lng: float, homes: int) -> dict:
        return {
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [lng, 51.95]},
            "properties": {
                "notice_number": number, "local_authority": "Cork County Council", "submitted": "2026-11-23",
                "commenced": "2026-12-01", "expected_end": None, "homes": homes, "scheme_homes": homes,
                "planning_ref": "23/68", "project_name": "Scheme" if homes >= NAMED_FROM else None,
                "homes_completed": 0,
                "routing_key": "P43" if homes >= NAMED_FROM else None,
            },
        }  # fmt: skip

    notices = {"type": "FeatureCollection", "features": [notice("CN1", -8.55, 9), notice("CN2", -8.2, 1)]}
    result = run_source(replace(SOURCES["commencements"], min_rows=1), store, conn, fetch=lambda *a: notices)

    got = conn.execute(
        "select notice_number, county, settlement, homes, routing_key from dw.commencement order by 1"
    ).fetchall()
    assert got == [("CN1", "CORK", "1001", 9, "P43"), ("CN2", "CORK", None, 1, None)]
    assert result.detail == {"in_a_settlement": 1}


def test_a_run_registers_its_source_first_even_when_it_fails(conn, tmp_path, counties):
    bad = {"type": "FeatureCollection", "features": []}
    with pytest.raises(ValidationError):
        run_source(COUNTIES, LocalStore(tmp_path), conn, fetch=lambda *a: bad)
    rows = conn.execute("select name, attribution, position from dw.source").fetchall()
    assert rows == [("counties", "County boundaries © Tailte Éireann. CC BY 4.0.", 0)]

    run_source(COUNTIES, LocalStore(tmp_path), conn, fetch=lambda *a: counties)
    assert conn.execute("select count(*) from dw.source").fetchone() == (1,)  # registered once, then updated


def price(code: str, median: int) -> dict:
    row = {"kind": "eircode", "code": code, "name": code, "month": "2026-09-01", "status": "all"}
    return {
        "type": "Feature",
        "geometry": None,
        "properties": {**row, "sales": 12, "median": median, "mean": None},
    }


def test_prices_replace_the_whole_table_on_every_run(conn, tmp_path):
    prices = replace(SOURCES["prices"], min_rows=1, check=None)
    store = LocalStore(tmp_path)
    run_source(prices, store, conn, fetch=lambda: {"features": [price(f"A4{n}", 300_000) for n in range(5)]})
    second = [price(f"A4{n}", 310_000) for n in range(4)] + [price("D01", 450_000)]
    result = run_source(prices, store, conn, fetch=lambda: {"features": second})
    rows = conn.execute(
        "select code, median, sales, mean, snapshot_id::text from dw.price order by code"
    ).fetchall()
    assert rows == [(f"A4{n}", 310_000, 12, None, result.run_id) for n in range(4)] + [
        ("D01", 450_000, 12, None, result.run_id)
    ]


def test_monuments_replace_the_table_and_keep_records_without_a_location(conn, tmp_path):
    from .test_monuments import NOWHERE, monument

    source = replace(SOURCES["monuments"], min_rows=1, check=None)
    store = LocalStore(tmp_path)
    run_source(source, store, conn, fetch=lambda: {"features": [monument(1), monument(2)]})
    result = run_source(source, store, conn, fetch=lambda: {"features": [monument(2), monument(3, NOWHERE)]})
    rows = conn.execute(
        "select entity_id, smr_number, class, county, round(ST_X(location)), ST_SRID(location), "
        "snapshot_id::text from dw.monument order by entity_id"
    ).fetchall()
    assert rows == [
        (
            "CL00002",
            "CL001-002----",
            "Ringfort - rath",
            "CLARE",
            513778,
            2157,
            result.run_id,
        ),  # its own ITM_E
        ("CL00003", "CL001-003----", "Ringfort - rath", "CLARE", None, None, result.run_id),
    ]
    assert result.detail == {"without_location": 1}


def test_the_radon_map_is_replaced_cut_into_pieces_and_kept_out_of_the_registry(conn, tmp_path):
    from .test_radon import area

    source = replace(SOURCES["radon"], min_rows=1)
    store = LocalStore(tmp_path)
    many = area(10, west=-8.0)
    ring = [[-8 + 0.1 * math.cos(a / 100), 53 + 0.1 * math.sin(a / 100)] for a in range(628)]
    many["geometry"]["coordinates"] = [[[*ring, ring[0]]]]
    run_source(source, store, conn, fetch=lambda: {"features": [area(5), area(20)]})
    result = run_source(source, store, conn, fetch=lambda: {"features": [area(5), many]})
    rows = conn.execute(
        "select one_in, count(*), max(ST_NPoints(boundary)) <= 129, bool_and(ST_IsValid(boundary)), "
        "sum(ST_Area(boundary)) / 1e6 from dw.radon_area group by one_in order by one_in"
    ).fetchall()
    assert [r[0] for r in rows] == [5, 10]  # the first load's 1 in 20 is gone
    assert rows[0][1] == 1 and all(r[2] and r[3] for r in rows)
    assert rows[0][4] == pytest.approx(0.747, rel=0.02)  # 0.01 by 0.01 degrees at 53 north, in km2
    assert rows[1][4] == pytest.approx(234.5, rel=0.02)  # the ellipse, whole after the cut
    assert result.detail == {"pieces": sum(r[1] for r in rows)}
    assert conn.execute("select count(*) from dw.source where name = 'radon'").fetchone() == (0,)


def test_an_unchanged_source_keeps_its_rows_until_something_that_shaped_them_changes(
    conn, tmp_path, counties, settlements, monkeypatch
):
    store = LocalStore(tmp_path)

    def towns():
        return run_source(SETTLEMENTS, store, conn, fetch=lambda: settlements)

    def snapshot():
        return str(conn.execute("select distinct snapshot_id from dw.settlement").fetchone()[0])

    run_source(COUNTIES, store, conn, fetch=lambda: counties)
    first = towns()
    again, third = towns(), towns()
    assert (again.status, again.rows, again.detail) == ("loaded", first.rows, {"unchanged": True})
    assert third.detail == {"unchanged": True}  # compared with the load, not with the skipped run
    assert snapshot() == first.run_id
    newest = conn.execute("select id, status from dw.snapshot order by fetched_at desc limit 1").fetchone()
    assert (str(newest[0]), newest[1]) == (third.run_id, "loaded")  # the log says it is fresh

    # Unchanged counties reload nothing; a new edition does, as towns take their county from it.
    run_source(COUNTIES, store, conn, fetch=lambda: counties)
    assert towns().detail == {"unchanged": True}
    run_source(COUNTIES, store, conn, fetch=lambda: {**counties, "edition": 2})
    after_counties = towns()
    assert snapshot() == after_counties.run_id

    monkeypatch.setattr("dwellwise_pipeline.run.CODE_SHA256", "new code")
    after_code = towns()
    assert snapshot() == after_code.run_id

    conn.execute("delete from dw.settlement")
    after_loss = towns()
    assert snapshot() == after_loss.run_id


def test_an_unchanged_source_that_shares_a_table_is_judged_by_its_own_rows(conn, tmp_path):
    store = LocalStore(tmp_path)
    sac, nha = (replace(SOURCES[n], min_rows=1) for n in ("sac", "nha"))
    sites = {"features": [site("000001", "Bog", -8.5)]}
    run_source(sac, store, conn, fetch=lambda: sites)
    run_source(nha, store, conn, fetch=lambda: sites)
    conn.execute("delete from dw.protected_site where designation = 'SAC'")
    assert run_source(sac, store, conn, fetch=lambda: sites).detail == {"features_merged": 0}
    assert run_source(nha, store, conn, fetch=lambda: sites).detail == {"unchanged": True}


def test_zoning_keeps_each_zone_once_and_is_replaced_whole(conn, tmp_path):
    from .test_zoning import area

    source = replace(SOURCES["zoning"], min_rows=1)
    store = LocalStore(tmp_path)
    run_source(source, store, conn, fetch=lambda: {"features": [area(LA_NAME="Louth"), area()]})
    flat = area()
    flat["geometry"]["coordinates"] = [[[-7.0, 53.0], [-7.0, 53.0], [-7.0, 53.0], [-7.0, 53.0]]]
    features = [area(), area(west=-7.5), area(ZONE_ORIG="OS", ZONE_DESC=" "), flat]
    result = run_source(source, store, conn, fetch=lambda: {"features": features})
    assert result.detail == {"zones": 2, "authorities": 1, "flattened": 1}
    rows = conn.execute(
        "select z.authority, z.zone, z.objective, z.plan_to::text, count(*), "
        "sum(ST_Area(a.boundary)) / 1e6, bool_and(a.snapshot_id::text = %s) "
        "from dw.zoning z join dw.zoning_area a on a.zoning_id = z.id "
        "group by z.id order by z.id",
        (result.run_id,),
    ).fetchall()
    assert [(*r[:5], r[6]) for r in rows] == [
        ("Meath", "A2", "To provide for homes", "2027-12-31", 2, True),
        ("Meath", "OS", None, "2027-12-31", 1, True),
    ]
    assert rows[0][5] == pytest.approx(2 * 0.747, rel=0.02)
    assert conn.execute("select count(*) from dw.zoning").fetchone() == (2,)  # Louth is gone
    assert conn.execute("select count(*) from dw.source where name = 'zoning'").fetchone() == (0,)
