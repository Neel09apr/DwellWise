"""Screening a location the user marks (DESIGN.md §17, M18): the record within 1 km of it.

From data already loaded: the town it is in or nearest to, protected sites, recorded monuments, radon
areas, zoning, and planning applications by scheme size; then the questions those findings raise for the
council's section 247 meeting, written by code. It describes the location's surroundings; it never says
whether permission would be granted and never values the land. The location is not stored, logged or
cached: it travels in the request body and is snapped to a 10 m grid before any query.
"""

from __future__ import annotations

import json
from datetime import date
from urllib.parse import quote

from . import repositories as repo
from .activity import CLASSES, SPARSE_BELOW
from .activity import PLANNING_ATTRIBUTION as ATTRIBUTION
from .brief import HOMES, PRECEDENT_YEARS, PROTECTED_ATTRIBUTION, RECENT_LIMIT, Size, band, years_before
from .schemas import (
    DecisionCounts,
    MeetingQuestion,
    Monument,
    Monuments,
    NearbyApplication,
    NearbyApplications,
    ProtectedSite,
    ProtectedSites,
    Radon,
    RadonArea,
    Screen,
    ScreenRequest,
    ScreenSettlement,
    UnitReporting,
    Zone,
    Zoning,
)

DECIMALS = 4  # longitude and latitude to about 10 m before the query; ITM snaps to 10 m after
NEAR_M = 1000  # one radius for every layer
TOWN_M = 10_000  # beyond this, no town is named: only the county
MAX_AREA_M2 = 2_000_000  # 200 ha, about a township
PENDING_LAYERS = ["landslide"]
ZONING_ATTRIBUTION = (
    "Generalised Zoning Types, Department of Housing, Local Government and Heritage. CC BY 4.0."
)
OBJECTIVE_CUT = 255  # the source cuts a longer objective here, mid-sentence
RADON_ATTRIBUTION = (
    "Radon Risk Map of Ireland (26 December 2026), Environmental Protection Agency. CC BY 4.0."
)
RADON_GAP_M = 100  # simplified areas can leave thin gaps between them; a wider one is a real blank on the map
MONUMENT_ATTRIBUTION = "Sites and Monuments Record, National Monuments Service. CC BY 4.0."
MONUMENT_RECORD = (  # the Historic Environment Viewer at one record, as the Service links it
    "https://heritagedata.maps.arcgis.com/apps/webappviewer/index.html"
    "?id=0c9eb9575b544081b0d296436d8f60f8&query=18a4b61b268-layer-9%2CSMRS%2C"
)
REGISTER = (
    "https://www.water.ie/connections/developer-services/capacity-registers/"
    "wastewater-treatment-capacity-register"
)
NOTE = (
    "Describes the public record around the location you marked, not the site itself. It is not "
    "planning advice and does not predict a decision. Take the questions to the council's pre-planning "
    "(section 247) meeting."
)


class Refused(ValueError):
    """The location cannot be screened; the message says why, in words for the user."""


def screen(conn, request: ScreenRequest, today: date) -> Screen:
    location = request.location
    if location.type == "Polygon" and location.coordinates[0][0] != location.coordinates[0][-1]:
        raise Refused("A boundary must end where it starts.")
    size = Size(request.size) if request.size else None
    since = years_before(today, PRECEDENT_YEARS)
    data = repo.site_screen(
        conn,
        rounded(location.model_dump()),
        since,
        RECENT_LIMIT,
        NEAR_M,
        TOWN_M,
        MAX_AREA_M2,
        HOMES.get(size),
        SPARSE_BELOW,
    )
    if data["area_m2"] > MAX_AREA_M2:
        raise Refused(f"A boundary can cover at most {MAX_AREA_M2 // 10_000} hectares.")
    if data["county"] is None:
        raise Refused("The location is not in any county DwellWise covers.")
    counts = {c: int(data["residential"].get(c, 0)) for c in CLASSES}
    sites = [ProtectedSite(**s, band=band(s["distance_m"])) for s in data["protected"]]
    found = data["monuments"]
    nearest = [Monument(**m, url=MONUMENT_RECORD + quote(m["smr_number"])) for m in found["nearest"]]
    return Screen(
        county=data["county"],
        settlement=ScreenSettlement(**data["settlement"]) if data["settlement"] else None,
        area_m2=data["area_m2"],
        protected=ProtectedSites(
            radius_m=NEAR_M,
            sites=sites,
            captured_at=data["protected_captured_at"],
            attribution=PROTECTED_ATTRIBUTION,
        ),
        monuments=Monuments(
            radius_m=NEAR_M,
            total=found["total"],
            nearest=nearest,
            unplaced=found["unplaced"],
            captured_at=found["captured_at"],
            attribution=MONUMENT_ATTRIBUTION,
        ),
        radon=radon([RadonArea(**a) for a in data["radon"]]),
        zoning=Zoning(
            radius_m=NEAR_M,
            covered=data["zoning"]["covered"],
            zones=[zone(z, today) for z in data["zoning"]["zones"]],
            captured_at=data["zoning"]["captured_at"],
            attribution=ZONING_ATTRIBUTION,
        ),
        applications=NearbyApplications(
            since=since,
            years=PRECEDENT_YEARS,
            radius_m=NEAR_M,
            size=size,
            residential=DecisionCounts(**counts, total=sum(counts.values())),
            all_applications=data["all_total"],
            recent=[NearbyApplication(**r) for r in data["recent"]],
            sparse_units=[UnitReporting(**u) for u in data["sparse_units"]],
            captured_at=data["captured_at"],
            attribution=ATTRIBUTION,
        ),
        questions=questions(sites, nearest, size),
        pending=PENDING_LAYERS,
        note=NOTE,
    )


def radon(areas: list[RadonArea]) -> Radon:
    """The statement for the location's own area, and any of higher risk nearby. ``areas``: nearest first."""
    own = areas[0].one_in if areas and areas[0].distance_m <= RADON_GAP_M else None
    return Radon(
        radius_m=NEAR_M,
        one_in=own,
        higher=[a for a in areas if own is None or a.one_in < own],
        attribution=RADON_ATTRIBUTION,
    )


def zone(found: dict, today: date) -> Zone:
    objective = found["objective"]
    if objective and len(objective) >= OBJECTIVE_CUT:
        objective += "…"
    ended = date.fromisoformat(found["plan_to"]) < today
    return Zone(**{**found, "objective": objective}, plan_ended=ended)


def rounded(geometry: dict) -> str:
    """GeoJSON with every coordinate at 4 decimals (about 10 m), so no finer location reaches the
    database, even as a query parameter in its logs."""
    if geometry["type"] == "Point":
        coordinates = [round(c, DECIMALS) for c in geometry["coordinates"]]
    else:
        coordinates = [[[round(c, DECIMALS) for c in p] for p in ring] for ring in geometry["coordinates"]]
    return json.dumps({"type": geometry["type"], "coordinates": coordinates})


def named(site: ProtectedSite) -> str:
    """The site with its designation, once: most published names already end with it."""
    return site.name if site.name.endswith(site.designation) else f"{site.name} ({site.designation})"


def where(distance_m: int) -> str:
    return "on the location" if distance_m <= 0 else f"{distance_m} m away"


def questions(
    sites: list[ProtectedSite], monuments: list[Monument], size: Size | None
) -> list[MeetingQuestion]:
    """One question per finding that raises one, in a fixed order. The wording is code, never the model."""
    asked = []
    european = [s for s in sites if s.designation in ("SAC", "SPA")]
    if european:
        nearest = european[0]  # sites come nearest first
        asked.append(
            MeetingQuestion(
                topic="appropriate-assessment",
                question="Is screening for appropriate assessment needed for this proposal?",
                because=f"{named(nearest)} is {where(nearest.distance_m)}.",
                link=nearest.url,
            )
        )
    if monuments:
        first = monuments[0]  # nearest first
        asked.append(
            MeetingQuestion(
                topic="archaeology",
                question="Is an archaeological assessment needed for this proposal?",
                because=f"The nearest recorded monument ({first.kind}) is {where(first.distance_m)}.",
                link=first.url,
            )
        )
    low = HOMES[size][0] if size else 0
    if low >= 10:
        asked.append(
            MeetingQuestion(
                topic="part-v",
                question="How should the scheme meet its Part V social and affordable housing obligation?",
                because="Part V applies to schemes of 10 or more homes.",
            )
        )
    if low >= 2:
        asked.append(
            MeetingQuestion(
                topic="wastewater",
                question="If the scheme connects to public wastewater, is a Confirmation of Feasibility "
                "from Uisce Éireann needed?",
                because="A scheme of 2 or more homes; Uisce Éireann's capacity register rates the "
                "treatment plant serving each town.",
                link=REGISTER,
            )
        )
    return asked
