---
name: DwellWise
description: The public planning record for every Irish town, in a clean, modern reading page.
colors:
  base: "#17234f"
  tint: "#eef1f9"
  contrast: "#ffc53d"
  panel: "#ffffff"
  muted: "#586180"
  rule: "#dadce3"
  on-base: "#cfd3e0"
  failure: "#9c1c12"
  brand-green: "#0e4a2f"
typography:
  title:
    fontFamily: "Archivo Variable, Archivo, Helvetica Neue, Arial, sans-serif"
    fontSize: "clamp(2.5rem, 1.9rem + 2.5vw, 4rem)"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.025em"
  heading:
    fontFamily: "Archivo Variable, Archivo, Helvetica Neue, Arial, sans-serif"
    fontSize: "clamp(1.5rem, 1.35rem + 0.7vw, 2rem)"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Archivo Variable, Archivo, Helvetica Neue, Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  small:
    fontFamily: "Archivo Variable, Archivo, Helvetica Neue, Arial, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  all: "4px"
spacing:
  half: "4px"
  s1: "8px"
  s2: "16px"
  s3: "24px"
  s4: "32px"
  s5: "48px"
  s6: "64px"
components:
  button-primary:
    backgroundColor: "{colors.contrast}"
    textColor: "{colors.base}"
    rounded: "{rounded.all}"
    height: "48px"
  button:
    textColor: "{colors.base}"
    rounded: "{rounded.all}"
    height: "48px"
  fact-band:
    backgroundColor: "{colors.base}"
    textColor: "{colors.panel}"
    rounded: "{rounded.all}"
  panel:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.base}"
    rounded: "{rounded.all}"
    padding: "{spacing.s4}"
---

# DwellWise design

Recorded on 2 January 2027 from the built site (M21a). It replaces The Site Notice (M15). Product truth is in
[`PRODUCT.md`](PRODUCT.md); the system design is in [`docs/DESIGN.md`](docs/DESIGN.md); the audit and the plan for
the pages still to be laid out are in [`docs/redesign-proposal.md`](docs/redesign-proposal.md). The tokens live in
`app/web/src/styles.css`.

## Overview

A clean, modern reading page with no theme borrowed from an object. Each page opens with a summary: where you are,
what you can do next, and a dark band of up to four facts, each a link to its evidence. The evidence follows in
white panels on a pale blue ground. Light only: the scene is a desk in daylight, and briefs get printed.

## Colours

Two matching blues and one contrast. Dark blue is text, the fact band, chart marks, selected states and the footer;
pale blue is the ground and row hover. **Gold means "start here"**: one gold button a screen, the focus halo, and
the latest point on a line chart. Gold is never text on white. No colour marks good, bad or urgent, because that
would read as a planning verdict: state is a mark (hatch, outline, weight, underline), always with words. Exceptions
are the logo's own green and gold, and `failure` for error text. Under text: dark blue is 15.1:1 on white and 13.4:1
on the pale blue, muted is 5.4:1 on the pale blue, and dark blue is 9.6:1 on gold.

## Typography

One face, Archivo (variable, OFL), self-hosted at normal width; nothing loads from a third party. Four sizes: title,
heading, body, small. Title and heading mix rem and vw, so they still grow with browser zoom. Weights are 400, 600
and 700. Sentence case everywhere, tabular figures, no eyebrow labels and no section numbers. A subheading is body
at 600, not a fifth size. A caveat that changes what a figure means is body; provenance is small.

Chart labels are drawn inside a scaling image, so their sizes step with the screen to stay near the small size.

## Layout

Space is in steps of 8px (8, 16, 24, 32, 48, 64); 4px only inside small controls. Content is 1216px wide with 32px
margins (16px under 640px). Breakpoints: 640, 1024 and 1280px, and 480px for the smallest phones.

- **Town brief:** a main column of 8 (planning decisions, construction, sale prices, questions) and a side column of
  4 (map, protected sites, wastewater, sources). One column below 1024px, main first.
- **Ireland, county, location, cost:** one column of panels, short ones paired, until their own layouts are built.

Running text keeps to 640px. A panel never sits inside another.

## Depth

Ground, then panels with no shadow, then the sticky header and section links with a 1px rule, then temporary things
(search results, the phone menu). Only temporary things cast a shadow, so a shadow means "this is on top, and you can
close it".

## Components

- **Header:** logo, three links and town search, 64px and sticky. Towns stays marked on county and brief pages. Below
  1024px the links move into a Menu popover. Ireland's page has its own search instead.
- **Section links:** a row under the summary that stays on screen and marks the section being read. Where
  sections sit side by side it follows the main column, and marks a side section only when its link was followed. Neither row sticks on a short or heavily
  zoomed screen.
- **Fact band:** the same facts in the same places on every town. A fact that is loading, failed or unpublished says
  so; it never disappears or shows a zero.
- **Buttons:** 48px; gold for the page's main action, outlined for the rest. Size buttons are 32px, filled when chosen.
- **Tables:** small text, 1px rules, first column kept in view when a table scrolls sideways.
- **Charts:** bars by month with the unfinished month hatched; a price line on a scale from zero that breaks where the
  CSO publishes nothing. Each has its figures in a table beneath.
- **Maps:** load only when they are a screen away.
- **Footer:** the dark band, with links, the non-statutory statement and the boundary attribution on every page.

## Do and don't

- Do keep the order Ireland, county, settlement, brief, with breadcrumbs.
- Do keep a source and capture date with the evidence.
- Don't show a share or rate of applications granted, anywhere.
- Don't add a second gold button to a screen, or a colour for a state.
