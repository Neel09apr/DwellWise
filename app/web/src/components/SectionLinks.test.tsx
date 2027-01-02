import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { SectionLinks } from "./SectionLinks";

it("counts a heading inside a padded section as in the same column as a section that is itself the target", () => {
  const boxes: Record<string, { top: number; left: number }> = {
    first: { top: 400, left: 80 },
    "first-title": { top: 432, left: 112 },
    map: { top: 900, left: 80 },
  };
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return { ...new DOMRect(), ...boxes[this.id] } as DOMRect;
  });
  render(
    <>
      <section id="first">
        <h2 id="first-title">First</h2>
      </section>
      <section id="map" />
      <SectionLinks links={[{ id: "first-title", label: "Find a town" }, { id: "map", label: "Map" }]} />
    </>,
  );
  expect(screen.getByRole("link", { name: "Find a town" }).getAttribute("aria-current")).toBe("true");
});
