import { type FormEvent, lazy, Suspense, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { api, type Screen } from "../api/client";
import { ApplicationTable, DecisionFacts } from "../components/ApplicationTable";
import { Board } from "../components/Board";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { PageRail } from "../components/PageRail";
import { type Size, sizePhrase, sparseLine } from "../components/planningText";
import { SitesTable } from "../components/ProtectedSites";
import { distanceLabel } from "../components/protectedText";
import { SizePicker, useSize } from "../components/SizePicker";
import { Failure, Loading } from "../components/Status";
import {
  layerLabel,
  noZoneLine,
  parsePin,
  pickable,
  type Pin,
  pinLabel,
  planLine,
  questionLink,
  radonLine,
  unplacedLine,
  whereLine,
} from "../siteText";
import { dayLabel } from "../text";
import { useResource } from "../useResource";

const MapCanvas = lazy(() => import("../components/SiteMapCanvas"));
const fmt = new Intl.NumberFormat("en-IE");
const RADIUS_M = 1000; // drawn on the map; the API screens the same distance

const FOUND = [
  { id: "questions", label: "Questions for the council" },
  { id: "zoning", label: "Zoning" },
  { id: "protected", label: "Protected sites" },
  { id: "monuments", label: "Recorded monuments" },
  { id: "radon", label: "Radon" },
  { id: "missing", label: "Not screened" },
  { id: "applications", label: "Planning applications" },
];

/**
 * Screening a location the user marks (docs/DESIGN.md §17, M18c). The pin lives only in this component: never in
 * the URL, in browser storage or in a link. The town it starts from and the scheme size may be in the URL.
 */
export function SitesPage() {
  const [params] = useSearchParams();
  const code = params.get("settlement");
  const [size, chooseSize] = useSize();
  const [pin, setPin] = useState<Pin | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const town = useResource((signal) => (code ? api.settlement(code, signal) : Promise.resolve(null)), code ?? "none");
  const found = useResource<Screen | null>(
    (signal) => (pin ? api.screen(pin, size, signal) : Promise.resolve(null)),
    pin ? `${pinLabel(pin)}/${size ?? "all"}` : "none",
  );
  const from = town.kind === "ready" ? town.data : null;
  const screen = pin && found.kind === "ready" ? found.data : null;

  const place = (next: Pin | string) => {
    if (typeof next === "string") return setRefused(next);
    if (!pickable(next)) return setRefused("That is not in Ireland.");
    setRefused(null);
    setPin(next);
  };

  return (
    <article>
      <Breadcrumbs
        trail={[
          { label: "Ireland", to: "/" },
          ...(from ? [{ label: from.name, to: `/settlements/${from.code}` }] : []),
          { label: "Screen a location" },
        ]}
      />
      <Board
        title="Screen a location"
        place="What does the public record say around the land you have in mind?"
        figures={[]}
        foot="Compiled from public records within 1 km of the location you mark. Never a verdict on it or its value, and not planning advice."
        disclaimer={false}
      />

      <div className="with-rail">
        <PageRail links={[{ id: "location", label: "Mark the location" }, ...(screen ? FOUND : [])]} />
        <div className="notices">
          <section id="location" className="notice" aria-labelledby="location-title">
            <h2 id="location-title">Mark the location</h2>
            <p className="notice-about">
              Click the map to place a pin and drag it to adjust, or type its coordinates. The dashed ring is 1 km.
            </p>
            {town.kind === "loading" ? (
              <Loading what="the map" />
            ) : (
              <Suspense fallback={<Loading what="the map" />}>
                <MapCanvas
                  pin={pin}
                  start={from ? { lng: from.longitude, lat: from.latitude } : null}
                  radius={RADIUS_M}
                  onPick={place}
                />
              </Suspense>
            )}
            <Coordinates onPlace={(text) => place(parsePin(text))} />
            {refused && <Failure message={refused} />}

            <p className="site-size">Homes you have in mind</p>
            <SizePicker size={size} onChoose={chooseSize} />

            {/* Always here, so that a screen reader announces what appears in it. */}
            <div className="site-where" role="status">
              {pin && found.kind === "loading" && <span className="muted">Looking up the record around the pin…</span>}
              {pin && screen && (
                <>
                  <strong>{whereLine(screen)}</strong> Pin at {pinLabel(pin)}.{" "}
                  {screen.settlement && (
                    <Link to={`/settlements/${screen.settlement.code}`}>
                      Read the brief for {screen.settlement.name}
                    </Link>
                  )}
                </>
              )}
            </div>
            {pin && found.kind === "error" && <Failure message={found.message} />}
            <p className="note">
              DwellWise does not store the location. It is rounded to about 10 m, sent only to look up the records
              below, and gone when you leave or reload this page. The map is drawn by OpenFreeMap, which can see the
              area you view. Map: OpenFreeMap, OpenMapTiles, OpenStreetMap contributors.
            </p>
          </section>

          {screen && <Found screen={screen} size={size} />}
        </div>
      </div>
    </article>
  );
}

/** The same pin without a pointer: coordinates as map apps copy them. */
function Coordinates({ onPlace }: { onPlace: (text: string) => void }) {
  const [text, setText] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onPlace(text);
  };
  return (
    <form className="site-tools site-form" onSubmit={submit}>
      <label>
        Latitude, longitude
        <input
          value={text}
          placeholder="53.6530, -6.6850"
          autoComplete="off"
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <button type="submit" className="cost-submit">
        Place the pin
      </button>
    </form>
  );
}

function Found({ screen, size }: { screen: Screen; size: Size | null }) {
  const { protected: sites, applications: apps, questions } = screen;
  const since = dayLabel(apps.since);
  const what = size ? `applications for ${sizePhrase(size)}` : "residential applications";
  return (
    <>
      <section id="questions" className="notice" aria-labelledby="questions-title">
        <h2 id="questions-title">Questions for the council</h2>
        <p className="notice-about">
          Raised by the records below and the number of homes, to take to the pre-planning (section 247) meeting.
        </p>
        {questions.length === 0 ? (
          <p>The layers screened so far raise no question here. Some layers are not screened yet.</p>
        ) : (
          <ol className="questions">
            {questions.map((q) => (
              <li key={q.topic}>
                <strong>{q.question}</strong>
                <span>{q.because}</span>
                {q.link && (
                  <a href={q.link} target="_blank" rel="noopener noreferrer">
                    {questionLink(q.topic)}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                )}
              </li>
            ))}
          </ol>
        )}
        <p className="note">
          {!size && "Choose a number of homes above to add the questions that depend on it. "}
          {screen.note}
        </p>
      </section>

      <ZoningNotice screen={screen} />

      <section id="protected" className="notice notice-half" aria-labelledby="protected-title">
        <h2 id="protected-title">Protected sites</h2>
        <p className="notice-about">SAC, SPA and NHA sites within 1 km of the location.</p>
        {sites.sites.length === 0 ? (
          <p>No SAC, SPA or NHA lies within 1 km of the location.</p>
        ) : (
          <SitesTable sites={sites.sites} where="near the location" touching="On the location" />
        )}
        <p className="note">
          Distances run to each site's boundary, simplified to about 10 m. This is not an Appropriate Assessment
          screening. Proposed NHAs are not included. {sites.captured_at && `Captured ${dayLabel(sites.captured_at)}. `}
          {sites.attribution}
        </p>
      </section>

      <MonumentsNotice screen={screen} />

      <RadonNotice radon={screen.radon} />

      <section id="missing" className="notice notice-half" aria-labelledby="missing-title">
        <h2 id="missing-title">Not screened</h2>
        <p className="notice-about">
          What this page cannot tell you about the location. Silence here is not a clear result.
        </p>
        <ul className="sources">
          {screen.pending.map((id) => (
            <li key={id}>
              <span>{layerLabel(id)}</span>
              <span className="row-meta">not added yet</span>
            </li>
          ))}
          <li>
            <span>
              Flooding: see{" "}
              <a href="https://www.floodinfo.ie/" target="_blank" rel="noopener noreferrer">
                floodinfo.ie<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </span>
            <span className="row-meta">licence forbids reuse</span>
          </li>
        </ul>
      </section>

      <section id="applications" className="notice" aria-labelledby="applications-title">
        <h2 id="applications-title">Planning applications</h2>
        <p className="notice-about">
          Council decisions on {what} within 1 km, received since {since}. They describe the record around the location
          and do not predict a decision.
        </p>
        {apps.sparse_units?.map((u) => (
          <p key={u.authority} className="size-caveat">
            {sparseLine(u.authority, u.share)}
          </p>
        ))}
        {apps.residential.total === 0 ? (
          <p>
            No {what} were received within 1 km since {since} ({fmt.format(apps.all_applications)} of any kind).
          </p>
        ) : (
          <>
            <p className="headline">
              <span className="headline-number">{fmt.format(apps.residential.total)}</span> {what} within 1 km
            </p>
            <DecisionFacts counts={apps.residential} />
            <ApplicationTable rows={apps.recent} where="near the location" distance />
          </>
        )}
        <p className="note">
          {apps.residential.total > apps.recent.length && `The table lists the newest ${apps.recent.length}. `}
          Out of {fmt.format(apps.all_applications)} applications of any kind. Counted as applications, not schemes: one
          scheme can be filed more than once. A residential application that states no number of homes is a one-off
          house. {apps.captured_at && `Captured ${dayLabel(apps.captured_at)}. `}
          {apps.attribution}
        </p>
      </section>
    </>
  );
}

function MonumentsNotice({ screen: { monuments, county } }: { screen: Screen }) {
  const unplaced = unplacedLine(monuments.unplaced, county);
  return (
    <section id="monuments" className="notice notice-half" aria-labelledby="monuments-title">
      <h2 id="monuments-title">Recorded monuments</h2>
      <p className="notice-about">Entries in the Sites and Monuments Record within 1 km of the location.</p>
      {unplaced && <p className="size-caveat">{unplaced}</p>}
      {monuments.total === 0 ? (
        <p>No recorded monument with a published location lies within 1 km.</p>
      ) : (
        <>
          <p className="headline">
            <span className="headline-number">{fmt.format(monuments.total)}</span>{" "}
            {monuments.total === 1 ? "record" : "records"} within 1 km
          </p>
          <table className="counts">
            <caption className="sr-only">Recorded monuments near the location, nearest first</caption>
            <thead>
              <tr>
                <th scope="col">Distance</th>
                <th scope="col" className="wording">
                  Monument
                </th>
                <th scope="col" className="wording">
                  Record
                </th>
              </tr>
            </thead>
            <tbody>
              {monuments.nearest.map((m, i) => (
                // The Service uses one record number twice, so the number alone is not a key.
                <tr key={`${m.smr_number}/${i}`}>
                  <th scope="row">{distanceLabel(m.distance_m, "On the location")}</th>
                  <td className="wording">{m.kind}</td>
                  <td className="wording">
                    <a className="nowrap" href={m.url} target="_blank" rel="noopener noreferrer">
                      {m.smr_number}
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <p className="note">
        {monuments.total > monuments.nearest.length && `The table lists the nearest ${monuments.nearest.length}. `}
        Each record is a point, not the monument's extent, so a monument can reach closer than its distance. Not every
        monument is recorded. {monuments.captured_at && `Captured ${dayLabel(monuments.captured_at)}. `}
        {monuments.attribution}
      </p>
    </section>
  );
}

function RadonNotice({ radon }: { radon: Screen["radon"] }) {
  return (
    <section id="radon" className="notice notice-half" aria-labelledby="radon-title">
      <h2 id="radon-title">Radon</h2>
      <p className="notice-about">What the EPA's map predicts for homes in the area around the location.</p>
      <p>
        {radon.one_in ? <strong>{radonLine(radon.one_in)}</strong> : "The map makes no statement for this location."}
      </p>
      {radon.higher.map((a) => (
        <p key={a.one_in}>
          {distanceLabel(a.distance_m)} away, the map says about 1 in {a.one_in}.
        </p>
      ))}
      <p className="note">
        A prediction for an area, never a reading for a site or a home: only a test shows a home's radon level. Area
        edges are simplified to about 20 m. The EPA publishes a separate radon map for use with the building
        regulations. {radon.attribution}
      </p>
    </section>
  );
}

function ZoningNotice({ screen: { zoning, county } }: { screen: Screen }) {
  const here = zoning.zones.some((z) => z.distance_m === 0);
  return (
    <section id="zoning" className="notice" aria-labelledby="zoning-title">
      <h2 id="zoning-title">Zoning</h2>
      <p className="notice-about">
        What a national, generalised copy of the councils' zoning shows. It is not the legal zoning: the council's own
        plan is.
      </p>
      {!here && <p>{noZoneLine(zoning, county)}</p>}
      {zoning.zones.length > 0 && (
        <ul className="questions">
          {zoning.zones.map((z) => (
            <li key={`${z.plan}/${z.zone}/${z.objective}`}>
              <strong>
                {!here && `Nearest zone, ${distanceLabel(z.distance_m)} away: `}
                {z.category}
              </strong>
              <span>The council's zone: {z.zone}</span>
              {z.objective && !z.zone.includes(z.objective) && <span>Its objective: {z.objective}</span>}
              <span>{planLine(z)}</span>
              {z.link && (
                <a href={z.link} target="_blank" rel="noopener noreferrer">
                  The council's plan<span className="sr-only"> (opens in a new tab)</span>
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="note">
        The location is rounded to about 10 m and zone edges to about 2 m, so check the plan's own map near an edge.
        Zoning alone does not decide an application. {zoning.captured_at && `Copied ${dayLabel(zoning.captured_at)}. `}
        {zoning.attribution}
      </p>
    </section>
  );
}
