import { type ReactNode, useId } from "react";

import { monthLabel } from "./planningText";

const fmt = new Intl.NumberFormat("en-IE");
const W = 640;
const H = 160;
const GAP = 8;

type Bar = { month: string; value: number; title: string };

/** One bar a month. The month still filling in is hatched: a mark, not a paler colour. ``children``: its table. */
export function MonthBars({ label, bars, children }: { label: string; bars: Bar[]; children: ReactNode }) {
  const hatch = useId();
  const max = Math.max(1, ...bars.map((b) => b.value));
  const current = new Date().toISOString().slice(0, 7);
  const slot = W / bars.length;
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H + 32}`} role="img" aria-label={label}>
        <defs>
          <pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" stroke="currentColor" strokeWidth="3" />
          </pattern>
        </defs>
        <line x1="0" x2={W} y1={H} y2={H} className="chart-axis" />
        {bars.map((b, i) => {
          const isPartial = b.month === current;
          const isLast = i === bars.length - 1;
          const h = b.value ? Math.max((b.value / max) * (H - 32), 2) : 0;
          return (
            <g key={b.month}>
              <rect x={i * slot} y="0" width={slot} height={H} fill="transparent">
                <title>{`${monthLabel(b.month)}${isPartial ? " so far" : ""}: ${b.title}`}</title>
              </rect>
              <rect
                x={i * slot + GAP / 2}
                y={H - h}
                width={slot - GAP}
                height={h}
                className="chart-bar"
                fill={isPartial ? `url(#${hatch})` : "currentColor"}
              />
              {(bars.length - 1 - i) % 3 === 0 && ( // every third month, counted back from the latest
                <text
                  x={isLast ? W : i * slot + slot / 2}
                  y={H + 24}
                  textAnchor={isLast ? "end" : "middle"}
                  className="chart-label"
                >
                  {monthLabel(b.month)}
                </text>
              )}
              {b.value === max && bars.findIndex((x) => x.value === max) === i && (
                <text x={i * slot + slot / 2} y={H - h - 8} textAnchor="middle" className="chart-label">
                  {fmt.format(max)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <details className="more">
        <summary>Show as a table</summary>
        {children}
      </details>
    </figure>
  );
}
