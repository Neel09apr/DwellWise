import { describe, expect, it } from "vitest";

import { parsePin, pickable, pinLabel, ringAround, ringBounds, toPin, whereLine } from "./siteText";

describe("parsePin", () => {
  it("reads latitude first and keeps no more than 4 decimals", () => {
    expect(parsePin(" 53.653049, -6.685012 ")).toEqual({ lat: 53.653, lng: -6.685 });
    expect(parsePin("53.6530 -6.6850")).toEqual({ lat: 53.653, lng: -6.685 });
  });

  it("explains text that is not a pair, and a pair outside Ireland", () => {
    for (const bad of ["", "53.6", "Navan", "53.6, x", "53.6, -6.6, 1"])
      expect(parsePin(bad)).toMatch(/Type a latitude/);
    expect(parsePin("-6.6850, 53.6530")).toMatch(/Latitude comes first/); // swapped
    expect(parsePin("51.5, -0.12")).toMatch(/not in Ireland/); // London
  });
});

it("refuses a click outside the box the API accepts", () => {
  expect(pickable(toPin(-6.685, 53.653))).toBe(true);
  expect(pickable(toPin(-4.9, 53.653))).toBe(false);
  expect(pickable(toPin(-6.685, 50.9))).toBe(false);
});

it("writes a pin latitude first", () => {
  expect(pinLabel({ lng: -6.685, lat: 53.653 })).toBe("53.6530, -6.6850");
});

describe("whereLine", () => {
  const town = (distance_m: number) => ({ county: "MEATH", settlement: { code: "1", name: "Navan", distance_m } });
  it("says in the town, how far from it, or the county alone", () => {
    expect(whereLine(town(0))).toBe("In Navan, County Meath.");
    expect(whereLine(town(2400))).toBe("In County Meath, 2.4 km from the Navan boundary.");
    expect(whereLine({ county: "MAYO", settlement: null })).toMatch(/In County Mayo, more than 10 km/);
  });
});

it("draws a closed ring the right distance out, in every direction", () => {
  const pin = { lng: -6.685, lat: 53.653 };
  const ring = ringAround(pin, 1000);
  expect(ring[0]![0]).toBeCloseTo(ring.at(-1)![0], 9);
  for (const [lng, lat] of ring) {
    const dy = (lat - pin.lat) * 111_320;
    const dx = (lng - pin.lng) * 111_320 * Math.cos((pin.lat * Math.PI) / 180);
    expect(Math.hypot(dx, dy)).toBeCloseTo(1000, 0);
  }
  const [west, south, east, north] = ringBounds(pin, 1000);
  expect([west < pin.lng, south < pin.lat, east > pin.lng, north > pin.lat]).toEqual([true, true, true, true]);
  expect((north - south) * 111_320).toBeCloseTo(2000, 0);
});
