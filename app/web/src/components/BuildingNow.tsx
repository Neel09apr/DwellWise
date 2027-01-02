import type { CommencementStats } from "../api/client";
import { dayLabel, titleCase } from "../text";
import type { Resource } from "../useResource";
import { MonthBars } from "./MonthBars";
import { monthLabel } from "./planningText";
import { Failure, Loading } from "./Status";
import { TableRegion } from "./TableRegion";

const FIRST = 5; // schemes shown before "Show all"

const fmt = new Intl.NumberFormat("en-IE");

/** Homes whose construction has started, from commencement notices: Ireland or a county. */
export function BuildingSection({ stats }: { stats: Resource<CommencementStats> }) {
  return (
    <section aria-labelledby="building">
      <h2 id="building">Construction started, last 12 months</h2>
      {stats.kind === "loading" && <Loading what="construction starts" />}
      {stats.kind === "error" && <Failure message={stats.message} />}
      {stats.kind === "ready" && <Figures stats={stats.data} inTown={false} />}
    </section>
  );
}

/** A town's construction starts as the body of its own section on the brief (the page supplies the heading). */
export function BuildingBody({ stats }: { stats: Resource<CommencementStats> }) {
  if (stats.kind === "loading") return <Loading what="construction starts" />;
  if (stats.kind === "error") return <Failure message={stats.message} />;
  return <Figures stats={stats.data} inTown />;
}

function Figures({ stats, inTown }: { stats: CommencementStats; inTown: boolean }) {
  const { totals, last_7_days: week } = stats;
  return (
    <>
      <p className="headline">
        <span className="headline-number">{fmt.format(totals.homes)}</span> homes started
        <span className="muted"> · {fmt.format(week.homes)} in notices received in the past week</span>
      </p>
      <dl className="facts">
        <div>
          <dt>Notices</dt>
          <dd>{fmt.format(totals.notices)}</dd>
        </div>
        <div>
          <dt>Past week</dt>
          <dd>{fmt.format(week.notices)}</dd>
        </div>
        {stats.newest_submitted && (
          <div>
            <dt>Newest notice</dt>
            <dd>{dayLabel(stats.newest_submitted)}</dd>
          </div>
        )}
      </dl>
      <MonthBars
        label="Homes started per month"
        bars={stats.months.map((m) => ({
          month: m.month,
          value: m.homes,
          title: `${fmt.format(m.homes)} homes started, ${fmt.format(m.notices)} notices`,
        }))}
      >
        <table>
          <thead>
            <tr>
              <th scope="col">Month</th>
              <th scope="col">Homes</th>
              <th scope="col">Notices</th>
            </tr>
          </thead>
          <tbody>
            {stats.months.map((m) => (
              <tr key={m.month}>
                <th scope="row">{monthLabel(m.month)}</th>
                <td>{fmt.format(m.homes)}</td>
                <td>{fmt.format(m.notices)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </MonthBars>
      {stats.recent_schemes.length > 0 && (
        <TableRegion label="Newest schemes of five homes or more">
          <SchemeTable schemes={stats.recent_schemes.slice(0, FIRST)} inTown={inTown} caption />
        </TableRegion>
      )}
      {stats.recent_schemes.length > FIRST && (
        <details className="more">
          <summary>Show all {stats.recent_schemes.length} schemes</summary>
          <TableRegion label="Older schemes of five homes or more">
            <SchemeTable schemes={stats.recent_schemes.slice(FIRST)} inTown={inTown} />
          </TableRegion>
        </details>
      )}
      <Note stats={stats} />
    </>
  );
}

function SchemeTable({
  schemes,
  inTown,
  caption,
}: {
  schemes: CommencementStats["recent_schemes"];
  inTown: boolean;
  caption?: boolean;
}) {
  return (
    <table className="counts">
      {caption && <caption className="subheading">Newest schemes of five homes or more</caption>}
      <thead>
        <tr>
          <th scope="col" className="wording">
            Scheme
          </th>
          {!inTown && (
            <th scope="col" className="wording">
              Where
            </th>
          )}
          <th scope="col">Homes</th>
          <th scope="col">Start</th>
          <th scope="col">Planning ref.</th>
        </tr>
      </thead>
      <tbody>
        {schemes.map((s) => (
          <tr key={s.notice_number}>
            <th scope="row" className="wording">
              {s.project_name ?? "Unnamed scheme"}
            </th>
            {!inTown && <td className="wording">{s.settlement ?? titleCase(s.county)}</td>}
            <td>
              {fmt.format(s.homes)}
              {s.scheme_homes && s.scheme_homes > s.homes ? ` of ${fmt.format(s.scheme_homes)}` : ""}
            </td>
            <td className="nowrap">{s.commenced ? dayLabel(s.commenced) : "Not given"}</td>
            <td>{s.planning_ref ?? "None given"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Note({ stats }: { stats: CommencementStats }) {
  return (
    <p className="note">
      A commencement notice is filed with the council before building starts, so some start dates are a few weeks ahead.
      Homes are counted by start date; the current month, hatched, is still filling in. A scheme built in phases files one
      notice per phase. Schemes of fewer than five homes are counted but never listed.{" "}
      {stats.newest_submitted && `Notices received up to ${dayLabel(stats.newest_submitted)}. `}
      {stats.captured_at && `Captured ${dayLabel(stats.captured_at)}. `}
      {stats.attribution}
    </p>
  );
}
