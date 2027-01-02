/** Words and numbers for a place's headline figures: the same facts its sections show, never new ones. */

import type { ApplicationStats, Brief, CommencementStats, Prices } from "./api/client";
import { monthLabel } from "./components/planningText";
import { areaTitle, price } from "./components/priceText";
import type { Resource } from "./useResource";

const fmt = new Intl.NumberFormat("en-IE");

export type Figure = {
  id: string;
  value: string;
  label: string;
  detail: string;
};

/** A fact keeps its place while its data loads, and says so when it could not be loaded. */
function waiting(r: Resource<unknown>, id: string, label: string): Figure {
  return r.kind === "error"
    ? { id, value: "Not available", label, detail: "could not be loaded" }
    : { id, value: "…", label, detail: "loading" };
}

/** Three facts for Ireland or a county, each pointing at the section it comes from. */
export function headlineFigures(
  apps: Resource<ApplicationStats>,
  starts: Resource<CommencementStats>,
  prices: Resource<Prices>,
): Figure[] {
  return [
    apps.kind === "ready"
      ? {
          id: "activity",
          value: fmt.format(apps.data.totals.total),
          label: apps.data.residential ? "residential applications, 12 months" : "planning applications, 12 months",
          detail: `${fmt.format(apps.data.totals.granted)} granted so far`,
        }
      : waiting(apps, "activity", "planning applications, 12 months"),
    startsFigure(starts),
    medianFigure(prices, "prices-title"),
  ];
}

/** A brief's four facts, always in the same places, from data it already fetched. */
export function townFigures(
  brief: Resource<Brief>,
  starts: Resource<CommencementStats>,
  prices: Resource<Prices>,
): Figure[] {
  return [decisionsFigure(brief), startsFigure(starts), protectedFigure(brief), medianFigure(prices, "prices")];
}

function decisionsFigure(brief: Resource<Brief>): Figure {
  if (brief.kind !== "ready") return waiting(brief, "precedents", "residential applications granted");
  const p = brief.data.precedents;
  const sparse = p.sparse_units ?? [];
  // A council that rarely states homes leaves its schemes out of the residential counts, so a grant
  // count would be a false zero: the fact gives every application and names the council instead.
  return sparse.length
    ? {
        id: "precedents",
        value: fmt.format(p.all_applications),
        label: `planning applications, ${p.years} years`,
        detail: sparse.map((s) => `${s.authority} states homes on ${s.share}% of applications`).join("; "),
      }
    : {
        id: "precedents",
        value: fmt.format(p.residential.granted),
        label: `residential applications granted, ${p.years} years`,
        detail: `${fmt.format(p.residential.refused)} refused, ${fmt.format(p.residential.pending)} pending`,
      };
}

function startsFigure(starts: Resource<CommencementStats>): Figure {
  const label = "homes started, 12 months";
  if (starts.kind !== "ready") return waiting(starts, "building", label);
  const { homes, notices } = starts.data.totals;
  return {
    id: "building",
    value: fmt.format(homes),
    label,
    detail: `${fmt.format(notices)} commencement notices`,
  };
}

function protectedFigure(brief: Resource<Brief>): Figure {
  const label = "protected sites within 1 km";
  if (brief.kind !== "ready") return waiting(brief, "protected", label);
  const { sites } = brief.data.protected;
  return {
    id: "protected",
    value: fmt.format(sites.filter((s) => s.band === "touches" || s.band === "1km").length),
    label,
    detail: `${fmt.format(sites.length)} within 5 km`,
  };
}

/** The first area with a published median, as a fact pointing at section ``id``. */
function medianFigure(prices: Resource<Prices>, id: string): Figure {
  const label = "median sale price";
  if (prices.kind !== "ready") return waiting(prices, id, label);
  const area = prices.data.areas.find((a) => a.latest?.median != null);
  if (!area?.latest) return { id, value: "Not published", label, detail: "no recent median for this area" };
  return {
    id,
    value: price(area.latest.median),
    label,
    detail: `${areaTitle(area)}, ${monthLabel(area.latest.month)}`,
  };
}
