import type { ReactNode } from "react";
import { Link, useParams } from "react-router-dom";

import { api, type Brief } from "../api/client";
import { AskBox } from "../components/AskBox";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { BuildingBody } from "../components/BuildingNow";
import { DevelopmentMap } from "../components/DevelopmentMap";
import { PlanningPrecedents } from "../components/PlanningPrecedents";
import { ProtectedSites } from "../components/ProtectedSites";
import { TownPrices } from "../components/SalePrices";
import { SectionLinks } from "../components/SectionLinks";
import { Failure, Loading } from "../components/Status";
import { Summary } from "../components/Summary";
import { WastewaterRegister } from "../components/WastewaterRegister";
import { townFigures } from "../overviewText";
import { countySlug, mergedSources, titleCase } from "../text";
import { usePageTitle } from "../usePageTitle";
import { type Resource, useResource } from "../useResource";

/** The brief's sections in reading order: the activity in the main column, then what surrounds the town. */
const LINKS = [
  { id: "precedents", label: "Planning decisions" },
  { id: "building", label: "Construction started" },
  { id: "prices", label: "Sale prices" },
  { id: "map-title", label: "Map of schemes" },
  { id: "protected", label: "Protected sites" },
  { id: "wastewater", label: "Wastewater" },
  { id: "sources", label: "Sources" },
];

type PanelProps = { id: string; title: string; about: string; children: ReactNode };

function Panel({ id, title, about, children }: PanelProps) {
  return (
    <section id={id} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      <p className="about">{about}</p>
      {children}
    </section>
  );
}

/** A section fed by the brief: loading and failure read the same wherever it is. */
function FromBrief({ brief, what, children }: { brief: Resource<Brief>; what: string; children: (b: Brief) => ReactNode }) {
  if (brief.kind === "loading") return <Loading what={what} />;
  if (brief.kind === "error") return <Failure message={brief.message} />;
  return <>{children(brief.data)}</>;
}

export function SettlementPage() {
  const { code = "" } = useParams();
  const settlement = useResource((signal) => api.settlement(code, signal), code);
  const brief = useResource((signal) => api.brief(code, signal), code);
  const starts = useResource((signal) => api.commencementStats({ settlement: code }, signal), code);
  const prices = useResource((signal) => api.prices({ settlement: code }, signal), code);
  const found = settlement.kind === "ready" ? settlement.data : null;
  const where = found?.county ? `, County ${titleCase(found.county)}` : "";
  usePageTitle(found && `${found.name}${where}: planning record`);

  if (settlement.kind === "loading") return <Loading what="the brief" />;
  if (settlement.kind === "error")
    return (
      <>
        <Breadcrumbs trail={[{ label: "Ireland", to: "/" }, { label: "Settlement" }]} />
        <Failure message={settlement.message} />
      </>
    );

  const s = settlement.data;
  const county = s.county ? titleCase(s.county) : null;
  const trail = [
    { label: "Ireland", to: "/" },
    ...(county ? [{ label: county, to: `/counties/${countySlug(s.county ?? "")}` }] : []),
    { label: s.name },
  ];
  const costs = new URLSearchParams({ settlement: s.code, county: s.county ?? "" });

  return (
    <article className="brief">
      <Breadcrumbs trail={trail} />
      <Summary
        title={s.name}
        place={`${county ? `County ${county}` : "Ireland"}, ${s.area_km2.toFixed(2)} km². CSO settlement ${s.code}.`}
        actions={
          <>
            <Link className="button primary" to={`/sites?${new URLSearchParams({ settlement: s.code })}`}>
              Screen a location
            </Link>
            <Link className="button" to={`/costs?${costs}`}>
              Estimate costs
            </Link>
          </>
        }
        figures={townFigures(brief, starts, prices)}
      />
      <SectionLinks links={LINKS} />

      <div className="columns">
        <div className="panels">
          <Panel
            id="precedents"
            title="Planning decisions"
            about="Residential planning applications in the town over the last five years."
          >
            <FromBrief brief={brief} what="planning decisions">
              {(b) => <PlanningPrecedents code={s.code} town={s.name} precedents={b.precedents} />}
            </FromBrief>
          </Panel>
          <Panel
            id="building"
            title="Construction started"
            about="Homes whose construction started in the town in the last 12 months, from commencement notices."
          >
            <BuildingBody stats={starts} />
          </Panel>
          <Panel
            id="prices"
            title="Sale prices nearby"
            about="What homes sold for in the Eircode area around the town, by month."
          >
            <TownPrices data={prices} />
          </Panel>
          <AskBox place={s.name} settlement={s.code} />
        </div>

        <div className="panels">
          <DevelopmentMap town={s} />
          <Panel
            id="protected"
            title="Protected sites"
            about="SAC, SPA and NHA sites within 1 km and 5 km of the town boundary."
          >
            <FromBrief brief={brief} what="protected sites">
              {(b) => <ProtectedSites protected={b.protected} />}
            </FromBrief>
          </Panel>
          <Panel id="wastewater" title="Wastewater" about="Spare capacity at the treatment plant serving the town.">
            <WastewaterRegister name={s.name} county={s.county} />
          </Panel>
          <section id="sources" className="plain" aria-labelledby="sources-title">
            <h2 id="sources-title">Sources</h2>
            <ul className="sources">
              {mergedSources(s.sources).map(([attribution, days]) => (
                <li key={attribution}>
                  {attribution} <span className="nowrap">Captured {days}.</span>
                </li>
              ))}
            </ul>
            <p className="note">
              Compiled from public records. Describes places as a whole, never a particular site, and is not planning
              advice.
            </p>
          </section>
        </div>
      </div>
    </article>
  );
}
