import { expect, it } from "vitest";

import { medianRuns } from "./PriceLine";

const month = (median: number | null) => ({ month: "2026-01", sales: 1, median, new_sales: null, new_median: null });

it("breaks the line at a month with no published median, and keeps each month's place", () => {
  expect(medianRuns([300, null, null, 310, 320, null].map(month))).toEqual([
    [{ i: 0, median: 300 }],
    [
      { i: 3, median: 310 },
      { i: 4, median: 320 },
    ],
  ]);
  expect(medianRuns([month(null)])).toEqual([]);
});
