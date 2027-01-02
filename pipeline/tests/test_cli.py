from dwellwise_pipeline.__main__ import parse_args
from dwellwise_pipeline.sources import SOURCES


def test_run_with_no_sources_means_every_nightly_one_in_order():
    assert parse_args(["run", "--dry-run"]).sources == [
        name for name in SOURCES if name not in ("radon", "zoning")
    ]
    assert parse_args(["run", "radon"]).sources == ["radon"]


def test_run_keeps_the_sources_it_is_given():
    assert parse_args(["run", "settlements"]).sources == ["settlements"]


def test_prune_keeps_a_week_unless_told_otherwise():
    assert parse_args(["prune"]).keep_days == 7
    assert parse_args(["prune", "--keep-days", "3"]).keep_days == 3
