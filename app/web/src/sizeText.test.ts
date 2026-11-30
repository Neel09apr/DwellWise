import { describe, expect, it } from "vitest";

import { asSize, countsLine, sizePhrase, sparseLine } from "./sizeText";

describe("asSize", () => {
  it("keeps the four sizes the API knows and nothing else", () => {
    expect(["one", "2-9", "10-99", "100-plus"].map(asSize)).toEqual(["one", "2-9", "10-99", "100-plus"]);
    expect([null, "", "100+", "huge", "ONE"].map(asSize)).toEqual([null, null, null, null, null]);
  });
});

describe("the words around the counts", () => {
  it("names the size, the town and the period, and says what the counts are not", () => {
    expect(sizePhrase("one")).toBe("one home");
    expect(countsLine("10-99", "Navan", "29 Nov 2021")).toBe(
      "Council decisions on applications for 10 to 99 homes in Navan received since 29 Nov 2021. " +
        "They describe the town's record, not your site, and do not predict a decision.",
    );
  });

  it("names a council that rarely states homes, with its share", () => {
    expect(sparseLine("Cork County Council", 0)).toBe(
      "Cork County Council states a number of homes on 0% of its applications, so most of its schemes cannot be " +
        "sized and are missing from these counts.",
    );
  });
});
