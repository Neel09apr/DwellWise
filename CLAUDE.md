# DwellWise: the one context file

Read this first, every session. It holds **why** the project exists, **what is in
and out of scope**, the **rules**, and **where things stand**. The design lives in
[`docs/DESIGN.md`](docs/DESIGN.md); the README is the public front door. Do not
start other status or handoff files: they drift. Update the Status section in the
same pull request as the work it describes.

## Why this exists

DwellWise is a portfolio project built and operated like a production service.
It exists to demonstrate, in public, the skills behind **Cloud, DevSecOps,
Support/Monitoring, Cloud-SRE and Platform Engineering** roles:

- infrastructure as code (Terraform: Render, Supabase and GitHub for real; the
  AWS modules kept and tested against an emulator in CI),
- secure, keyless delivery (OIDC, least privilege, scanning, signed artefacts),
- reliable data pipelines,
- observability with service-level objectives, alerts and runbooks,
- containers and, later, Kubernetes.

The product gives that work a real purpose: an evidence-backed **pre-planning
brief** for housing schemes in Ireland, from one home to a township, built from public data. Every piece
of work should make one of those skills more visible or the product more useful.
If it does neither, it is drift.

## Scope

**In (v1)**, as specified in `docs/DESIGN.md`:

- Settlement search and a brief per settlement: wastewater capacity, planning
  precedents, protected sites nearby; nearby alternatives with capacity wait on the
  wastewater registers' licence (off the page since M14b).
- An optional AI summary written only over computed facts.
- A national planning dashboard on the Ireland page: applications granted,
  refused and pending, per county and month, refreshed nightly (F9).
- The platform around it: Terraform, CI/CD, scanning, monitoring, SLOs.

**In (v2)**, planned in `docs/DESIGN.md` §16, one milestone per pull request:

- A live developments dashboard: recent applications per county and town, what
  is new since the last nightly run, a map, and construction starts if the
  commencement notices' licence allows.
- Prices at area level only: the CSO price index (county, Eircode area) and, if
  its licence allows, Property Price Register sales aggregated per town.
- A cost and feasibility calculator: computed by code from the user's inputs and
  cited published rates (development contributions), never by the model.
- Constraint screening from openly licensed layers (protected sites, radon,
  landslide, monuments), each licence checked before it is fetched.
- An AI assistant that turns what the user wants into a ranked shortlist of
  towns with trade-offs, using only DwellWise's own API as tools and citing
  every number. It proposes evidence, never a planning outcome.
- A UI redesign, after the v2 features settle.

**In (v3)**, planned in `docs/DESIGN.md` §17 (agreed 29 November 2026), one
milestone per pull request:

- Fuller assistant answers (M16).
- Scheme size (one home to 100 or more) shaping the evidence, and counts of
  comparable decisions linked to their files, never a rate (M17).
- Screening a location the user marks: constraints, the record within 1 km,
  and the questions it raises for the section 247 meeting (M18).
- Permit costs filled in: the statutory planning fee by code, council
  contribution rates stored with their scheme and year (M19).
- The assistant over sites and scheme sizes (M20).

**Out**, unless this file is changed first:

- Planning advice or a likelihood of permission, from code or from the model,
  in any form (a percentage, a rate, "likely to be granted").
- A land price per square metre (no openly licensed source).
- Valuing a particular site or property, and individual sale addresses.
- Scraping listings or any source whose terms forbid reuse.
- Flood data (OPW licence is CC-BY-NC-ND).
- Applicant names or addresses, at any stage.
- User accounts (drafts stay in the browser for v1).
- Paid services of any kind.

## Rules

1. **$0 per month.** Free tiers only: Render, Supabase, Grafana Cloud, Sentry,
   GitHub Actions. No paid service and no cloud account that can bill.
2. **No AWS account.** The owner keeps AWS for another project (decided
   10 November 2026). The nightly pipeline runs on scheduled GitHub Actions, raw
   files go to Supabase Storage (S3-compatible), secrets are GitHub Actions
   secrets, metrics and alerts go to Grafana Cloud. Terraform applies the real
   Render, Supabase and GitHub settings through CI after approval; no click-ops.
   The AWS Terraform in `terraform/` is kept and will be tested against the
   Floci emulator in CI: call it "tested against an emulator", never "deployed".
3. **Original code only.** Everything here is written for this repository. Do not
   copy code from elsewhere; reuse knowledge of the problem, not files.
4. **Design first.** Changes of scope or architecture update `docs/DESIGN.md` in
   the same pull request, or before it.
5. **One milestone per pull request.** Each PR passes CI, says what was verified
   and what was not, and is merged only on the owner's go-ahead.
6. **Facts from code, never from the model.** The AI summary may only rephrase
   facts it is given, citing them.
7. **Domain wording.** "No spare capacity" means a Confirmation of Feasibility and
   possibly an upgrade: time and cost, not a refusal. Use the register's words.
   Evidence describes a town or a location the user marks (v3): its constraints
   and the record around it, never a verdict on it and never its value.
   "Residential" is not "housing".
10. **Design.** The visual system is [`DESIGN.md`](DESIGN.md) (recorded from the built site);
    product truth for design work is [`PRODUCT.md`](PRODUCT.md). Keep the hierarchy
    Ireland > county > settlement > brief with breadcrumbs; gold means "start here", one gold
    button a screen, and state is a mark, never a hue. No share or rate of applications granted,
    on any page. Change DESIGN.md in the same pull request as any change to the look (rewritten
    in M21a, 2 January 2027).
8. **Security defaults.** No long-lived cloud keys. Least privilege. Non-root
   containers. Every scanner suppression is scoped and gives its reason.
9. **Tests that can fail.** A new check is mutation-tested before it is trusted.
11. **Verify before claiming.** A scheduled job is "running" only after a scheduled
    run is seen; a requirement (TLS, a permission) is enforced only after every
    client is tested against it. Both lessons are in `docs/incidents/`.

## Layout

```
app/api        FastAPI: /health /ready /metrics, /v1 counties, settlements, briefs, stats; serves the web app
app/web        React + TypeScript; minimal, hierarchical: Ireland > county > settlement > brief
pipeline/      nightly ingestion (GitHub Actions): fetch, gzipped raw copy, validate, atomic load, prune
terraform/     stacks/observability (Grafana Cloud), stacks/github (repository settings), stacks/supabase (project security settings), applied by CI, state in Postgres; AWS bootstrap, stacks/data, modules (not deployed)
docs/          DESIGN.md; runbooks and decision records as they are written
.github/       CI: lint, tests (PostGIS), Trivy, gitleaks, plan/apply; images (GHCR, cosign, SBOM); Scorecard; nightly pipeline; uptime probe
ops/           backup uptime probe (stdlib Python, .github/workflows/uptime.yml; GitHub's cron is best effort); dburl.py
deploy/        Helm chart for the app, installed on a throwaway kind cluster in CI
```

## Status (2 January 2027)

| Milestone (DESIGN.md §14) | State |
|---|---|
| 1. Foundation: keyless CI, scanning, AWS modules (not deployed) | Merged |
| 2. Delivery: plan on PR, apply on approval, weekly drift check | Merged |
| 3. Data: pipeline core, counties and settlements | Merged (part 1) |
| 3. Data: planning applications (from 2020) | Merged (PR #18); loaded 17 Nov |
| 4–5. API and web app | Merged (PR #6); live at https://dwellwise.onrender.com since 17 Nov |
| 5. National planning dashboard (F9) | Merged (PR #19); live 17 Nov |
| 3. Data: nightly pipeline on GitHub Actions | Merged (PR #20); running nightly since 17 Nov |
| 5. Brief: planning precedents section (F4) | Merged (PR #24); live 21 Nov |
| 3/5. Data and brief: protected sites (SAC, SPA, NHA) and section 03 (F5) | Merged (PR #31); loaded and live 21 Nov |
| 6. Operate: uptime probe, incidents as issues, runbooks | Merged (PR #21); its schedule never fired, now a backup (see docs/incidents/) |
| 6. Operate: Grafana Cloud dashboards and alerts (Terraform) | Merged (PR #22); applied 21 Nov; all four alerts verified, alert email delivered |
| 7. Supply chain: SBOM, signed images, Scorecard | Merged (PR #32); images signed, nightly verifies before running (21 Nov) |
| 2. Delivery: GitHub settings as Terraform (ruleset on main, Dependabot alerts) | Merged (PR #33); applied 21 Nov |
| 5. Brief: wastewater section 01 as a link to the county register (F3) | Merged (PR #34); live 21 Nov |
| 1. Foundation: AWS Terraform applied to the Floci emulator in CI | Merged (PR #35); a required check |
| 2. Delivery: Supabase settings as Terraform (SSL enforcement); legacy public tables dropped | Merged (PRs #36, #37); SSL enforced, all Terraform state over TLS (21 Nov) |
| 8. Kubernetes: Helm chart on a throwaway kind cluster, Pod Security restricted | Merged (PR #38); a required check |
| 6. Operate: SLOs on Grafana Synthetic Monitoring, error budget and burn alerts, incident write-ups | Merged (PR #39); checks live, alerts verified 21 Nov |
| 6. Operate: error tracking (Sentry, API only) | Merged (PR #46); live 24 Nov, release seen in Sentry |
| v2 M9a: construction starts (commencement notices) on the Ireland, county and town pages; planning shows its source's lag | Merged (PR #50); loaded and live 24 Nov |
| v2 M9b: map of schemes of five homes or more, started and applied for (MapLibre, OpenFreeMap tiles) | Merged (PR #51); live 25 Nov. Note naming councils that rarely state units: merged (PR #53) |
| v2 M10: sale prices by Eircode area and county (CSO), brief section 04 | Merged (PR #54); loaded and live 25 Nov |
| v2 M11: cost estimate from the user's own figures (`/costs`, `GET /v1/costs`), linked from each brief | Merged (PR #64); live 26 Nov |
| v2 M12a: AI platform: `POST /v1/ask`, own-API tools, grounding check, limits, kill switch, scripted eval in CI | Merged (PR #66); live 26 Nov, switched on 26 Nov (Groq key on Render) |
| v2 M12b: assistant metrics and quota alerts (Grafana, Terraform), live eval workflow, question box on Ireland and briefs | Merged (PR #68); live 26 Nov. Refused price answers fixed (PR #70): thousands in narrow spaces, rejected tool calls retried |
| v2 M13: scheme assistant: code-ranked county shortlist (`GET /v1/shortlist`), follow-up questions, a token budget per question, the table and brief links beside the answer | Merged (PR #71); live 26 Nov, verified on the Ireland page. Shorter answers, no reading of prices (PR #72) |
| v2 M14a: UI frame: wide pages with a side list, header links, headline figures and one shared overview for Ireland and counties, towns compared on county pages, tables collapsed and keyboard-scrollable | Merged (PR #73); live 26 Nov, checked at 375, 768 and 1280 px |
| v2 M14b: the brief: four-figure summary strip, side list of sections, Nearby alternatives off the page, question box below the evidence | Merged (PR #74); live 26 Nov |
| M15b: UI revisit, the brief as a site notice (statutory-yellow board, pinned notices, self-hosted Archivo, PRODUCT.md) | Merged (PR #75); live 26 Nov |
| M15c: Ireland and county pages as site notices (shared board, every section a pinned notice, towns compared first on counties, partial month hatched) | Merged (PR #76); live 26 Nov |
| M15d: cost estimate and question box as notices (board shows the user's own total and per-home cost; square ruled inputs, black plate buttons) | Merged (PR #78); live 26 Nov |
| M15e: finish review (board lines as prescribed statements, the notice's printed border), root DESIGN.md, rule 10 rewritten, old CSS removed | Merged (PR #79); live 27 Nov. Shorter shortlist answers (PR #80) |
| UI polish: sentence-case data labels, four-step type scale, 4px spacing grid, no glyph icons | Merged (PR #81) 28 Nov; checked at 1280 and 375 px |
| UI space and hierarchy: short notices paired on wide pages (container queries), board lines two-up, construction its own notice, precedents show five rows | Merged (PR #82) 28 Nov; Navan's brief 4,535 → 4,022 px tall at 1440 px |
| UI: side list marks the notice in view (`aria-current`, native `:target-current` with an observer fallback); county and precedents tables sort by any column | Merged (PRs #83, #84) 28 Nov; `aria-current` fix for native highlighting (#84) verified live 29 Nov (Chrome 158) |
| UI: zoom-safe headline sizes (every fluid font size mixes rem with vw, max at most 2.5× min) | Merged (PR #93); live 29 Nov, checked at 720 px: no overflow |
| Dependencies: nine Dependabot updates (ruff, boto3, fastapi 0.165, web group incl. Vite 8, AWS provider 6.74, pinned actions); sentry-sdk 3 with `data_collection` keeping IPs, cookies, bodies and frame variables out | Merged (PRs #41, #85–#92); live 29 Nov (c277ca0) |
| v3 M16: fuller assistant answers (an answer first, evidence in short paragraphs, periods and dates in words, a closing pointer to the brief; 250 words, shortlists 140) | Merged (PR #99); live 29 Nov. Numbers in digits, no size words, busy told apart from an outage (PR #100, live 29 Nov); judging words refused by code after one rewrite (PR #101, live 29 Nov); number words, codes and county-for-town figures; a narrow-spaced number read either way (PR #102, live 1 Dec); source markers stripped (PR #106, live 1 Dec) |
| v3 M17a: scheme size bands and council file links (`?size=` on the brief's precedents, `link` per application, councils that rarely state units named) | Merged (PR #104); live 30 Nov after a 10-minute brief outage (the column shipped with the code; see docs/incidents/) |
| v3 M17b: size buttons on the brief's planning precedents (size in the URL, the counts' wording, file links, no grant rate) | Merged (PR #105); live 30 Nov, checked on the deployed brief |
| Code audit: activity modules merged (`activity.py`), size wording into `planningText.ts`, one test pinning the helpers copied across images | Merged (PR #107); live 1 Dec, endpoints checked |
| 6. Operate: a brief in the synthetic checks (Navan's every 5 minutes from two probes) and the alert "Brief failing" | Merged (PRs #108, #109); applied 1 Dec, first check 200 in 277 ms |
| Brief board: every planning application, not a false zero, where the town's council rarely states homes (Mallow) | Merged (PR #110); live 3 Dec, Mallow and Navan checked |
| v3 M18a: screening a marked location (`POST /v1/sites/screen`): its town, protected sites and applications within 1 km by size, questions for the section 247 meeting | Merged (PR #111); live 26 Dec, Navan and open Mayo checked, the sea refused |
| v3 M18c: the `/sites` page: a pin by click, drag, button or typed coordinates, then questions, protected sites, layers not screened and applications by distance; linked from the header and each brief | Merged (PR #135); live 26 Dec, checked in Navan |
| v3 M18b: recorded monuments (`dw.monument`), table and nightly source; 7% of records have no location and are kept as such | Merged (PR #136); loaded 26 Dec on the second run (151,308 records). The first failed on a short outage at the service: the reader now retries for a minute (PR #137) |
| v3 M18b: monuments on `/sites`: how many within 1 km, the nearest ten linked to their records, the question they raise, and the county's records with no location | Merged (PR #138); live 26 Dec, checked in Navan |
| v3 M18b: the EPA radon map (`dw.radon_area`), one dated copy published as a release and loaded by hand, not nightly | Merged (PR #139); loaded 26 Dec (68,007 areas, 54 MB; the database at 357 of 500 MB) |
| v3 M18b: radon on `/sites`: the EPA's statement for the location's area, and higher risk within 1 km | Merged (PR #140); live 26 Dec, checked in Navan |
| 3. Data: a nightly run keeps a source's rows when its data, the pipeline's code and the sources it reads are unchanged | Merged (PR #141); 59 of 63 nightly loads skipped, 27 Dec to 2 Jan |
| v3 M18b: generalised zoning (`dw.zoning`, `dw.zoning_area`), table and source, loaded by hand, not nightly | Merged (PR #147); loaded 2 Jan (86,183 areas, 41 MB; the database at 429 of 500 MB) |
| v3 M18b: zoning on `/sites`: the zones on the location or the nearest within 1 km, their plan and whether it has ended, and why there may be none | Merged (PR #148); live 2 Jan, checked in Navan, Naas and Letterkenny |
| M21a: a new look (docs/redesign-proposal.md): colours, type, header with town search, section links, footer, page titles, and the town brief in two columns with charts and a map (`?settlement=` on the map endpoint); the share granted removed from Ireland and counties | Merged (PR #149); live 2 Jan, every page type checked in Chrome. The section links marked the wrong section on Ireland and county pages; fixed in the next pull request |


## Next

1. Brief sections fill in as each data source lands (planning precedents first); the UI keeps its hierarchy (see `app/web/src/styles.css`).
2. Wastewater capacity: the registers may not be republished (DESIGN.md §6), so
   section 01 links to them and section 04 waits. Revisit only if the licence changes.
3. Render stays on its Blueprint until the provider can update free services (DESIGN.md §11).
4. v2 (DESIGN.md §16), in order: M9 live developments dashboard, M10 prices,
   M11 cost calculator, M12 AI platform layer, M13 scheme assistant, M14 UI redesign.
5. v3 (DESIGN.md §17), in order: M16 fuller answers, M17 scheme size and comparable
   decisions, M18 location screening, M19 permit costs, M20 assistant for sites.
   Check each source's licence and each AI provider's current terms before building on it.
6. M21, the new look (DESIGN.md §18), in order: M21b Ireland and county layouts, M21c location and
   cost layouts, M21d print and the final accessibility check.

## Verify a change

```bash
cd pipeline && ruff check . && ruff format --check . && pytest -q && cd ..
cd app/api && ruff check . && ruff format --check . && pytest -q && python -m dwellwise_api.export_openapi && cd ../..
cd app/web && npm run gen:api && npm run typecheck && npm test && npm run build && cd ../..
terraform fmt -check -recursive terraform
git status --short   # openapi.json and schema.d.ts must be unchanged
```

Database tests need `DATABASE_URL` pointing at PostGIS; they run in CI.
