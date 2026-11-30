import { useState } from "react";
import { useSearchParams } from "react-router-dom";

import { api, type Brief } from "../api/client";
import { asSize, countsLine, SIZES, type Size, sizePhrase, sparseLine } from "../sizeText";
import { nextSort, type SortState, sortRows } from "../sortText";
import { dayLabel } from "../text";
import { useResource } from "../useResource";
import { SortHeader, sortMessage } from "./SortHeader";
import { TableRegion } from "./TableRegion";
import { decisionLabel } from "./planningText";
import { Failure, Loading } from "./Status";

const FIGURES = [
  { key: "granted", label: "Granted" },
  { key: "refused", label: "Refused" },
  { key: "pending", label: "Pending" },
  { key: "withdrawn", label: "Withdrawn" },
  { key: "other", label: "Other" },
] as const;

const fmt = new Intl.NumberFormat("en-IE");
const day = dayLabel;
const FIRST = 5; // applications shown before "Show all"
const NO_LINKS = "Dublin City Council"; // publishes no links to its files

type Precedents = Brief["precedents"];
type Props = { code: string; town: string; precedents: Precedents };

/**
 * Brief section 02: residential planning applications in the town (F4), by scheme size (M17). The size lives in
 * the URL (?size=), so a brief can be shared or printed with it; the whole-town record comes with the brief.
 */
export function PlanningPrecedents({ code, town, precedents }: Props) {
  const [params, setParams] = useSearchParams();
  const size = asSize(params.get("size"));
  const sized = useResource<Precedents | null>(
    (signal) => (size ? api.brief(code, signal, size).then((b) => b.precedents) : Promise.resolve(null)),
    `${code}/${size ?? "all"}`,
  );
  const choose = (next: Size | null) =>
    setParams(
      (prev) => {
        const out = new URLSearchParams(prev);
        if (next) out.set("size", next);
        else out.delete("size");
        return out;
      },
      { replace: true, preventScrollReset: true },
    );

  return (
    <div className="section-body">
      <SizePicker size={size} onChoose={choose} />
      {!size ? (
        <Record p={precedents} size={null} town={town} />
      ) : sized.kind === "loading" ? (
        <Loading what={`applications for ${sizePhrase(size)}`} />
      ) : sized.kind === "error" ? (
        <Failure message={sized.message} />
      ) : (
        sized.data && <Record p={sized.data} size={size} town={town} />
      )}
    </div>
  );
}

/** One button per size; the chosen one is a black plate (a mark, never a colour) and is announced as pressed. */
function SizePicker({ size, onChoose }: { size: Size | null; onChoose: (s: Size | null) => void }) {
  const options = [{ value: null, label: "All residential" }, ...SIZES];
  return (
    <div className="size-picker" role="group" aria-label="Scheme size">
      {options.map((o) => (
        <button key={o.label} type="button" aria-pressed={size === o.value} onClick={() => onChoose(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** The counts and the list for one size (or every residential application), with what they are and are not. */
function Record({ p, size, town }: { p: Precedents; size: Size | null; town: string }) {
  const since = day(p.since);
  const what = size ? `applications for ${sizePhrase(size)}` : "residential applications";
  return (
    <>
      {p.sparse_units?.map((u) => (
        <p key={u.authority} className="size-caveat">
          {sparseLine(u.authority, u.share)}
        </p>
      ))}
      {p.residential.total === 0 ? (
        <p>
          No {what} were received within the town boundary since {since} ({fmt.format(p.all_applications)} of any kind).
        </p>
      ) : (
        <>
          <p className="headline">
            <span className="headline-number">{fmt.format(p.residential.total)}</span> {what} since {since}
          </p>
          <dl className="facts">
            {FIGURES.map((f) => (
              <div key={f.key}>
                <dt>{f.label}</dt>
                <dd>{fmt.format(p.residential[f.key])}</dd>
              </div>
            ))}
          </dl>
          {size && <p className="size-about">{countsLine(size, town, since)}</p>}
          <ApplicationTable rows={p.recent} />
        </>
      )}
      <p className="note">
        Applications received within the town boundary since {since} that state new dwellings, out of{" "}
        {fmt.format(p.all_applications)} applications of any kind. They are counted as applications, not schemes: one
        scheme can be filed more than once. This describes the town, not any site in it, and says nothing about how a
        future application would be decided. Decisions are the council's own wording; pending ones may change. A
        residential application that states no number of homes is a one-off house.{" "}
        {p.captured_at && `Captured ${day(p.captured_at)}. `}
        {p.attribution}
      </p>
    </>
  );
}

const COLUMNS = [
  { key: "received", label: "Received", type: "text", className: undefined },
  { key: "application_number", label: "Reference", type: "text", className: "wording" },
  { key: "decision", label: "Decision", type: "text", className: "wording" },
  { key: "units_stated", label: "Dwellings", type: "number", className: undefined },
] as const;

type Application = Precedents["recent"][number];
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

/** The recent applications, sortable by any column; the first five show until "Show all". */
function ApplicationTable({ rows }: { rows: Precedents["recent"] }) {
  const [sort, setSort] = useState<SortState>(null);
  const [all, setAll] = useState(false);
  const column = COLUMNS.find((c) => c.key === sort?.key);
  const sorted = sort && column ? sortRows(rows, (a) => cell(a, column.key), column.type, sort.direction) : rows;
  const shown = all ? sorted : sorted.slice(0, FIRST);
  return (
    <>
      <TableRegion label="Recent residential applications">
        <table className="counts">
          <caption className="sr-only">Recent residential applications in the town</caption>
          <thead>
            <tr>
              {COLUMNS.map((c) => (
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
              </tr>
            ))}
          </tbody>
        </table>
      </TableRegion>
      {rows.length > FIRST && (
        <button type="button" className="show-all" aria-expanded={all} onClick={() => setAll((v) => !v)}>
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
