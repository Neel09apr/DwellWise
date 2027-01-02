# DwellWise redesign proposal

2 January 2027. Approved by the owner the same day, in blue and gold. Built in four pull requests (section 6).

## 1. Overview

DwellWise moves from the yellow planning-notice look to a clean, modern one, chosen by the owner from three working
samples (layout A, "Summary"). Each page opens with a short summary: the place, its next steps and a dark band of key
facts. The evidence follows in a wide main column with a narrower one beside it.

Five changes do most of the work:

1. A compact summary, so evidence starts on the first screen.
2. One 12-column grid on 8-point spacing, 1216px of content instead of 1112px.
3. Four type sizes in place of 17 declared ones.
4. A sticky header with town search on every page, and section links at every screen width.
5. A footer that helps people move on, instead of two lines of small print.

**Evidence.** The audit covers the repository (`app/web/src`, `DESIGN.md`, `PRODUCT.md`) and
<https://dwellwise.onrender.com>. Ireland, Navan's brief and the cost estimate were viewed live at 1528px. Sizes at
1440, 1024, 768 and 375px were measured on a local build whose stylesheet has the same file name and content hash as
the live one. Meath, the cost estimate and Screen a location were measured locally at 1440px, the last also at 375px.
The local build has the question box switched off, so the live Ireland page and brief carry one more notice than the
local measurements.

**Colours.** The sample's blue and gold fill the three placeholders from the brief; section 3.7 has the values. They
can still change without touching the layout. `[BRAND_GUIDELINES]` marks anything a brand document should settle; the
repository holds only the logo, its two colours and the voice rules in `PRODUCT.md`.

## 2. UI audit findings

### Strengths to keep

- One self-hosted typeface, tabular figures, and a source and capture date with the evidence.
- No sideways page scroll on the pages checked for it (Ireland and Navan at four widths, Meath at 1440px).
- Text contrast is strong: muted text is 7.06:1 on white and 5.48:1 on the grey ground.
- State is shown by a mark (hatching, underline, inversion), never by colour alone.

### Space

| Page, at 1440 × 900 | Board height | First evidence starts at | Page height |
|---|---|---|---|
| Ireland | 469px | 645px | 4,454px |
| County Meath | 469px | 659px | 6,027px |
| Navan brief | 496px | 729px | 4,099px |
| Screen a location (Navan pin) | 303px | 493px | 4,750px |
| Cost estimate | 303px | 485px | 1,722px |

- **The board delays the evidence.** On Navan's brief the first notice starts 729px down a 900px screen. At 375 × 812
  it starts at 917px, below the first screen.
- **The board's right side is mostly empty.** The title and place line sit alone on the left, and Ireland's third
  statement leaves the space beside it blank.
- **Equal-height pairs create voids.** On Screen a location, Protected sites stretches to 953px to match Recorded
  monuments and is about half empty. Wastewater capacity on the brief is about a third empty.
- **Simple lists are long.** Towns A to Z takes 2,241px of Meath's 6,027px (37%), one town name per full-width row.
- **Sources repeats itself.** The brief prints the same protected-sites attribution three times.
- **The cost form uses part of its width.** Each row of label and input is at most 704px wide inside a notice 1112px
  wide, and the estimate appears below the form instead of beside it.

### Hierarchy

- **Two levels only.** The board title is 92px and every section heading is the same heavy 33.6px capitals with the
  same 3px rule. Nothing separates a lead section from a reference section such as Sources.
- **The brief leads with its thinnest section.** Wastewater capacity comes first but, for licence reasons, holds a
  link and an explanation rather than data.
- **Next steps are easy to miss.** "Estimate what a scheme might cost" and "Screen a location" are links inside a
  sentence between the board and the notices.
- **Many caveats are in the smallest text**, at 12.8px.

### Grid and alignment

- Of 144 fixed spacing values in the stylesheet, 140 (97%) sit on a 4px grid but only 77 (53%) on an 8px one. There
  are 14 different values.
- There is no shared column grid. Widths come from separate limits (34, 40, 44, 46, 52 and 56rem, and 62 and 65
  characters), so right-hand edges rarely line up.
- Layout changes at five unrelated points: 480px, 520px and 1024px by screen, 800px and 1056px by container.
- In the header, the logo sits about 7px higher than the menu text.

### Typography

- The stylesheet declares 17 distinct font sizes, including six fluid ranges. Several are overridden later in the file.
- The common sizes, 12.8, 14.4 and 16px, are too close to signal different roles.
- Font width takes six settings between 72% and 100%, with no stated role for each.

### Colour

- The palette is restrained, and yellow is reserved for the board with few exceptions (focus halo, button hover ring,
  text selection, a pale tint on hovered list rows).
- Leftovers remain: an unused gold token, a navy map-popup text colour outside the palette, and several names that
  all resolve to the same ink.
- White notices contrast with the grey ground at only 1.29:1, so the shadow does the separating.

### Navigation, depth and interaction

- **Town search exists only on the Ireland page.** From a brief, finding another town means going back first.
- **The menu loses its place.** "Towns" is marked only on the Ireland page, not on a county or a brief.
- **Section links disappear below 1024px**, where pages are longest: Navan's brief is 5,838px tall on a phone.
- **Every browser tab is titled "DwellWise".** No page sets its own title, so open briefs can't be told apart.
- **The footer has no links.** It holds one attribution and the non-statutory statement.
- Depth is one shadow shared by the board and every notice. Only the side list and table row headings are sticky, and
  controls change state with no transition.
- `DESIGN.md` says briefs get printed, but there is no print styling.

## 3. Redesign recommendations

### 3.1 Grid: 8-point, 12 columns

| Screen width | Columns | Margin | Gutter | Content |
|---|---|---|---|---|
| 1280px and up | 12 of 72px | 32px | 32px | 1216px, centred |
| 1024 to 1279px | 12, fluid | 32px | 32px | full width |
| 640 to 1023px | 8, fluid | 32px | 16px | full width |
| under 640px | 4, fluid | 16px | 16px | full width |

On the widest layout, spans land on exact multiples of 8:

| Columns | 3 | 4 | 5 | 6 | 7 | 8 | 12 |
|---|---|---|---|---|---|---|---|
| Width | 280px | 384px | 488px | 592px | 696px | 800px | 1216px |

- **Evidence pages:** main column 8, side column 4. Below 1024px they become one column.
- **Spacing:** margins, padding and gaps use 8, 16, 24, 32, 48 and 64 only. A 4px half-step is allowed inside small
  controls.
- **Alignment:** blocks start and end on column edges. Only running text has a separate limit, 640px.

### 3.2 Typography: four steps

| Step | Size / line height | Phone | Used for |
|---|---|---|---|
| Title | 64 / 64px | 40 / 40px | Place name or page title, once per page |
| Heading | 32 / 40px | 24 / 32px | Section headings, key facts |
| Body | 16 / 24px | same | Text, subheadings (semibold), inputs, menus |
| Small | 14 / 24px | same | Table cells, labels, chart axes, sources |

- Headings are bold, in normal width and sentence case. The heavy condensed capitals go.
- **Subheadings are semibold Body**, not a fifth size.
- **Caveats that change a figure's meaning move up to Body.** Only supporting detail and provenance stay Small.
- Three weights: 400, 600, 700.
- Title and Heading scale between their two sizes with a method that still responds to browser zoom.

### 3.3 Visual hierarchy

Each page answers four questions, in this order:

1. **Where am I?** Breadcrumb, title, place line.
2. **What can I do next?** One primary and one secondary button beside the title.
3. **What does the record say?** The dark fact band: up to four facts, each linking to its section.
4. **What is the evidence?** Panels in three ranks.

| Rank | Treatment | Examples |
|---|---|---|
| Lead | Main column, white panel | Planning decisions, Construction started, Questions for the council |
| Supporting | Side column, white panel | Map, Protected sites, Wastewater, Radon |
| Reference | No panel, Small text | Sources, Not screened |

- **Every fact is a statement.** The figure is large, but always sits with what it counts, its period and its detail.
- **The same fact keeps the same place on every town's page**, so towns are easy to compare. A fact with no data says
  so and never disappears or shows a false zero.
- **The band is the only large dark area above the footer.** Nothing else competes with it.

### 3.4 Layers and interaction

| Layer | Holds | Depth cue |
|---|---|---|
| 0 Ground | Page, reference sections, footer | Tinted background |
| 1 Panel | Fact band and evidence panels | White or dark fill, no shadow |
| 2 Sticky | Header and section links | 1px rule |
| 3 Temporary | Search results, phone menu, map pop-ups | Soft shadow; closes with Escape |

A panel never sits inside another panel. Groups within one use space and a 1px rule. Because only temporary things cast
a shadow, a shadow always means "this is on top, and you can close it".

| State | Cue |
|---|---|
| Hover | Link underline changes; button gains a ring; table row takes the ground tint |
| Focus | 3px dark outline with a gold halo; on dark areas, a white outline |
| Selected | Dark fill with white text, or semibold with an underline; never colour alone |
| Disabled or busy | Muted fill, with text saying why |
| Loading | Reserve the section's height so content doesn't jump |
| Incomplete | Hatched, as today's charts do for the current month |

Transitions last 120 to 160ms and cover colour, outline and shadow only. With reduced motion set, they are instant.

### 3.5 Header

**Desktop:** one 64px white sticky bar on the page grid.

- Left: logo and wordmark, level with the menu.
- Next: Towns, Screen a location, Cost estimate. Towns stays marked on county and brief pages.
- Right: "Find a town or village" search. Results open beneath it with the county beside each town, and work by
  keyboard.

**Breadcrumbs** sit above the title on inner pages and scroll away.

**Section links:** a 48px sticky row under the fact band that marks the current section. It scrolls sideways when it
doesn't fit. It replaces the side list, and works at every width. *The sample of layout A doesn't show this row.*

**Below 1024px:** the three links move into a labelled Menu button. Search stays in the bar. On phones the logo shows
its mark only, with "DwellWise" kept as its accessible name.

Each page also gets its own browser title, such as "Navan, County Meath: planning record".

### 3.6 Footer

A full-width band in the dark base colour with white text, on the same grid:

| Columns 1 to 5 | Columns 6 to 8 | Columns 9 to 12 |
|---|---|---|
| DwellWise and one line on what it does | **Explore:** Towns, Screen a location, Cost estimate | **About the record:** non-statutory statement, boundary attribution |

- The attribution and the non-statutory statement stay on every page: keep their wording, at Body size.
- The name appears as white text, so no second version of the logo is needed.
- Contact, source-code or accessibility links need the owner's decision. The app has no such pages today.

### 3.7 Colour: the three-colour rule

| Placeholder | Value | Role | Contrast measured |
|---|---|---|---|
| `[BASE_COLOR_1]` | `#17234f` dark blue | Text, fact band, chart bars, selected states, footer | 15.1:1 on white, 13.4:1 on the pale blue |
| `[BASE_COLOR_2]` | `#eef1f9` pale blue | Page ground, row hover | 5.4:1 under muted text |
| `[CONTRAST_COLOR]` | `#ffc53d` gold | Primary button, focus halo, latest point on a line chart | 9.6:1 under dark blue text |

- **The two base colours match** because they share one hue, dark and light. White, and lighter tints of the dark blue
  for muted text and rules, are neutrals rather than extra colours.
- **Gold mainly means "start here".** One gold button per screen. Gold is never text on white and never marks good, bad
  or urgent, which would read as a planning verdict.
- **Two exceptions:** the logo keeps its green and gold, and error text keeps a dedicated red, always with words.

### 3.8 Whitespace and spatial efficiency

| Change | Effect |
|---|---|
| Compact summary | Sample: first evidence at 458px on a 1440 × 900 screen (today 729px), before the section links are added |
| Main and side columns, each flowing at its own height | No stretched, half-empty panels |
| Towns A to Z in three columns (two on tablet) | List about a third of today's 2,241px on desktop |
| Merge identical source lines | Three protected-sites lines become one |
| Cost form in 7 columns, estimate sticky in 5 | Inputs and result seen together |
| 32px between panels, 24px or less inside groups | Space shows what belongs together |

## 4. Wireframe descriptions

Desktop is 1440px wide. Every page has the 3.5 header and 3.6 footer. "Main" is 8 columns and "side" is 4.

### Town brief (the sampled page)

1. **Summary.** Breadcrumb. Title and place line left. Right: "Screen a location" (gold) and "Estimate costs"
   (outlined).
2. **Fact band, 12 columns:** planning decisions, homes started, protected sites, sale price.
3. **Section links.**
4. **Main:**
   - Planning decisions: size buttons, any council caveat, counts, five rows, "Show all".
   - Construction started: monthly chart, then recent schemes.
   - Sale prices: line chart with its range labelled, and a table behind "Show as a table".
   - Question box.
5. **Side:** map of schemes, Protected sites, Wastewater with its full explanation, Sources.

Where a council rarely states homes, the planning fact gives all applications and names the council, as today.

### Ireland

1. **Summary.** Title "Ireland" and place line left. Right: a large town search in place of buttons. The header search
   stays hidden until this one scrolls away, so the page never shows two.
2. **Fact band:** three facts in equal columns.
3. **Counties, 12 columns:** 26 links in four columns, moved up from last.
4. **Main:** Planning applications, Construction started, Sale prices.
5. **Side:** question box, about the data and its lag.
6. **Map of schemes, 12 columns, 480px tall,** with its legend above.

### County

1. **Summary and fact band,** as on a town, with the number of towns in the place line.
2. **Towns compared, 12 columns,** because its table has seven columns. The sort control sits on the heading row.
3. **Main:** Planning applications, Construction started, Sale prices. **Side:** map.
4. **Towns A to Z, 12 columns:** three columns of links, letters as semibold Body.

### Screen a location

1. **Summary:** title, purpose, and what the tool will not do.
2. **Map in 8 columns; typed coordinates and pin controls in 4.** After a pin, the 4-column panel shows the town and
   what was found.
3. **Main:** Questions for the council, Planning applications by size, Recorded monuments.
4. **Side:** Zoning, Protected sites, Radon, Not screened (always visible).

There is no fact band here: the questions are the result, and a band of counts would look like a score.

### Cost estimate

1. **Summary:** title, purpose, and the note that nothing is filled in for the user.
2. **Form, 7 columns:** Development contributions, then The scheme. Short numeric fields pair up two to a row.
3. **Estimate, 5 columns, sticky:** total and cost per home on the dark fill, then each line's working. Before the first
   calculation it says what will appear. Area sale prices sit beneath, labelled as a comparison and not a valuation.

### Phone, 375px

- Order: header, breadcrumb, title, place line, buttons, facts, section links, evidence, footer.
- Facts sit two by two. Everything else is one column, main before side.
- Panels have 16px side padding. Wide tables scroll inside their own region with the first column fixed.

### Print

Header, footer, buttons, section links, maps and the question box are left out. The fact band prints as an outlined
box, all table rows are shown, and sources with dates close the page. The non-statutory statement is kept.

## 5. Style guide

### Type

| Role | Step | Weight |
|---|---|---|
| Page title | Title | 700 |
| Section heading, fact figure | Heading | 700 |
| Subheading, button, current link | Body | 600 |
| Text, input, menu link | Body | 400 |
| Table heading, label | Small | 600 |
| Table cell, source, chart label | Small | 400 |

Typeface: Archivo, already in the repository, at normal width, unless `[BRAND_GUIDELINES]` names another. Everything is
in sentence case, and figures line up in columns.

### Spacing

| Token | Value | Use |
|---|---|---|
| half | 4px | Inside small controls only |
| 1 | 8px | Heading to its description, between chips |
| 2 | 16px | Between buttons; phone margin |
| 3 | 24px | Between groups in a panel |
| 4 | 32px | Panel padding; gutter; between panels |
| 5 | 48px | Footer padding |
| 6 | 64px | Before the footer |

### Colour use

| Element | Fill | Text or mark |
|---|---|---|
| Page | `[BASE_COLOR_2]` | `[BASE_COLOR_1]` |
| Header, panel | White | `[BASE_COLOR_1]` |
| Fact band, footer | `[BASE_COLOR_1]` | White |
| Primary button | `[CONTRAST_COLOR]` | `[BASE_COLOR_1]` |
| Secondary button | None | `[BASE_COLOR_1]`, 2px outline |
| Selected size | `[BASE_COLOR_1]` | White |
| Chart | White | `[BASE_COLOR_1]`; hatched while a month is incomplete |

### Sizes and shape

- Main controls are 48px tall; the header search is 40px; size buttons and controls inside tables are 32px.
- Panels, buttons and inputs share a 4px corner radius.
- Rules are 1px, outlines 2px, focus 3px.
- Breakpoints: 640, 1024 and 1280px, replacing today's five.

## 6. Implementation notes

### Decisions made

1. **The plan, in blue and gold.** Approved 2 January 2027.
2. **A wording conflict found in the audit:** Ireland and county pages can show a share such as "83% of decided ones
   granted" (Meath, 2 January). That share was removed from the brief because it reads as a likelihood. Approved:
   it goes here too.

### What it replaces

- `DESIGN.md` is rewritten from the built result, and rule 10 in `CLAUDE.md`, which reserves yellow for the board,
  changes in the same pull request as the look.
- The board, cable ties, printed border, capitals and side list are removed.
- Facts, sources, caveats, accessibility behaviour and page addresses stay as they are.

### Suggested order, one pull request each

1. **Foundations and town brief:** tokens, header, footer, search, section links, page titles, and the sampled page.
   Every other page takes the new colours, type and panels, so the site never shows two looks.
2. **Ireland and county layouts.**
3. **Screen a location and Cost estimate layouts.**
4. **Print, removal of unused styles and a final accessibility check.**

### How to tell it worked

The web app has no visitor analytics, so engagement can't be compared before and after. These can be checked:

| Measure | Today | Target |
|---|---|---|
| First evidence, Navan brief, 1440 × 900 | 729px | 540px or less |
| First evidence, Navan brief, 375 × 812 | 917px | 810px or less |
| Meath page height, 1440px | 6,027px | 4,500px or less |
| Pages with town search | Ireland only | All |
| Widths with section links | 1024px and up | All |
| Declared font sizes | 17 | 4 steps, two of them fluid |
| Spacing on the 8px grid | 53% | 100%, apart from the 4px half-step |

The sample measured 458px and 748px for the first two, without the section links. Targets are design goals, not
predictions. Also have three to five people preparing a scheme find a town, name its nearest protected site and start a
screening, on the old and new versions.

### Check while building

- Long names, such as Laytown-Bettystown-Mornington-Donacarney, beside two buttons.
- Facts with long details, missing data, and councils that rarely state homes.
- 200% and 400% zoom, keyboard order, and sticky rows never covering the focused control (WCAG 2.2 AA). The two sticky
  rows use 112px together, so the section row should stop being sticky on short or zoomed screens.
- Loading, empty, error and assistant-off states for each section.

### Required assets

- Search, menu and close icons in one line weight.
- Approved footer wording, and any new links.
- `[BRAND_GUIDELINES]`, if it exists.

No new typeface, library or paid service is needed.
