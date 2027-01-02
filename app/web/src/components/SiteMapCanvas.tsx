import "maplibre-gl/dist/maplibre-gl.css";

import { type GeoJSONSource, Map, Marker, NavigationControl, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useRef, useState } from "react";

import { pickable, type Pin, pinLabel, ringAround, ringBounds, toPin } from "../siteText";

setWorkerUrl(workerUrl);

const IRELAND: [number, number, number, number] = [-10.7, 51.35, -5.9, 55.45];
const INK = "#17234f"; // --base in styles.css
const CLOSE = 13; // about the zoom that shows the whole 1 km ring

type Props = { pin: Pin | null; start: Pin | null; radius: number; onPick: (pin: Pin) => void };

const ring = (pin: Pin | null, radius: number) =>
  ({
    type: "FeatureCollection",
    features: pin
      ? [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ringAround(pin, radius)] } }]
      : [],
  }) as never;

/** A map that takes one pin: click to place it, drag it to adjust. The pin itself belongs to the page. */
export default function SiteMapCanvas({ pin, start, radius, onPick }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<Map | null>(null);
  const marker = useRef<Marker | null>(null);
  const latest = useRef({ pin, onPick });
  latest.current = { pin, onPick };
  const [failed, setFailed] = useState(false);

  // One map for the life of the page: where it starts is read once.
  useEffect(() => {
    if (!box.current) return;
    let m: Map;
    try {
      m = new Map({
        container: box.current,
        style: "https://tiles.openfreemap.org/styles/positron",
        ...(start ? { center: [start.lng, start.lat] as [number, number], zoom: CLOSE } : { bounds: IRELAND }),
        attributionControl: { compact: true },
        cooperativeGestures: true, // the page scrolls past the map unless ctrl/two fingers are used
      });
    } catch {
      setFailed(true); // no WebGL: the coordinates box still works
      return;
    }
    map.current = m;
    m.addControl(new NavigationControl({ showCompass: false }), "top-right");
    m.on("click", (e) => {
      // A click on the pin (to focus or grab it) reaches the map too; it must not move the pin to its own head.
      if (e.originalEvent.target instanceof Element && e.originalEvent.target.closest(".maplibregl-marker")) return;
      latest.current.onPick(toPin(e.lngLat.lng, e.lngLat.lat));
    });
    m.on("load", () => {
      m.addSource("near", { type: "geojson", data: ring(latest.current.pin, radius) });
      m.addLayer({
        id: "near",
        type: "line",
        source: "near",
        paint: { "line-color": INK, "line-width": 2, "line-dasharray": [3, 2] },
      });
    });
    return () => {
      m.remove();
      map.current = null;
      marker.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!pin) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    if (!marker.current) {
      const placed = new Marker({ color: INK, draggable: true });
      placed.on("dragend", () => {
        const { lng, lat } = placed.getLngLat();
        const to = toPin(lng, lat);
        const last = latest.current.pin;
        if (last && !pickable(to)) placed.setLngLat([last.lng, last.lat]); // refused: back beside its findings
        latest.current.onPick(to);
      });
      marker.current = placed.setLngLat([pin.lng, pin.lat]).addTo(m); // once: adding it again drops keyboard focus
    }
    // Arrow keys move the marker by less than the pin's rounding, so leave it where it is while the two agree.
    const at = marker.current.getLngLat();
    if (pinLabel(toPin(at.lng, at.lat)) !== pinLabel(pin)) marker.current.setLngLat([pin.lng, pin.lat]);
    m.getSource<GeoJSONSource>("near")?.setData(ring(pin, radius));
    if (m.getZoom() < CLOSE - 1 || !m.getBounds().contains([pin.lng, pin.lat]))
      m.fitBounds(ringBounds(pin, radius), { padding: 16 }); // the whole ring, on a phone too
  }, [pin, radius]);

  if (failed) return <p className="pending">This browser cannot draw the map. Type the coordinates instead.</p>;
  return (
    <>
      <div ref={box} className="map map-pick" role="region" aria-label="Map for marking a location" />
      <button
        type="button"
        className="text-button"
        onClick={() => {
          const at = map.current?.getCenter();
          if (at) onPick(toPin(at.lng, at.lat));
        }}
      >
        Put the pin in the middle of the map
      </button>
    </>
  );
}
