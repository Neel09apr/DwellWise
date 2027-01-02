import type { Prices } from "../api/client";
import { monthLabel } from "./planningText";
import { price } from "./priceText";

type Month = Prices["areas"][number]["months"][number];

const LEFT = 88; // room for the scale's labels, on a phone too
const RIGHT = 632;
const TOP = 16;
const BASE = 160;

/** The runs of months with a published median: an unpublished month breaks the line, never drawn through. */
export function medianRuns(months: Month[]): { i: number; median: number }[][] {
  const runs: { i: number; median: number }[][] = [[]];
  months.forEach((m, i) => {
    if (m.median == null) runs.push([]);
    else runs.at(-1)?.push({ i, median: m.median });
  });
  return runs.filter((r) => r.length > 0);
}

/** Median sale price by month, on a scale that starts at zero; the latest month is the marked point. */
export function PriceLine({ months, area }: { months: Month[]; area: string }) {
  const runs = medianRuns(months);
  const points = runs.flat();
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last || first === last) return null;
  const max = Math.max(...points.map((p) => p.median));
  const x = (i: number) => LEFT + ((i - first.i) / (last.i - first.i)) * (RIGHT - LEFT);
  const y = (v: number) => BASE - (v / max) * (BASE - TOP);
  const slot = (RIGHT - LEFT) / (last.i - first.i);
  return (
    <svg
      className="price-line"
      viewBox="0 0 640 192"
      role="img"
      aria-label={`Median sale price in ${area} by month, ${price(first.median)} to ${price(last.median)}`}
    >
      <line x1={LEFT} x2={RIGHT} y1={TOP} y2={TOP} className="chart-axis" />
      <line x1={LEFT} x2={RIGHT} y1={BASE} y2={BASE} className="chart-axis" />
      <text x="0" y={TOP + 5} className="chart-label">
        {`€${Math.round(max / 1000)}k`}
      </text>
      <text x="0" y={BASE + 5} className="chart-label">
        €0
      </text>
      <text x={LEFT} y="184" className="chart-label">
        {monthLabel(months[first.i]?.month ?? "")}
      </text>
      <text x="640" y="184" textAnchor="end" className="chart-label">
        {monthLabel(months[last.i]?.month ?? "")}
      </text>
      {runs.map((run) => (
        <polyline
          key={run[0]?.i}
          points={(run.length > 1 ? run : [...run, ...run]).map((p) => `${x(p.i)},${y(p.median)}`).join(" ")}
          className="price-run"
        />
      ))}
      <circle cx={x(last.i)} cy={y(last.median)} r="6" className="price-latest" />
      {points.map((p) => (
        <rect key={p.i} x={x(p.i) - slot / 2} y="0" width={slot} height={BASE} fill="transparent">
          <title>{`${monthLabel(months[p.i]?.month ?? "")}: ${price(p.median)}`}</title>
        </rect>
      ))}
    </svg>
  );
}
