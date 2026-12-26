import json
import urllib.error

import pytest

from dwellwise_pipeline.arcgis import FetchError, Layer, fetch_features, http_get


def feature(n: int) -> dict:
    return {"type": "Feature", "properties": {"ID": n}, "geometry": {"type": "Point", "coordinates": [0, 0]}}


class FakeService:
    def __init__(self, responses: list):
        self.responses = list(responses)
        self.urls: list[str] = []

    def __call__(self, url: str) -> bytes:
        self.urls.append(url)
        response = self.responses.pop(0)
        if isinstance(response, Exception):
            raise response
        return json.dumps(response).encode()


def no_sleep(_seconds: float) -> None:
    pass


def test_pages_until_the_service_says_there_is_no_more():
    service = FakeService(
        [
            {"features": [feature(1), feature(2)], "exceededTransferLimit": True},
            {"features": [feature(3)], "properties": {"exceededTransferLimit": False}},
        ]
    )
    result = fetch_features(
        "https://example.test/0", ["ID"], "ID", opener=service, sleep=no_sleep, page_size=2
    )
    assert [f["properties"]["ID"] for f in result["features"]] == [1, 2, 3]
    assert "resultOffset=0" in service.urls[0] and "resultOffset=2" in service.urls[1]
    assert "orderByFields=ID" in service.urls[0]


def test_a_pending_or_error_body_is_retried_and_never_returned():
    pending = {"message": "Up to date download file is being generated.", "status": "Pending"}
    service = FakeService([pending, {"error": {"code": 500}}, {"features": [feature(1)]}])
    result = fetch_features("https://example.test/0", ["ID"], "ID", opener=service, sleep=no_sleep)
    assert len(result["features"]) == 1
    assert len(service.urls) == 3


def test_gives_up_after_seven_bad_answers():
    service = FakeService([*[{"status": "Pending"}] * 5, OSError("reset"), ValueError("bad json")])
    with pytest.raises(FetchError, match="after 7 attempts"):
        fetch_features("https://example.test/0", ["ID"], "ID", opener=service, sleep=no_sleep)


def test_refuses_plain_http():
    with pytest.raises(FetchError, match="non-HTTPS"):
        http_get("http://example.test/")


def test_the_where_filter_is_sent_to_the_service():
    service = FakeService([{"type": "FeatureCollection", "features": [feature(1)]}])
    fetch_features(
        "https://x/0", ["ID"], "ID", "ReceivedDate >= DATE '2020-01-01'", opener=service, sleep=no_sleep
    )
    assert "where=ReceivedDate+%3E%3D+DATE+%272020-01-01%27" in service.urls[0]


def test_simplification_is_requested_only_when_asked():
    service = FakeService([{"features": [feature(1)]}, {"features": [feature(1)]}])
    fetch_features("https://example.test/0", ["ID"], "ID", "1=1", 0.0001, opener=service, sleep=no_sleep)
    fetch_features("https://example.test/0", ["ID"], "ID", opener=service, sleep=no_sleep)
    assert "maxAllowableOffset=0.0001" in service.urls[0]
    assert "maxAllowableOffset" not in service.urls[1]


def test_a_layer_asks_for_its_own_fields_order_filter_and_simplification():
    service = FakeService([{"features": [feature(1)]}])
    layer = Layer("https://example.test/3", ("ID", "NAME"), "OBJECTID", "ID > 5", 0.0001)
    assert layer(opener=service, sleep=no_sleep)["features"] == [feature(1)]
    (url,) = service.urls
    assert url.startswith("https://example.test/3/query?")
    for part in (
        "outFields=ID%2CNAME",
        "orderByFields=OBJECTID",
        "where=ID+%3E+5",
        "maxAllowableOffset=0.0001",
    ):
        assert part in url


def test_keyset_paging_asks_for_the_rows_after_the_last_one_seen():
    service = FakeService(
        [
            {"features": [feature(1), feature(7)], "properties": {"exceededTransferLimit": True}},
            {"features": [feature(9)]},
        ]
    )
    layer = Layer("https://example.test/0", ("ID",), "ID", "A = 1 OR B = 2", keyset=True)
    assert [f["properties"]["ID"] for f in layer(opener=service, sleep=no_sleep)["features"]] == [1, 7, 9]
    assert "where=A+%3D+1+OR+B+%3D+2&" in service.urls[0]
    assert "where=%28A+%3D+1+OR+B+%3D+2%29+AND+ID+%3E+7&" in service.urls[1]  # the filter still holds
    assert all("resultOffset=0" in url for url in service.urls)


def test_a_spent_quota_is_waited_out_and_other_failures_are_retried_quickly():
    waits: list[float] = []
    body = {"error": {"code": 429, "message": "Too many requests."}}
    http = urllib.error.HTTPError("https://example.test/0", 429, "Too Many Requests", None, None)
    for responses, expected in (
        ([body, {"error": {"code": 400}}, {"features": []}], [60, 2]),
        ([http, OSError("reset"), {"features": []}], [60, 2]),
    ):
        waits.clear()
        fetch_features(
            "https://example.test/0", ["ID"], "ID", opener=FakeService(responses), sleep=waits.append
        )
        assert waits == expected


def test_an_outage_of_up_to_a_minute_is_waited_out():
    waits: list[float] = []
    failing = [{"error": {"code": 400, "message": ""}}] * 6
    service = FakeService([*failing, {"features": [feature(1)]}])
    result = fetch_features("https://example.test/0", ["ID"], "ID", opener=service, sleep=waits.append)
    assert len(result["features"]) == 1
    assert waits == [1, 2, 4, 8, 16, 32]
