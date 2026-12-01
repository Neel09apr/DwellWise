const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-01" -> "Jan 2026". */
export function monthLabel(month: string): string {
  const [year, m] = month.split("-");
  return `${MONTHS[Number(m) - 1]} ${year}`;
}

/** Share of decided applications (granted or refused) that were granted, rounded; null when none were decided. */
export function decidedShare(granted: number, refused: number): number | null {
  const decided = granted + refused;
  return decided ? Math.round((granted / decided) * 100) : null;
}

const PLACEHOLDER = /^(n\/?a|none|-)?$/i;

/** The council's own decision wording, or the class when the wording is a placeholder such as "N/A". */
export function decisionLabel(decision: string | null | undefined, decisionClass: string): string {
  const text = (decision ?? "").trim();
  return PLACEHOLDER.test(text) ? decisionClass.charAt(0).toUpperCase() + decisionClass.slice(1) : text;
}

/* Scheme sizes for the brief's precedents (DESIGN.md §17, M17), and the words around their counts. */

export const SIZES = [
  { value: "one", label: "One home", phrase: "one home" },
  { value: "2-9", label: "2 to 9", phrase: "2 to 9 homes" },
  { value: "10-99", label: "10 to 99", phrase: "10 to 99 homes" },
  { value: "100-plus", label: "100 or more", phrase: "100 or more homes" },
] as const;

export type Size = (typeof SIZES)[number]["value"];

/** A size from the URL, or null (every residential application) for anything else. */
export function asSize(value: string | null): Size | null {
  return SIZES.find((s) => s.value === value)?.value ?? null;
}

export const sizePhrase = (size: Size) => SIZES.find((s) => s.value === size)!.phrase;

/** What the counts are, and what they are not: the town's record, never a forecast for the reader's site. */
export function countsLine(size: Size, town: string, since: string): string {
  return (
    `Council decisions on applications for ${sizePhrase(size)} in ${town} received since ${since}. ` +
    "They describe the town's record, not your site, and do not predict a decision."
  );
}

/** A council that rarely states a number of homes: its schemes cannot be put in any one size. */
export function sparseLine(authority: string, share: number): string {
  return (
    `${authority} states a number of homes on ${share}% of its applications, so most of its schemes cannot be ` +
    "sized and are missing from these counts."
  );
}
