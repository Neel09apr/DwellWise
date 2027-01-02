import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

import type { ApplicationStats } from "./api/client";
import { PlanningActivity } from "./components/PlanningActivity";
import { Layout } from "./Layout";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="*" element={<p>{path}</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
const towns = () => document.querySelector("#menu a")?.getAttribute("aria-current");

it.each([
  ["/", "page"],
  ["/counties/meath", "true"],
  ["/settlements/11016", "true"],
  ["/costs", null],
])("marks Towns on %s as %s", (path, current) => {
  open(path);
  expect(towns()).toBe(current);
});

it("has the town search on every page but Ireland's, which has its own", () => {
  open("/costs");
  expect(screen.getByLabelText("Find a town or village")).toBeTruthy();
  cleanup();
  open("/");
  expect(screen.queryByLabelText("Find a town or village")).toBeNull();
});

it("moves from the search to its results by keyboard, and Escape clears it", async () => {
  const found = [{ code: "11016", name: "Navan", county: "MEATH" }];
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(found), { status: 200 })));
  open("/costs");
  const input = screen.getByLabelText<HTMLInputElement>("Find a town or village");
  input.focus();
  fireEvent.change(input, { target: { value: "nav" } });
  const link = await screen.findByRole("link", { name: /Navan/ });
  fireEvent.keyDown(input, { key: "ArrowDown" });
  expect(document.activeElement).toBe(link);
  fireEvent.keyDown(link, { key: "Escape" });
  expect(input.value).toBe("");
  expect(document.activeElement).toBe(input);
  expect(screen.queryByRole("link", { name: /Navan/ })).toBeNull();
});

it("leaves the search when a result is chosen, so a phone's keyboard closes", async () => {
  const found = [{ code: "11016", name: "Navan", county: "MEATH" }];
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(found), { status: 200 })));
  open("/costs");
  const input = screen.getByLabelText<HTMLInputElement>("Find a town or village");
  input.focus();
  fireEvent.change(input, { target: { value: "nav" } });
  fireEvent.click(await screen.findByRole("link", { name: /Navan/ }));
  await screen.findByText("/costs");
  expect(input.value).toBe("");
  expect(document.activeElement).not.toBe(input);
});

it("gives planning counts and never a share granted, which would read as a likelihood", () => {
  const counts = { granted: 83, refused: 17, pending: 5, withdrawn: 0, other: 0, total: 105 };
  const data = { residential: null, totals: counts, months: [], counties: [] } as unknown as ApplicationStats;
  const { container } = render(
    <PlanningActivity stats={{ kind: "ready", data }} national={false} residential={false} onResidential={() => {}} />,
  );
  expect(container.textContent).toContain("105 applications received");
  expect(container.textContent).not.toMatch(/%|per cent|share/);
});
