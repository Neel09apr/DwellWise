import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Pin } from "../siteText";
import { SitesPage } from "./SitesPage";

// jsdom has no WebGL: a stand-in that places a pin the way a click on the map does.
vi.mock("../components/SiteMapCanvas", () => ({
  default: ({ onPick }: { onPick: (pin: Pin) => void }) => (
    <>
      <button onClick={() => onPick({ lng: -6.7, lat: 53.66 })}>click the map</button>
      <button onClick={() => onPick({ lng: -3, lat: 53.66 })}>click Wales</button>
    </>
  ),
}));

const SCREEN = {
  county: "MEATH",
  settlement: { code: "11016", name: "Navan", distance_m: 0 },
  area_m2: null,
  protected: {
    radius_m: 1000,
    sites: [
      { designation: "SAC", site_code: "002299", name: "River Boyne SAC", url: null, distance_m: 0, band: "touches" },
    ],
    captured_at: "2026-12-20T03:00:00Z",
    attribution: "NPWS.",
  },
  radon: { radius_m: 1000, one_in: 10, higher: [{ one_in: 5, distance_m: 380 }], attribution: "Radon Risk Map." },
  zoning: {
    radius_m: 1000,
    covered: true,
    zones: [
      {
        zone: "A2 - New Residential",
        objective: "To provide for new homes",
        category: "New/proposed residential",
        authority: "Meath",
        plan: "Meath County Development Plan",
        plan_level: "DP",
        plan_from: "2021-11-03",
        plan_to: "2027-11-02",
        plan_ended: false,
        link: "https://meath.ie/plan",
        distance_m: 0,
      },
    ],
    captured_at: "2027-01-02T14:00:00Z",
    attribution: "Generalised Zoning Types.",
  },
  monuments: {
    radius_m: 1000,
    total: 36,
    nearest: [{ smr_number: "ME025-044----", kind: "Font", url: "https://hev/ME025-044----", distance_m: 20 }],
    unplaced: 1204,
    captured_at: "2026-12-26T19:51:00Z",
    attribution: "Sites and Monuments Record.",
  },
  applications: {
    since: "2021-12-26",
    years: 5,
    radius_m: 1000,
    size: null,
    residential: { granted: 1, refused: 0, pending: 0, withdrawn: 0, other: 0, total: 1 },
    all_applications: 7,
    recent: [
      {
        authority: "Meath County Council",
        application_number: "A1",
        received: "2026-10-02",
        decided: null,
        decision: "GRANTED",
        decision_class: "granted",
        units_stated: 12,
        link: null,
        distance_m: 240,
      },
    ],
    sparse_units: [],
    captured_at: "2026-12-20T03:00:00Z",
    attribution: "National Planning Applications.",
  },
  questions: [{ topic: "wastewater", question: "Is there capacity?", because: "The register.", link: "https://x.ie/" }],
  pending: ["landslide"],
  note: "Not planning advice.",
};

let calls: { url: string; init?: RequestInit }[] = [];
let answer: () => Response;
beforeEach(() => {
  calls = [];
  answer = () => Response.json(SCREEN);
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    if (String(url).includes("/v1/settlements/"))
      return Response.json({
        code: "11016",
        name: "Navan",
        county: "MEATH",
        latitude: 53.65,
        longitude: -6.68,
        area_km2: 1,
        sources: [],
      });
    return answer();
  });
  vi.stubGlobal("CSS", { supports: () => true });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Where() {
  const at = useLocation();
  return <p data-testid="where">{at.pathname + at.search + at.hash}</p>;
}
const show = (search = "") =>
  render(
    <MemoryRouter initialEntries={[`/sites${search}`]}>
      <SitesPage />
      <Where />
    </MemoryRouter>,
  );
const type = (text: string) => {
  fireEvent.change(screen.getByLabelText("Latitude, longitude"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Place the pin" }));
};
const screens = () => calls.filter((c) => c.url.includes("/v1/sites/screen"));

describe("SitesPage", () => {
  it("asks for nothing and shows no findings before a pin is placed", async () => {
    show();
    await screen.findByText("click the map");
    expect(screens()).toHaveLength(0);
    expect(screen.queryByRole("heading", { name: "Protected sites" })).toBeNull();
  });

  it("screens typed coordinates and keeps them out of every URL and of storage", async () => {
    show("?settlement=11016");
    await screen.findByText("click the map");
    type("53.6530, -6.6850");
    await screen.findByText("In Navan, County Meath.");
    expect(screens()).toHaveLength(1);
    const sent = screens()[0]!;
    expect(sent.init?.method).toBe("POST");
    expect(JSON.parse(String(sent.init?.body)).location).toEqual({ type: "Point", coordinates: [-6.685, 53.653] });
    for (const c of calls) expect(c.url).not.toMatch(/53\.65|6\.68/);
    expect(screen.getByTestId("where").textContent).toBe("/sites?settlement=11016");
    for (const a of document.querySelectorAll("a")) expect(a.getAttribute("href")).not.toMatch(/53\.65|6\.68/);
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toMatch(/53\.65/);
  });

  it("shows the findings, their distances and what is not screened", async () => {
    show();
    fireEvent.click(await screen.findByText("click the map"));
    const sites = within((await screen.findByRole("heading", { name: "Protected sites" })).closest("section")!);
    expect(sites.getByText("On the location")).toBeTruthy();
    const apps = within(screen.getByRole("heading", { name: "Planning applications" }).closest("section")!);
    expect(apps.getByText("240 m")).toBeTruthy();
    expect(screen.getByText("Is there capacity?")).toBeTruthy();
    const missing = within(screen.getByRole("heading", { name: "Not screened" }).closest("section")!);
    for (const layer of ["Landslide susceptibility", /Flooding/]) expect(missing.getByText(layer)).toBeTruthy();
    // "likely" is the EPA's own word about homes; nowhere else may the page speak of likelihood.
    screen.getByRole("heading", { name: "Radon" }).closest("section")!.remove();
    expect(document.body.textContent).not.toMatch(/\d%|likely|chance/i);
  });

  it("lists the nearest monuments, and says how many records it cannot place even when none is near", async () => {
    show();
    fireEvent.click(await screen.findByText("click the map"));
    const notice = async () =>
      within((await screen.findByRole("heading", { name: "Recorded monuments" })).closest("section")!);
    const found = await notice();
    expect(found.getByText("36")).toBeTruthy();
    expect(found.getByRole("row", { name: /20 m Font ME025-044/ })).toBeTruthy();
    expect(found.getByRole("link").getAttribute("href")).toBe("https://hev/ME025-044----");
    expect(found.getByText(/The table lists the nearest 1\./)).toBeTruthy();
    expect(found.getByText(/^1,204 records in County Meath give no location/)).toBeTruthy();

    answer = () => Response.json({ ...SCREEN, monuments: { ...SCREEN.monuments, total: 0, nearest: [], unplaced: 1 } });
    type("53.7, -6.7");
    await screen.findByText("No recorded monument with a published location lies within 1 km.");
    expect((await notice()).getByText(/^1 record in County Meath gives no location, so it is not/)).toBeTruthy();
    expect(screen.queryByRole("table", { name: /Recorded monuments/ })).toBeNull();
  });

  it("gives the EPA's statement for the area and any higher risk nearby, or says there is none", async () => {
    show();
    fireEvent.click(await screen.findByText("click the map"));
    const notice = (await screen.findByRole("heading", { name: "Radon" })).closest("section")!;
    expect(notice.textContent).toContain("About 1 in 10 homes in this area is likely to have high radon levels.");
    expect(notice.textContent).toContain("380 m away, the map says about 1 in 5.");
    expect(notice.textContent).toContain("never a reading for a site");
    answer = () => Response.json({ ...SCREEN, radon: { ...SCREEN.radon, one_in: null, higher: [] } });
    type("53.7, -6.7");
    expect(await screen.findByText("The map makes no statement for this location.")).toBeTruthy();
  });

  it("names the zone, its plan and when the plan has ended, and never calls the copy the legal zoning", async () => {
    show();
    fireEvent.click(await screen.findByText("click the map"));
    const notice = () => screen.getByRole("heading", { name: "Zoning" }).closest("section")!.textContent;
    await screen.findByRole("heading", { name: "Zoning" });
    expect(notice()).toContain("It is not the legal zoning");
    expect(notice()).toContain("The council's zone: A2 - New Residential");
    expect(notice()).not.toContain("Meath: "); // the plan names its council
    expect(notice()).toContain("Meath County Development Plan, 3 Nov 2021 to 2 Nov 2027.");
    expect(notice()).toContain("Its objective: To provide for new homes");
    expect(notice()).not.toMatch(/has passed|Nearest zone|no zone/);
    const [zone] = SCREEN.zoning.zones;
    answer = () =>
      Response.json({
        ...SCREEN,
        zoning: { ...SCREEN.zoning, zones: [{ ...zone, objective: "New Residential", plan: "Navan Plan", plan_ended: true, distance_m: 130 }] },
      });
    type("53.7, -6.7");
    await screen.findByText(/This copy shows no zone at the location/);
    expect(notice()).toContain("Nearest zone, 130 m away: New/proposed residential");
    expect(notice()).not.toContain("Its objective"); // it only repeats the zone
    expect(notice()).toContain("Meath: Navan Plan, 3 Nov 2021");
    expect(notice()).toContain("That end date has passed, so a newer plan may apply.");
    answer = () =>
      Response.json({ ...SCREEN, county: "DONEGAL", zoning: { ...SCREEN.zoning, covered: false, zones: [] } });
    type("54.95, -7.73");
    expect(await screen.findByText(/holds no plan for County Donegal/)).toBeTruthy();
  });

  it("asks again with the chosen size, which may be in the URL", async () => {
    show();
    fireEvent.click(await screen.findByText("click the map"));
    await screen.findByText("In Navan, County Meath.");
    fireEvent.click(screen.getByRole("button", { name: "10 to 99" }));
    await screen.findAllByText(/applications for 10 to 99 homes within/);
    expect(JSON.parse(String(screens().at(-1)!.init?.body)).size).toBe("10-99");
    expect(screen.getByTestId("where").textContent).toBe("/sites?size=10-99");
  });

  it("refuses a pin outside Ireland without asking the API, and says why the API refused one", async () => {
    show();
    fireEvent.click(await screen.findByText("click Wales"));
    expect(screen.getByRole("alert").textContent).toMatch(/not in Ireland/);
    expect(screens()).toHaveLength(0);
    answer = () => Response.json({ error: { code: "x", message: "That is in the sea." } }, { status: 422 });
    type("53.0, -5.5");
    expect(await screen.findByText("That is in the sea.")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Protected sites" })).toBeNull();
  });
});
