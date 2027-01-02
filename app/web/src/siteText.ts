/** Words and sums for screening a marked location (docs/DESIGN.md §17, M18). */

import type { Screen } from "./api/client";
import { distanceLabel } from "./components/protectedText";
import { dayLabel, titleCase } from "./text";

/** A marked location, never finer than 4 decimals (about 10 m). */
export type Pin = { lng: number; lat: number };

const round = (n: number) => Math.round(n * 10_000) / 10_000;
export const toPin = (lng: number, lat: number): Pin => ({ lng: round(lng), lat: round(lat) });

/** Latitude first, as map apps write it. */
export const pinLabel = (pin: Pin): string => `${pin.lat.toFixed(4)}, ${pin.lng.toFixed(4)}`;

// The box the API accepts (schemas.py, Lng and Lat).
const inIreland = ({ lng, lat }: Pin) => lng >= -11 && lng <= -5 && lat >= 51 && lat <= 55.6;

/** "53.6530, -6.6850" as a pin, or why it is not one. */
export function parsePin(text: string): Pin | string {
  const parts = text.trim().split(/[\s,]+/);
  const [lat, lng] = parts.map(Number);
  if (parts.length !== 2 || lat === undefined || lng === undefined || !Number.isFinite(lat) || !Number.isFinite(lng))
    return "Type a latitude and a longitude, for example 53.6530, -6.6850.";
  const pin = toPin(lng, lat);
  return inIreland(pin) ? pin : "That is not in Ireland. Latitude comes first, and longitude is negative.";
}

/** Whether a click on the map can be screened at all; the sea inside the box is the API's to refuse. */
export const pickable = inIreland;

/** Where the location is, in words. */
export function whereLine(screen: Pick<Screen, "county" | "settlement">): string {
  const county = `County ${titleCase(screen.county)}`;
  const town = screen.settlement;
  if (!town) return `In ${county}, more than 10 km from the nearest town boundary.`;
  return town.distance_m <= 0
    ? `In ${town.name}, ${county}.`
    : `In ${county}, ${distanceLabel(town.distance_m)} from the ${town.name} boundary.`;
}

/** A layer the screen does not cover yet, in words. */
const LAYERS: Record<string, string> = {
  landslide: "Landslide susceptibility",
};
export const layerLabel = (id: string): string => LAYERS[id] ?? id;

/** What each question's link opens. */
const LINKS: Record<string, string> = {
  "appropriate-assessment": "The site's page at the National Parks and Wildlife Service",
  archaeology: "The monument's record in the Historic Environment Viewer",
  wastewater: "Uisce Éireann's capacity register",
};
export const questionLink = (topic: string): string => LINKS[topic] ?? "The source";

/** The EPA's own statement for an area, as its map words it. */
export const radonLine = (oneIn: number): string =>
  `About 1 in ${oneIn} homes in this area is likely to have high radon levels.`;

/** A zone's plan, its council when the plan's name leaves it out, its dates, and that it has ended when it has. */
export function planLine(zone: Screen["zoning"]["zones"][number]): string {
  const dates = `${dayLabel(zone.plan_from)} to ${dayLabel(zone.plan_to)}`;
  const plan = zone.plan.includes(zone.authority) ? zone.plan : `${zone.authority}: ${zone.plan}`;
  return `${plan}, ${dates}.${zone.plan_ended ? " That end date has passed, so a newer plan may apply." : ""}`;
}

/** Why no zone is shown at the location. */
export function noZoneLine(zoning: Pick<Screen["zoning"], "covered">, county: string): string {
  return zoning.covered
    ? "This copy shows no zone at the location. It may be a road, land its plan leaves unzoned, or a plan the copy does not hold."
    : `This copy holds no plan for County ${titleCase(county)}, so it says nothing about the location.`;
}

/** What the county's records without a location mean for a location in it; nothing when there are none. */
export function unplacedLine(unplaced: number, county: string): string | null {
  if (unplaced === 0) return null;
  const one = unplaced === 1;
  return (
    `${unplaced.toLocaleString("en-IE")} ${one ? "record" : "records"} in County ${titleCase(county)} ` +
    `${one ? "gives" : "give"} no location, so ${one ? "it is" : "they are"} not counted here and could be nearby.`
  );
}

/** A ring of points ``metres`` around the pin, to draw the area screened. */
export function ringAround(pin: Pin, metres: number): [number, number][] {
  const dLat = metres / 111_320;
  const dLng = dLat / Math.cos((pin.lat * Math.PI) / 180);
  return Array.from({ length: 65 }, (_, i) => {
    const a = (i % 64) * (Math.PI / 32);
    return [pin.lng + dLng * Math.cos(a), pin.lat + dLat * Math.sin(a)];
  });
}

/** West, south, east and north of that ring. */
export function ringBounds(pin: Pin, metres: number): [number, number, number, number] {
  const ring = ringAround(pin, metres);
  const lngs = ring.map((p) => p[0]);
  const lats = ring.map((p) => p[1]);
  return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
}
