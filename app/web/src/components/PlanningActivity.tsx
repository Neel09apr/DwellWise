import { useState } from "react";
import { Link } from "react-router-dom";

import type { ApplicationStats } from "../api/client";
import { countySlug, dayLabel, titleCase } from "../text";
import { nextSort, type SortState, sortRows } from "../sortText";
import type { Resource } from "../useResource";
import { MonthBars } from "./MonthBars";
import { monthLabel } from "./planningText";
import { SortHeader, sortMessage } from "./SortHeader";
import { Failure, Loading } from "./Status";
import { TableRegion } from "./TableRegion";

const FIGURES = [
  { key: "granted", label: "Granted" },
  { key: "refused", label: "Refused" },
  { key: "pending", label: "Pending" },
  { key: "withdrawn", label: "Withdrawn" },
  { key: "other", label: "Other" },
] as const;

const fmt = new Intl.NumberFormat("en-IE");

type Props = {
  stats: Resource<ApplicationStats>;
  national: boolean;
  residential: boolean;
  onResidential: (residential: boolean) => void;
};

/** Planning applications for Ireland, or one county: figures, a monthly chart, and (for Ireland) each county. */
export function PlanningActivity({ stats, national, residential, onResidential }: Props) {
  return (
    <section aria-labelledby="activity">
      <div className="panel-head">
        <h2 id="activity">
          Planning applications, last 12 months
        </h2>
        <label className="toggle">
          <input type="checkbox" checked={residential} onChange={(e) => onResidential(e.target.checked)} />
          Residential only
        </label>
      </div>
      {stats.kind === "loading" && <Loading what="planning applications" />}
      {stats.kind === "error" && <Failure message={stats.message} />}
      {stats.kind === "ready" && <Figures stats={stats.data} national={national} />}
    </section>
  );
}

function Figures({ stats, national }: { stats: ApplicationStats; national: boolean }) {
  const { totals } = stats;
  return (
    <>
      <p className="headline">
        <span className="headline-number">{fmt.format(totals.total)}</span>
        {stats.residential ? " residential applications" : " applications"} received
      </p>
      <dl className="facts">
        {FIGURES.map((f) => (
          <div key={f.key}>
            <dt>{f.label}</dt>
            <dd>{fmt.format(totals[f.key])}</dd>
          </div>
        ))}
      </dl>
      <MonthChart months={stats.months} />
      {national && <CountyTable counties={stats.counties} />}
      <p className="note">
        Counted by the month received and the decision as it stands now; the current month, hatched, is still filling
        in. “Other” covers invalid, exempt and split decisions.{" "}
        {stats.residential && "Residential means the application states new dwellings. "}
        {stats.newest_received &&
          `The national dataset runs to ${dayLabel(stats.newest_received)}: councils publish with a delay. `}
        {stats.captured_at && `Captured ${dayLabel(stats.captured_at)}. `}
        {stats.attribution}
      </p>
    </>
  );
}

/** Applications received per month, with each month's decisions in the table. */
function MonthChart({ months }: { months: ApplicationStats["months"] }) {
  const bars = months.map((m) => ({
    month: m.month,
    value: m.total,
    title: `${fmt.format(m.total)} received, ${fmt.format(m.granted)} granted`,
  }));
  return (
    <MonthBars label="Applications received per month" bars={bars}>
      <table>
        <thead>
          <tr>
            <th scope="col">Month</th>
            <th scope="col">Received</th>
            <th scope="col">Granted</th>
            <th scope="col">Refused</th>
          </tr>
        </thead>
        <tbody>
          {months.map((m) => (
            <tr key={m.month}>
              <th scope="row">{monthLabel(m.month)}</th>
              <td>{fmt.format(m.total)}</td>
              <td>{fmt.format(m.granted)}</td>
              <td>{fmt.format(m.refused)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </MonthBars>
  );
}

const COUNTY_COLUMNS = [
  { key: "county", label: "County", type: "text" },
  { key: "total", label: "Received", type: "number" },
  { key: "granted", label: "Granted", type: "number" },
  { key: "refused", label: "Refused", type: "number" },
  { key: "pending", label: "Pending", type: "number" },
] as const;

type CountyRow = ApplicationStats["counties"][number];

function CountyTable({ counties }: { counties: ApplicationStats["counties"] }) {
  const [sort, setSort] = useState<SortState>(null);
  const column = COUNTY_COLUMNS.find((c) => c.key === sort?.key);
  const rows =
    sort && column ? sortRows(counties, (c: CountyRow) => c[column.key], column.type, sort.direction) : counties;
  return (
    <details className="more">
      <summary>Show each county</summary>
      <TableRegion label="Planning applications by county">
        <table className="counts">
          <caption className="sr-only">Planning applications by county, last 12 months</caption>
          <thead>
            <tr>
              {COUNTY_COLUMNS.map((c) => (
                <SortHeader
                  key={c.key}
                  label={c.label}
                  column={c.key}
                  sort={sort}
                  onSort={(k) => setSort((s) => nextSort(s, k))}
                />
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.county}>
                <th scope="row">
                  <Link to={`/counties/${countySlug(c.county)}`}>{titleCase(c.county)}</Link>
                </th>
                <td>{fmt.format(c.total)}</td>
                <td>{fmt.format(c.granted)}</td>
                <td>{fmt.format(c.refused)}</td>
                <td>{fmt.format(c.pending)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableRegion>
      <p role="status" className="sr-only">
        {sortMessage(column?.label, sort, rows.length)}
      </p>
    </details>
  );
}
