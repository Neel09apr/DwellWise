import { type ReactNode, useState } from "react";

import { api } from "../api/client";
import { headlineFigures } from "../overviewText";
import { useResource } from "../useResource";
import { BuildingSection } from "./BuildingNow";
import { DevelopmentMap } from "./DevelopmentMap";
import { PlanningActivity } from "./PlanningActivity";
import { PriceSection } from "./SalePrices";
import { SectionLinks } from "./SectionLinks";
import { Summary } from "./Summary";

/** Ireland or one county: headline figures, an optional lead section, then the sections they come from. Each dataset is fetched once. */
type Props = {
  county?: string;
  title: string;
  place: ReactNode;
  lead?: ReactNode; // sections before the overview's own (a county's towns compared)
  after?: ReactNode; // sections after them (counties, a county's towns A to Z)
  links: { id: string; label: string }[];
};

export function PlaceOverview({ county, title, place, lead, after, links }: Props) {
  const [residential, setResidential] = useState(false);
  const key = county ?? "ireland";
  const apps = useResource((s) => api.applicationStats({ county, residential }, s), `${key}:${residential}`);
  const starts = useResource((s) => api.commencementStats({ county }, s), key);
  const prices = useResource((s) => api.prices({ county }, s), key);

  return (
    <>
      <Summary
        title={title}
        place={place}
        figures={headlineFigures(apps, starts, prices)}
        foot="Compiled nightly from public records. Describes places as a whole, never a particular site, and is not planning advice."
      />
      <SectionLinks links={links} />
      <div className="panels-box">
        <div className="panels">
          {lead}
          <PlanningActivity stats={apps} national={!county} residential={residential} onResidential={setResidential} />
          <BuildingSection stats={starts} />
          <DevelopmentMap county={county} />
          <PriceSection data={prices} />
          {after}
        </div>
      </div>
    </>
  );
}
