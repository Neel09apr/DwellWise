"""Planning and building activity for Ireland, a county or a town: applications received per month by
decision class, homes whose construction started, and schemes of five homes or more on a map.

Each function makes one database round trip and fills every month of the range, so a quiet month shows
as zero rather than missing. ``Place`` has resolved the place before any of them runs.
"""

from __future__ import annotations

from . import repositories as repo
from .months import Months
from .place import Place
from .schemas import (
    ApplicationStats,
    CommencementMonth,
    CommencementStats,
    CountyCounts,
    DecisionCounts,
    DevelopmentFeature,
    DevelopmentProperties,
    Developments,
    HomesCount,
    MonthCounts,
    PointGeometry,
    Scheme,
    UnitReporting,
)

# Planning applications

CLASSES = ("granted", "refused", "pending", "withdrawn", "other")
PLANNING_ATTRIBUTION = (
    "National Planning Applications, Department of Housing, Local Government and Heritage. CC BY 4.0."
)


def _counts(rows: list[dict]) -> dict:
    counts = dict.fromkeys(CLASSES, 0)
    for r in rows:
        counts[r["decision_class"]] += r["n"]
    return {**counts, "total": sum(counts.values())}


def application_stats(conn, place: Place, residential: bool | None, months: Months) -> ApplicationStats:
    """Ireland, a county or a town (``Place`` has resolved it). Each county in scope gets a row; for a
    town, its own county's row holds the town's counts."""
    data = repo.application_stats_data(
        conn, place.county, place.settlement, residential, months.first, months.end
    )
    rows = data["rows"]
    by_month = [MonthCounts(month=m, **_counts([r for r in rows if r["month"] == m])) for m in months.each()]

    counties = [
        CountyCounts(county=n, **_counts([r for r in rows if r["county"] == n])) for n in place.counties
    ]

    return ApplicationStats(
        county=place.asked_county,
        settlement=place.settlement,
        settlement_name=place.settlement_name,
        residential=residential,
        from_month=months.from_label,
        to_month=months.to_label,
        captured_at=data["captured_at"],
        newest_received=data.get("newest_received"),
        attribution=PLANNING_ATTRIBUTION,
        totals=DecisionCounts(**_counts(rows)),
        months=by_month,
        counties=counties,
    )


# Construction starts

COMMENCEMENT_ATTRIBUTION = (
    "Building Commencement and Completion Data, National Building Control Office. CC BY 4.0."
)
NAMED_FROM = 5  # the pipeline keeps project names only from this size; list nothing smaller


def commencement_stats(conn, place: Place, months: Months) -> CommencementStats:
    """Ireland, a county or a settlement (``Place`` has resolved it)."""
    data = repo.commencement_data(
        conn, place.asked_county, place.settlement, months.first, months.end, NAMED_FROM
    )

    found = {m["month"]: m for m in data["months"]}
    zero = {"notices": 0, "homes": 0}
    by_month = [
        CommencementMonth(month=m, notices=found.get(m, zero)["notices"], homes=found.get(m, zero)["homes"])
        for m in months.each()
    ]

    return CommencementStats(
        county=place.asked_county,
        settlement=place.settlement,
        from_month=months.from_label,
        to_month=months.to_label,
        captured_at=data["captured_at"],
        newest_submitted=data["newest_submitted"],
        attribution=COMMENCEMENT_ATTRIBUTION,
        totals=HomesCount(notices=sum(m.notices for m in by_month), homes=sum(m.homes for m in by_month)),
        last_7_days=HomesCount(**data["last_7_days"]),
        months=by_month,
        recent_schemes=[Scheme(**s) for s in data["recent_schemes"]],
    )


# The map of schemes

DAYS = 365
SPARSE_BELOW = 10  # percent of applications stating units, under which a council is named


def developments(conn, place: Place) -> Developments:
    """Ireland, a county or a town (``Place`` has resolved it). Nothing below ``NAMED_FROM`` homes."""
    name = place.asked_county  # a town is filtered by its own code: some cross a county border
    data = repo.development_points(conn, name, place.settlement, NAMED_FROM, DAYS, SPARSE_BELOW)
    features = [
        DevelopmentFeature(
            geometry=PointGeometry(coordinates=[float(p["lng"]), float(p["lat"])]),
            properties=DevelopmentProperties(**{k: v for k, v in p.items() if k not in ("lng", "lat")}),
        )
        for p in data["points"]
    ]
    return Developments(
        county=name,
        min_homes=NAMED_FROM,
        attribution=[COMMENCEMENT_ATTRIBUTION, PLANNING_ATTRIBUTION],
        sparse_units=[UnitReporting(**u) for u in data["sparse_units"]],
        features=features,
    )
