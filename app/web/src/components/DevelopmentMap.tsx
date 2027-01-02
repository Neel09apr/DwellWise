import { lazy, type ReactNode, Suspense, useEffect, useRef, useState } from "react";

import { api } from "../api/client";
import { useResource } from "../useResource";
import { sparseUnitsNote, townBounds } from "./mapText";
import { Failure, Loading } from "./Status";

const Canvas = lazy(() => import("./DevelopmentMapCanvas"));
type Town = { code: string; longitude: number; latitude: number; area_km2: number };
const fmt = new Intl.NumberFormat("en-IE");

/** Schemes of five homes or more started (filled) or applied for (ringed) in the last 12 months: Ireland, a county or a town. */
export function DevelopmentMap({ county, town }: { county?: string; town?: Town }) {
  const data = useResource(
    (signal) => api.developments({ county, settlement: town?.code }, signal),
    town?.code ?? county ?? "ireland",
  );
  return (
    <section id="map" aria-labelledby="map-title">
      <h2 id="map-title">
        Schemes of five homes or more, last 12 months
      </h2>
      {data.kind === "loading" && <Loading what="the map" />}
      {data.kind === "error" && <Failure message={data.message} />}
      {data.kind === "ready" && (
        <>
          <p className="legend">
            <span className="legend-item">
              <span className="legend-started" aria-hidden="true" /> Construction started (
              {fmt.format(data.data.features.filter((f) => f.properties.kind === "started").length)})
            </span>
            <span className="legend-item">
              <span className="legend-applied" aria-hidden="true" /> Planning application (
              {fmt.format(data.data.features.filter((f) => f.properties.kind === "applied").length)})
            </span>
          </p>
          {data.data.features.length === 0 && <p>No scheme of this size is on the map for the last 12 months.</p>}
          <WhenNear>
            <Suspense fallback={<Loading what="the map" />}>
              <Canvas data={data.data} bounds={town && townBounds(town.longitude, town.latitude, town.area_km2)} />
            </Suspense>
          </WhenNear>
          <p className="note">
            Circle size follows the number of homes. Smaller schemes and one-off houses are counted in the
            figures but never placed on the map. Applications run to the national dataset&apos;s newest date.{" "}
            {sparseUnitsNote(data.data.sparse_units) && `${sparseUnitsNote(data.data.sparse_units)} `}
            {data.data.attribution.join(" ")} Map: OpenFreeMap, OpenMapTiles, OpenStreetMap contributors.
          </p>
        </>
      )}
    </section>
  );
}

/** Holds the map's place and loads it (the library and its tiles) only once the reader is a screen away. */
function WhenNear({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!box.current) return;
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && setNear(true), {
      rootMargin: "100% 0px",
    });
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={box} className="map-box">
      {near && children}
    </div>
  );
}
