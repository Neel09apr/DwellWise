import { api, type Brief } from "../api/client";
import { dayLabel } from "../text";
import { useResource } from "../useResource";
import { ApplicationTable, DecisionFacts } from "./ApplicationTable";
import { countsLine, type Size, sizePhrase, sparseLine } from "./planningText";
import { SizePicker, useSize } from "./SizePicker";
import { Failure, Loading } from "./Status";

const fmt = new Intl.NumberFormat("en-IE");
const day = dayLabel;

type Precedents = Brief["precedents"];
type Props = { code: string; town: string; precedents: Precedents };

/**
 * Brief section 02: residential planning applications in the town (F4), by scheme size (M17). The size lives in
 * the URL (?size=), so a brief can be shared or printed with it; the whole-town record comes with the brief.
 */
export function PlanningPrecedents({ code, town, precedents }: Props) {
  const [size, choose] = useSize();
  const sized = useResource<Precedents | null>(
    (signal) => (size ? api.brief(code, signal, size).then((b) => b.precedents) : Promise.resolve(null)),
    `${code}/${size ?? "all"}`,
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
          <DecisionFacts counts={p.residential} />
          {size && <p className="size-about">{countsLine(size, town, since)}</p>}
          <ApplicationTable rows={p.recent} where="in the town" />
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
