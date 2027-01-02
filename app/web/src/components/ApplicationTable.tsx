import { useState } from "react";

import type { Brief } from "../api/client";
import { nextSort, type SortState, sortRows } from "../sortText";
import { dayLabel as day } from "../text";
import { decisionLabel } from "./planningText";
import { distanceLabel } from "./protectedText";
import { SortHeader, sortMessage } from "./SortHeader";
import { TableRegion } from "./TableRegion";

const FIGURES = [
  { key: "granted", label: "Granted" },
  { key: "refused", label: "Refused" },
  { key: "pending", label: "Pending" },
  { key: "withdrawn", label: "Withdrawn" },
  { key: "other", label: "Other" },
] as const;

const fmt = new Intl.NumberFormat("en-IE");
const FIRST = 5; // applications shown before "Show all"
const NO_LINKS = "Dublin City Council"; // publishes no links to its files

/** How many applications were decided each way: counts, never a rate. */
export function DecisionFacts({ counts }: { counts: Brief["precedents"]["residential"] }) {
  return (
    <dl className="facts">
      {FIGURES.map((f) => (
        <div key={f.key}>
          <dt>{f.label}</dt>
          <dd>{fmt.format(counts[f.key])}</dd>
        </div>
      ))}
    </dl>
  );
}

const COLUMNS = [
  { key: "received", label: "Received", type: "text", className: undefined },
  { key: "application_number", label: "Reference", type: "text", className: "wording" },
  { key: "decision", label: "Decision", type: "text", className: "wording" },
  { key: "units_stated", label: "Dwellings", type: "number", className: undefined },
  { key: "distance_m", label: "Distance", type: "number", className: undefined }, // from a marked location only
] as const;

/** An application in a town's brief, or near a marked location (then with its distance). */
export type Application = Brief["precedents"]["recent"][number] & { distance_m?: number };
const homes = (a: Application) => a.units_stated || 1; // residential with no units stated: a one-off house
const cell = (a: Application, key: (typeof COLUMNS)[number]["key"]) =>
  key === "decision" ? decisionLabel(a.decision, a.decision_class) : key === "units_stated" ? homes(a) : a[key];

/** The council's page for the file, opened in a new tab; the API keeps only plain http(s) addresses. */
function Reference({ a }: { a: Application }) {
  if (!a.link || !/^https?:\/\//i.test(a.link)) return <>{a.application_number}</>;
  return (
    <a href={a.link} target="_blank" rel="noopener noreferrer">
      {a.application_number}
      <span className="sr-only"> (the council's file, opens in a new tab)</span>
    </a>
  );
}

type Props = { rows: Application[]; where: string; distance?: boolean };

/** The recent applications, sortable by any column; the first five show until "Show all". */
export function ApplicationTable({ rows, where, distance = false }: Props) {
  const [sort, setSort] = useState<SortState>(null);
  const [all, setAll] = useState(false);
  const columns = COLUMNS.filter((c) => distance || c.key !== "distance_m");
  const column = columns.find((c) => c.key === sort?.key);
  const sorted = sort && column ? sortRows(rows, (a) => cell(a, column.key), column.type, sort.direction) : rows;
  const shown = all ? sorted : sorted.slice(0, FIRST);
  return (
    <>
      <TableRegion label="Recent residential applications">
        <table className="counts">
          <caption className="sr-only">Recent residential applications {where}</caption>
          <thead>
            <tr>
              {columns.map((c) => (
                <SortHeader
                  key={c.key}
                  label={c.label}
                  column={c.key}
                  sort={sort}
                  className={c.className}
                  onSort={(k) => setSort((s) => nextSort(s, k))}
                />
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((a) => (
              <tr key={`${a.authority}/${a.application_number}`}>
                <th scope="row">{day(a.received)}</th>
                <td className="wording">
                  <Reference a={a} />
                </td>
                <td className="wording">{decisionLabel(a.decision, a.decision_class)}</td>
                <td>{homes(a)}</td>
                {distance && <td>{distanceLabel(a.distance_m ?? 0, "On the location")}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </TableRegion>
      {rows.length > FIRST && (
        <button type="button" className="text-button" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? "Show the newest five" : `Show all ${rows.length} applications`}
        </button>
      )}
      {rows.some((a) => a.authority === NO_LINKS) && (
        <p className="note">
          {NO_LINKS} publishes no links to its planning files; search its references on its own site.
        </p>
      )}
      <p role="status" className="sr-only">
        {sortMessage(column?.label, sort, shown.length)}
      </p>
    </>
  );
}
