import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Brief } from "../api/client";
import { PlanningPrecedents } from "./PlanningPrecedents";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Precedents = Brief["precedents"];
const app = (n: string, link: string | null, authority = "Meath County Council", units: number | null = 12) => ({
  authority,
  application_number: n,
  received: "2026-10-02",
  decided: null,
  decision: null,
  decision_class: "pending",
  units_stated: units,
  link,
});
const PRECEDENTS = {
  since: "2021-11-29",
  years: 5,
  size: null,
  residential: { granted: 3, refused: 1, pending: 1, withdrawn: 0, other: 0, total: 5 },
  all_applications: 9,
  recent: [
    app("A1", "https://www.eplanning.ie/MeathCC/A1"),
    app("A2", "javascript:alert(1)"),
    app("A3", null, "Dublin City Council", null),
  ],
  sparse_units: [{ authority: "Dublin City Council", share: 6 }],
  captured_at: null,
  attribution: "National Planning Applications.",
} as unknown as Precedents;

function Where() {
  return <p data-testid="where">{useLocation().search}</p>;
}

const show = (search = "") =>
  render(
    <MemoryRouter initialEntries={[`/settlements/11016${search}`]}>
      <PlanningPrecedents code="11016" town="Navan" precedents={PRECEDENTS} />
      <Where />
    </MemoryRouter>,
  );

describe("PlanningPrecedents", () => {
  it("starts on every residential application, with no rate of grants", () => {
    show();
    expect(screen.getByRole("button", { name: "All residential" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "10 to 99" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText(/residential applications since/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/of decided ones granted/);
    // a council that rarely states homes is named in every view: its schemes are missing from all of them
    expect(screen.getByText(/Dublin City Council states a number of homes on 6%/)).toBeTruthy();
  });

  it("links a reference to the council's file only for a plain http(s) address, in a new tab", () => {
    show();
    const link = screen.getByRole("link", { name: /A1/ });
    expect(link.getAttribute("href")).toBe("https://www.eplanning.ie/MeathCC/A1");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.queryByRole("link", { name: /A2/ })).toBeNull(); // javascript: is shown as text
    expect(screen.getByText(/Dublin City Council publishes no links/)).toBeTruthy();
  });

  it("asks for the chosen size, puts it in the URL and says what the counts are and are not", async () => {
    const sized = {
      ...PRECEDENTS,
      size: "10-99",
      residential: { granted: 1, refused: 0, pending: 0, withdrawn: 0, other: 0, total: 1 },
      recent: [app("A1", "https://www.eplanning.ie/MeathCC/A1")],
      sparse_units: [{ authority: "Meath County Council", share: 4 }],
    };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ precedents: sized }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    show();
    fireEvent.click(screen.getByRole("button", { name: "10 to 99" }));
    expect(await screen.findByText(/applications for 10 to 99 homes since/)).toBeTruthy();
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/v1/settlements/11016/brief?size=10-99");
    expect(screen.getByTestId("where").textContent).toBe("?size=10-99");
    expect(screen.getByRole("button", { name: "10 to 99" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText(/in Navan received since .* do not predict a decision\./)).toBeTruthy();
    expect(screen.getByText(/Meath County Council states a number of homes on 4%/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "All residential" }));
    expect(screen.getByTestId("where").textContent).toBe("");
  });

  it("opens on the size in a shared link, and ignores a size the API does not know", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ precedents: PRECEDENTS }))));
    show("?size=huge");
    expect(screen.getByRole("button", { name: "All residential" }).getAttribute("aria-pressed")).toBe("true");
  });
});
