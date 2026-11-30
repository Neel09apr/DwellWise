"""Every number in an answer must come from the data: a tool result from the same run, or the question.

Numbers are compared by value after removing thousands separators, so
"€420,000" matches 420000 and "12.50" matches 12.5. A derived number (a sum,
a rounding, "420k") is not in the data and fails the check.
"""

from __future__ import annotations

import re
from decimal import Decimal, InvalidOperation

NUMBER = re.compile(r"\d[\d,]*(?:\.\d+)?")
# No-break, narrow and thin spaces between digit groups are thousands separators (U+00A0, U+202F,
# U+2009, as in 420<U+202F>000). An ordinary space is not: "8 110" must stay two numbers.
GROUP_SPACE = re.compile(r"(?<=\d)[\u00a0\u202f\u2009](?=\d{3}(?!\d))")
# One number as written, digit groups joined by those spaces (420<U+202F>000, or 8<U+202F>110 for 8 x 110).
GROUPED = re.compile(r"\d[\d,]*(?:\.\d+)?(?:[\u00a0\u202f\u2009]\d{3}(?!\d)(?:\.\d+)?)*")
SPACES = re.compile(r"[\u00a0\u202f\u2009]")


def numbers(text: str) -> set[Decimal]:
    found = set()
    for match in NUMBER.findall(GROUP_SPACE.sub("", text)):
        try:
            found.add(Decimal(match.replace(",", "")).normalize())
        except InvalidOperation:
            continue
    return found


# Words that judge a figure instead of stating it (rule 6: facts from code, never from the model). The prompt
# forbids them and the model still used some on the live site ("modest", "rising sharply", 29 Nov 2026).
VERDICT_WORDS = frozenset(
    [
        "many",
        "few",
        "modest",
        "steady",
        "steadily",
        "sharp",
        "sharply",
        "strong",
        "strongly",
        "weak",
        "significant",
        "significantly",
        "substantial",
        "substantially",
        "considerable",
        "considerably",
        "dramatic",
        "dramatically",
        "robust",
        "healthy",
        "booming",
        "buoyant",
        "sluggish",
        "quiet",
        "quieter",
        "competition",
        "competitive",
        "leading",
        "notable",
        "notably",
        "impressive",
    ]
)
# Numbers in words escape the check above, which reads digits ("in the last twelve months", 29 Nov 2026).
# "one" is left out: "one-off house", "no one" and "one of" are ordinary English.
NUMBER_WORDS = frozenset(
    """two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen
    seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand
    million dozen""".split()  # noqa: SIM905 - a word list reads better as words
)
WORD = re.compile(r"[a-z]+")
CODE = re.compile(r"\bcodes?\s*:?\s*\d+", re.IGNORECASE)  # an internal id shown to a reader ("code 11016")


def forbidden(answer: str, said: str = "") -> list[str]:
    """What the answer may not say, sorted: judging words, numbers in words, internal codes. Empty: none.

    ``said`` is the user's own words: a number the user wrote in words may be repeated ("eight homes").
    """
    words = set(WORD.findall(answer.lower())) & (
        VERDICT_WORDS | (NUMBER_WORDS - set(WORD.findall(said.lower())))
    )
    return sorted(words | {m.lower() for m in CODE.findall(answer)})


def ungrounded(answer: str, sources: list[str]) -> set[Decimal]:
    """The numbers in the answer that no source contains; empty means the answer may be shown.

    A number written with a narrow or no-break space between digit groups has two readings: thousands
    (420<U+202F>000 is 420000) or separate numbers (8<U+202F>110, the model's way of writing 8 homes of
    110 m2). It passes if either reading is wholly in the data; otherwise its joined value is reported.
    """
    known = set().union(*(numbers(s) for s in sources)) if sources else set()
    missing: set[Decimal] = set()
    for token in GROUPED.findall(answer):
        if set().union(*(numbers(p) for p in SPACES.split(token))) <= known:
            continue  # read as separate numbers (8 and 110), every one of them is in the data
        missing |= numbers(token) - known  # read as one number (420000): what is not in the data
    return missing
