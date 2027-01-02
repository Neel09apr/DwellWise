import { describe, expect, it } from "vitest";

import type { ApplicationStats, Brief, CommencementStats, Prices } from "./api/client";
import { headlineFigures, townFigures } from "./overviewText";

const ok = <T,>(data: T) => ({ kind: "ready" as const, data });
const loading = { kind: "loading" as const };
const failed = { kind: "error" as const, message: "down" };

const counts = {
  granted: 7000,
  refused: 900,
  pending: 2000,
  withdrawn: 100,
  other: 50,
  total: 10050,
};
const apps = {
  residential: null,
  totals: counts,
} as unknown as ApplicationStats;
const starts = {
  totals: { notices: 1234, homes: 30500 },
} as unknown as CommencementStats;
const month = (m: string, median: number | null) => ({
  month: m,
  sales: 10,
  median,
  new_sales: null,
  new_median: null,
});
const prices = {
  areas: [
    {
      kind: "region",
      code: "39",
      name: "Cork City",
      latest: null,
      sales_12_months: 0,
      months: [],
    },
    {
      kind: "region",
      code: "40",
      name: "Cork County",
      latest: month("2026-09", 340000),
      sales_12_months: 9,
      months: [],
    },
  ],
} as unknown as Prices;

describe("a place's headline figures", () => {
  it("gives applications, homes started and the first area with a median, each pointing at its section", () => {
    expect(headlineFigures(ok(apps), ok(starts), ok(prices))).toEqual([
      {
        id: "activity",
        value: "10,050",
        label: "planning applications, 12 months",
        detail: "7,000 granted so far",
      },
      {
        id: "building",
        value: "30,500",
        label: "homes started, 12 months",
        detail: "1,234 commencement notices",
      },
      {
        id: "prices-title",
        value: "€340,000",
        label: "median sale price",
        detail: "Cork County, Sep 2026",
      },
    ]);
  });

  it("says residential when the planning figures are residential only", () => {
    const [first] = headlineFigures(ok({ ...apps, residential: true }), loading, loading);
    expect(first?.label).toBe("residential applications, 12 months");
  });

  it("passes over an area with no median, and says so when none has one", () => {
    const unpublished = {
      areas: [{ ...prices.areas[1], name: "Suppressed", latest: month("2026-10", null) }, prices.areas[1]],
    } as unknown as Prices;
    expect(headlineFigures(loading, loading, ok(unpublished))[2]?.detail).toBe("Cork County, Sep 2026");
    const none = { areas: [prices.areas[0]] } as unknown as Prices;
    expect(headlineFigures(loading, loading, ok(none))[2]?.value).toBe("Not published");
  });
});

describe("a brief's summary figures", () => {
  const decisions = { granted: 12, refused: 3, pending: 2, withdrawn: 0, other: 1, total: 18 };
  const site = (band: string) => ({ designation: "SAC", site_code: band, name: band, url: null, distance_m: 0, band });
  const brief = {
    precedents: { years: 4, residential: decisions },
    protected: { sites: [site("touches"), site("1km"), site("5km")] },
  } as unknown as Brief;

  it("gives grants, homes started, protected sites within 1 km and the area's price, each pointing at its section", () => {
    expect(townFigures(ok(brief), ok(starts), ok(prices))).toEqual([
      {
        id: "precedents",
        value: "12",
        label: "residential applications granted, 4 years",
        detail: "3 refused, 2 pending",
      },
      { id: "building", value: "30,500", label: "homes started, 12 months", detail: "1,234 commencement notices" },
      { id: "protected", value: "2", label: "protected sites within 1 km", detail: "3 within 5 km" },
      { id: "prices", value: "€340,000", label: "median sale price", detail: "Cork County, Sep 2026" },
    ]);
  });

  it("gives every application, not a false zero, where a council rarely states homes", () => {
    const sparse = {
      ...brief,
      precedents: {
        years: 4,
        residential: { ...decisions, granted: 0 },
        all_applications: 640,
        sparse_units: [{ authority: "Cork County Council", share: 2 }],
      },
    } as unknown as Brief;
    expect(townFigures(ok(sparse), loading, loading)[0]).toEqual({
      id: "precedents",
      value: "640",
      label: "planning applications, 4 years",
      detail: "Cork County Council states homes on 2% of applications",
    });
  });

  it("keeps every fact in its place while data loads or fails, never showing a zero", () => {
    const places = ["precedents", "building", "protected", "prices"];
    const waiting = townFigures(loading, loading, loading);
    expect(waiting.map((f) => [f.id, f.value])).toEqual(places.map((id) => [id, "…"]));
    const broken = townFigures(failed, ok(starts), failed);
    expect(broken.map((f) => f.id)).toEqual(places);
    expect(broken.map((f) => f.value)).toEqual(["Not available", "30,500", "Not available", "Not available"]);
  });
});
