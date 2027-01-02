import { describe, expect, it } from "vitest";

import { currentSection } from "./SectionLinks";

// Two columns: "map" starts level with "decisions"; "sources" is last and short.
const at = (scroll: number) =>
  [
    { id: "decisions", top: 500 },
    { id: "starts", top: 1400 },
    { id: "map", top: 500 },
    { id: "sources", top: 2000 },
  ].map((t) => ({ ...t, top: t.top - scroll }));

describe("the section being read", () => {
  it("is the first before any has reached the line, and the first of two that start level", () => {
    expect(currentSection(at(0), 150, "", false)).toBe("decisions");
    expect(currentSection(at(400), 150, "", false)).toBe("decisions");
  });
  it("is the last one to have started above the line, whatever the order of the links", () => {
    expect(currentSection(at(1300), 150, "", false)).toBe("starts");
    expect(currentSection(at(1900), 150, "", false)).toBe("sources");
  });
  it("is the link just followed, when it starts level with another or can never reach the line", () => {
    expect(currentSection(at(364), 150, "map", false)).toBe("map");
    expect(currentSection(at(1300), 150, "sources", true)).toBe("sources");
  });
  it("forgets a followed link once the reader has scrolled on, past it or back up", () => {
    expect(currentSection(at(1300), 150, "map", false)).toBe("starts");
    expect(currentSection(at(600), 150, "sources", false)).toBe("decisions");
    expect(currentSection(at(1900), 150, "map", true)).toBe("sources");
  });
  it("is nothing on a page with no sections", () => {
    expect(currentSection([], 150, "", false)).toBeNull();
  });
});
