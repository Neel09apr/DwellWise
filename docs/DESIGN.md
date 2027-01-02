# DwellWise system design

Status: **draft for review** · Owner: Neel Sawant · Last updated: 8 November 2026

## 1. Problem

Someone planning a small housing scheme in Ireland (a self-builder, a small
developer, an architect's client) walks into their first meeting with the
planning authority without knowing what the public record already says about
the town: whether the wastewater plant has spare capacity, what was granted or
refused nearby, which protected sites are close, and which nearby towns could
take the homes instead.

That evidence is public but scattered across registers, map services and PDFs.
DwellWise gathers it into one **pre-planning brief** the user can edit, check
and print.

## 2. Goals and non-goals (v1)

**Goals**

- A brief for a chosen settlement and proposal size, built from public data.
- A national view of planning activity: how many applications were granted,
  refused or are still pending, across Ireland and per county, refreshed nightly.
- Every fact traceable to its source and the date that source was captured.
- Runs at **$0/month** on free tiers, with no account that can bill.
- Operated like a production service: infrastructure as code, scanned
  delivery, monitoring with service-level objectives, runbooks.

**Non-goals**

- Planning advice or a likelihood of permission. The brief describes the
  town, never the user's site, and says so.
- Flood risk. The national flood maps are licensed CC-BY-NC-ND; no flood
  data is fetched or shown without written permission from the OPW.
- Applicant names or addresses. They are never fetched.
- User accounts in v1 (drafts stay in the browser; accounts are a later
  milestone).

## 3. Requirements

### Functional

| ID | The user can… |
|---|---|
| F1 | search for a settlement by name and county |
| F2 | enter a proposal: number of homes, houses or apartments |
| F3 | see wastewater capacity status for the settlement, in the register's own words, with the register edition date. **For now a link** to the county's Uisce Éireann register, since its terms do not allow republishing (§6) |
| F4 | see recent residential planning applications in the settlement and their decisions |
| F5 | see protected sites (SAC, SPA, NHA) within 1 km and 5 km |
| F6 | see nearby settlements with spare capacity, by distance. **Deferred:** it needs the capacity register's data (F3) |
| F7 | read an optional plain-English summary written over those facts. **Superseded** by the assistant (§16, M12 and M13), which answers questions over the same facts and checks every number |
| F8 | edit the brief, keep it in the browser, and print or export it. **Not built:** the brief is read-only; only the cost estimate keeps a draft in the browser |
| F9 | see planning activity for Ireland and each county: applications granted, refused and pending, by month, with the date the data was captured |

### Non-functional

| Area | Target |
|---|---|
| Availability | 99.0% of external health probes succeed per month (see §9 on free-tier cold starts) |
| Latency | Brief API p95 under 800 ms when warm |
| Freshness | Every source refreshed by a successful nightly run at least once in the last 48 hours |
| Correctness | Facts come from SQL and code, never from the AI step; the AI may only rephrase facts it is given |
| Cost | $0.00/month: free tiers only, no account that can bill |
| Security | No long-lived cloud keys; least-privilege roles; every pull request scanned |

## 4. Architecture

```mermaid
flowchart LR
  user["Browser<br/>React workspace"] -->|HTTPS| api["API<br/>FastAPI on Render"]
  api --> db[("Postgres + PostGIS<br/>Supabase")]
  api -.->|"assistant (optional)"| llm["LLM API<br/>Groq free tier"]

  subgraph gha["GitHub Actions"]
    sched["Schedule<br/>nightly"] --> fn["Pipeline container"]
  end
  fn --> raw["Supabase Storage<br/>raw snapshots (S3 API)"]
  fn --> obs

  sources["Public sources<br/>registers · planning API · boundaries · protected sites"] --> fn
  fn -->|"validated load"| db

  probe["Uptime probe<br/>status page"] --> api
  api --> obs["Grafana Cloud / Sentry"]
```

| Component | Responsibility | Runs on |
|---|---|---|
| Web (`app/web`) | The workspace: search, proposal, brief, edit, print | Static files served by the API container |
| API (`app/api`) | Read-only queries that assemble a brief; optional summary; health and metrics | Render free web service (Docker) |
| Database | Settlements, capacity, applications, protected sites, snapshot log; PostGIS for spatial joins | Supabase free (500 MB) |
| Pipeline (`pipeline/`) | Fetch each source, store the raw file, validate, transform, load | Scheduled GitHub Actions job running the pipeline container, nightly |
| Raw store | Dated, immutable copies of every fetched file | Supabase Storage bucket through its S3-compatible API |
| Infrastructure (`terraform/`) | Terraform for Render, Supabase and GitHub settings, applied by CI; the AWS modules are kept and applied to the Floci emulator on every pull request, never deployed | GitHub Actions |

**Why this split.** The API only reads, so it can scale and fail
independently of ingestion. The pipeline is the only writer, so every change
to the data is logged against a run and can be replayed from the raw store.

## 5. Data model

```mermaid
erDiagram
  settlement ||--o{ capacity_status : has
  settlement ||--o{ planning_application : contains
  settlement }o--o{ protected_site : near
  snapshot ||--o{ capacity_status : loaded_by
  snapshot ||--o{ planning_application : loaded_by

  settlement {
    int id PK
    text name
    text county
    text name_key "normalised: lower case, letters only"
    geometry boundary "EPSG:2157"
  }
  capacity_status {
    int settlement_id FK
    text plant
    text status "NO SPARE CAPACITY | LIMITED CAPACITY | SPARE CAPACITY"
    date edition_date
    uuid snapshot_id FK
  }
  planning_application {
    text authority PK
    text application_number PK
    date received
    text decision
    text decision_class "granted | refused | pending | withdrawn | other"
    date decided
    text county
    int units_stated
    bool residential
    geometry location "EPSG:2157"
    text settlement "CSO code of the containing settlement, if any"
    uuid snapshot_id FK
  }
  protected_site {
    text designation PK "SAC | SPA | NHA"
    text site_code PK "an NHA can share its code with a SAC"
    text name
    text url "the site's NPWS page"
    geometry boundary "EPSG:2157, simplified to about 10 m"
    uuid snapshot_id FK
  }
  snapshot {
    uuid id PK
    text source
    timestamptz fetched_at
    text s3_key
    text sha256
    int rows_loaded
    text status
    text code_sha256
    boolean unchanged
  }
```

Rules carried over from the problem domain:

- **Name matching.** Registers and boundary data spell some towns differently
  and some names repeat across counties. Joins use a normalised name *and* the
  county; a settlement served by several plants takes the worst status.
- **Capacity wording.** "No spare capacity" means a Confirmation of
  Feasibility from Uisce Éireann and possibly an upgrade: time and cost, not
  a refusal. The UI uses the register's words and never colours or phrases it
  as a block.
- **Residential is not housing.** Many residential applications create no
  dwelling (extensions, retention). The brief says "residential planning
  applications" unless it filters to new dwellings. In the data, `residential`
  is true only when an application states dwellings: a unit count above zero
  or a one-off house.
- **County comes from the planning authority.** The 31 authorities map onto the
  26 counties (the four Dublin councils to Dublin, city and county councils
  together). An authority the table does not know rejects the run.
- **Planning activity counts applications, not projects.** One scheme can be
  filed, withdrawn and filed again. The dashboard says "applications" and shows
  whether it counts all applications or residential ones only.
- **Decision classes.** Councils word decisions differently ("Conditional",
  "Grant Permission", "Refuse"). The pipeline maps each raw decision to a class
  through one tested table; anything unmapped is counted as "other" and raised as
  a validation warning, never guessed. The raw wording is kept. A blank decision
  falls back to the application's status (withdrawn, invalid), otherwise it is
  pending. Against the data from 2020, the table recognises all but 0.1% of rows.
- **Planning activity is not construction.** A grant is not a start on site.
  Construction starts need commencement notices, which are a separate source
  with their own licence check (open question below).
- **Protected sites are near the town, not the site.** The brief lists SACs,
  SPAs and NHAs whose boundary lies within 5 km of the settlement boundary, with
  the shortest distance between the two boundaries, banded "touches or overlaps
  the town", "within 1 km" and "within 5 km". It describes the town's
  surroundings; it is not an Appropriate Assessment screening and says so.
  Proposed NHAs are not in v1. Boundaries are fetched simplified to about 10 m,
  which cuts the SPA download from 47 MB to 4 MB and is far finer than the bands.
  A site published as several features is merged into one.
- **Coordinates** are stored in Irish Transverse Mercator (EPSG:2157) and
  reprojected only for display.

## 6. Pipeline

One pipeline run per source, scheduled nightly on GitHub Actions, each step idempotent and
keyed by a run id.

**Schema changes ship before the code that reads them.** Migrations
(`pipeline/sql/*.sql`) run only when the pipeline runs, while the API deploys on
merge. A new column therefore lands in its own pull request; after it merges, the
pipeline is run by hand (`workflow_dispatch`, one source is enough) and only then
does a pull request that reads the column merge. Learned when a brief read a column
the database did not yet have (`docs/incidents/2026-11-30-brief-read-a-column-before-it-existed.md`).

0. **Register** the source in `dw.source` (name, attribution, position) before
   anything else, so a source whose first run fails is still known. Sources are
   declared once, in `pipeline/dwellwise_pipeline/sources` (`SOURCES`, whose order
   is also the dependency order: each source lists the sources it needs in
   `after`). The API reads `dw.source` for `/ready` and for a settlement's list of
   sources; it keeps no list of its own. Retiring a source means removing it from
   `SOURCES` and deleting its row in a migration.
1. **Fetch** the source and write the untouched file, gzipped, to
   `raw/<source>/<YYYY-MM-DD>/<run_id>.geojson.gz` in the raw store, with the
   SHA-256 of the uncompressed file. Copies older than 7 days are pruned after
   each run, except the newest copy of each source (planning is about 10 MB a
   night compressed, so the 1 GB free Storage holds the window easily).
2. **Validate** before touching the database: expected columns present, no
   applicant name or address fields, row count within ±20% of the last good
   run (configurable per source), geometries valid.
   Then **skip** the source if nothing that shapes its rows changed since they were
   loaded: the same SHA-256, the same pipeline code and SQL (hashed together), no
   newer load of a source in its `after`, and its rows still in the table. The run
   is recorded as `loaded` with `unchanged` set, so its data counts as fresh.
   Replacing a table nightly keeps room for two copies of it, and most sources
   rarely change (planning was the same on 38 of its first 46 loads).
3. **Transform** into the table shapes above.
4. **Load** into staging tables, then swap into the live tables in one
   transaction. A failed run leaves yesterday's data in place.
5. **Record** a `snapshot` row and emit metrics: rows loaded, duration,
   outcome, data age.

A failed run fails the workflow (GitHub emails the owner) and, once monitoring
lands, raises a Grafana Cloud alert. A run can be replayed from any stored raw
file, which makes backfills and bug fixes cheap. What to do when it fails:
[`docs/runbooks/pipeline-failed.md`](runbooks/pipeline-failed.md).

**Sources (v1)**

| Source | What | Licence |
|---|---|---|
| Uisce Éireann wastewater capacity registers | Plant status per settlement | **Not reusable.** Not among Uisce Éireann's CC BY 4.0 open datasets, and the water.ie terms forbid republishing without written consent (checked 21 November 2026). The brief links to the county register instead of loading it |
| National Planning Applications (Department of Housing, ArcGIS REST) | Applications and decisions | CC BY 4.0 |
| Tailte Éireann settlement boundaries | Settlement polygons | CC BY 4.0, attribution "© Tailte Éireann" |
| NPWS designated areas (ArcGIS REST, the service named on npws.ie) | SAC, SPA and NHA boundaries, one source each | CC BY 4.0 |
| Sites and Monuments Record, National Monuments Service (ArcGIS REST) | One point per recorded monument, with its class and county (M18b) | CC BY 4.0 |
| Radon Risk Map of Ireland, Environmental Protection Agency (one copy downloaded by hand, 26 December 2026) | Areas, each with how many homes are likely to have high radon: about 1 in 5, 10 or 20 (M18b) | CC BY 4.0 |
| Building Commencement and Completion Data, National Building Control Office (one CSV, refreshed each morning) | Residential commencement notices since 2020, one row per notice (M9) | CC BY 4.0 |
| CSO PxStat tables HPM04 (by Eircode routing key) and HPM05 (by county and council area) | Monthly sales, median and mean price of homes bought by households, all and new, since 2020 (M10) | CC BY 4.0 (CSO copyright policy) |

**Commencement notices (M9).** The file is about 280 MB with one row per
building. The source streams it and keeps only residential notices received
since 2020, one feature per notice, with the fields in `dw.commencement`; the
raw copy is that projection (about 3 MB), not the whole file, because the rest
holds street names, Eircodes and project names that identify one-off homes. A
project name is kept only for notices of five homes or more, and the API lists
nothing smaller. Two councils are spelt differently from the planning dataset
and are mapped by name; an unknown council or an impossible start date rejects
the run. This is the source that is fresh to the previous night: the planning
dataset itself runs about ten days behind, and the dashboard says so.

**Recorded monuments (M18b).** 151,308 records on 26 December 2026; the service
was last updated in June 2026. 10,879 of them (7%, from 1% in Meath to 23% in Laois)
are published at a dummy point, ITM (0, 0). They are kept in `dw.monument` with no
location, so a screen can say how many records in the county it could not place:
"none nearby" is only true of the rest. A point is not a monument's extent. The
service counts requests by the minute, so the reader waits a minute after a 429, and
it pages by record number: paging by offset took 12 to 39 seconds a page, by number
the whole layer takes about 35 seconds.

**Radon (M18b).** The EPA's server refuses automated requests, so the map is one copy
downloaded by hand, published as a release of this repository (`data-radon-2026-12-26`) and
checked against its SHA-256 before each load. It is not `nightly`: the pipeline loads it only
when named (`sources=radon`), and it is not in `dw.source`, so `/ready` never calls it
stale. Its 68,007 areas and 5.4 million points are simplified to about 20 m (the map's own
points are 30 to 60 m apart) and cut into pieces of at most 128 points: about 50 MB instead of 90.
Neighbouring areas are simplified separately, so thin gaps can open between them.

**Zoning (M18b).** The Department of Housing's Generalised Zoning Types, current plans, read from
its ArcGIS service and, like radon, loaded only when named (`sources=zoning`): it changes a few times
a year, and a reload needs room for two copies. The service simplifies the areas to about 2 m, which
leaves about a third of their size; slivers under 1 m² (493 of 86,686) are left out. Some 3,000 zones of plans (`dw.zoning`: the council's zone and
objective, the national type, the plan, its dates and its link) describe about 87,000 areas
(`dw.zoning_area`), so their text is stored once. The Department says the layer is a generalised copy
and not the legal zoning. Donegal is missing, and plans past their end date stay in it.

## 7. API

Versioned under `/v1`, JSON only, one error shape `{"error": {"code", "message"}}`.

| Method and path | Purpose |
|---|---|
| `GET /health` | Process is up (liveness) |
| `GET /ready` | Database reachable and data younger than 48 h (readiness) |
| `GET /metrics` | Prometheus metrics: request counts and latency by route, data age |
| `GET /v1/settlements?q=` | Search settlements |
| `GET /v1/stats/applications?county=&residential=&from=&to=` | Planning activity: counts by decision class, per county and per month, with the snapshot's capture date. No county means all of Ireland |
| `GET /v1/settlements/{id}/brief?units=&type=` | Assemble the brief: capacity, applications, protected sites (alternatives wait on the capacity registers' licence and are off the page since M14b), each with source and capture date. First slice live: planning precedents (residential applications in the boundary over five years: counts by decision class, the ten most recent, all applications for context); protected sites (SACs, SPAs and NHAs within 5 km of the boundary, nearest first); the other sections are listed as `pending`. `units` and `type` arrive with the capacity section |
| `POST /v1/settlements/{id}/brief/summary` | Optional AI summary over the brief's facts; rate-limited and cached |

Inside the API: routers (HTTP only) → services (brief assembly, rules above)
→ repositories (SQL). The OpenAPI schema is exported in CI and the web client
is generated from it, so the two cannot drift.

**Place.** Every endpoint scoped to a place takes a resolved `Place` (Ireland,
one county or one settlement; see `CONTEXT.md`) from a FastAPI dependency in
`place.py`, never raw text. One request names one place: a county and a
settlement together are a 422, an unknown one a 404, with one wording each. The
26 counties and the settlements are held in memory, loaded on first use and
reloaded hourly, so resolving costs no database round trip and each feature
query stays one round trip (§13). This replaced per-query `county_known` flags,
which disagreed: a county with a settlement outside it returned 0 homes for
commencements and ignored the county for prices (fixed 25 Nov 2026).

## 8. AI summary

- Input is the brief's facts as JSON with ids; output must cite those ids.
  A summary that cites an unknown id or a number not in the facts is
  rejected and the template summary is shown instead.
- Provider-agnostic (any OpenAI-compatible API); Groq's free tier by
  default (no retention of inference data by default; zero retention can be
  switched on), Cloudflare Workers AI's free allocation as the fallback.
  Gemini's free tier is not used: its terms let Google use unpaid prompts to
  improve its products, with human review (checked 26 November 2026). See §16.
- Cached by a hash of the facts, so repeat views cost nothing.
- If the quota is exhausted or the call fails, the brief is complete without
  it. The AI is never on the critical path.

## 9. Reliability

| SLI | SLO | Measured by |
|---|---|---|
| Availability | 99.0% of `/health` checks pass, rolling 14 days | Grafana Synthetic Monitoring, every 2 minutes from two locations (Terraform) |
| Latency | p95 under 800 ms for `/v1/…/brief` and `/v1/stats/…`, warm | API metrics |
| Freshness | 99.0% of `/ready` checks pass, rolling 14 days (every source under 48 h) | The same probes every 10 minutes; `dwellwise_data_age_hours` |
| Pipeline success | 95% of nightly runs succeed per 30 days | Snapshot log |

The objectives, the error budget, the burn-rate alerts and the policy when the
budget runs out are in [`docs/slo.md`](slo.md); write-ups in
[`docs/incidents/`](incidents/).

**Free-tier trade-off, stated up front.** Render's free service sleeps after
15 minutes idle and takes tens of seconds to wake. The synthetic `/health` check
every 2 minutes keeps it awake (one service uses about 730 of the 750 free hours
a month). The SLO is 99.0%, not 99.9%, over 14 days because Grafana Cloud's free
tier keeps 14 days of metrics. The error budget and any breach are written up
honestly rather than hidden.

**Why not GitHub's cron.** Availability was first measured by `ops/probe.py` on
a scheduled workflow every 10 minutes. GitHub fired none of its scheduled runs
in the first five hours (write-up in `docs/incidents/`), so the SLI moved to
Grafana's probes, which run on a fixed schedule and alert if they stop
("Synthetic checks missing"). The GitHub probe stays as a backup.

**Incidents are GitHub issues.** When a check fails all its attempts, the GitHub probe (when it runs)
opens an issue labelled `incident` (one per check: API down, data stale,
dashboard API failing) linking its runbook, and closes it with the outage length
when the check passes again. The issue list is the public incident log. Latency
over a check's budget is reported as "slow" in the run summary, never as down.
**Grafana Cloud, as code.** Its hosted scraper reads `/metrics` every minute
(bearer token). `terraform/stacks/observability` defines the scrape job, a
service dashboard (requests, p95 latency against the SLO, server errors, data
age, and the SLO panels) and alerts emailed to the owner, among them the two
error-budget burn alerts and the probe heartbeat described in `docs/slo.md`: slow responses (p95 of `/v1` over
0.8 s for 10 minutes), server errors (over 5% for 10 minutes, `/ready` excluded
because its 503 means stale data), data stale (over 48 hours) and metrics
missing (nothing for 20 minutes). Each alert links its runbook.

Each alert has a runbook in `docs/runbooks/`: API down, data stale, pipeline
failed; database near its 500 MB limit and Storage near its 1 GB limit come with
the Grafana alerts.

**Errors to Sentry.** Unhandled API errors (the 500s) go to Sentry's free tier,
tagged with the deployed commit (`RENDER_GIT_COMMIT`), so each one arrives with
its stack trace and the release that introduced it. Metrics say how many fail;
Sentry says why. It is off unless `SENTRY_DSN` is set; tracing is off because
Grafana covers latency; and frame local variables are not sent, because they
hold request headers and the database URL (a test checks a bearer token never
reaches an event). The pipeline is not wired in: its failures are failed
workflow runs and stale-data alerts.

## 10. Security

| Threat | Control |
|---|---|
| Leaked cloud credentials | None exist: CI uses OIDC and short-lived roles |
| CI compromise changing infrastructure | Plan role is read-only; apply needs the approved `production` environment; apply role limited to `dwellwise-*` and to roles under a permissions boundary it cannot change |
| Vulnerable dependencies or images | Dependabot; Trivy on the IaC and on both images (HIGH or CRITICAL with a fix fails the build); an SPDX SBOM attested to every published image |
| Tampered build artefacts | Images pushed to GHCR by digest and signed keyless with cosign (GitHub OIDC, Sigstore). The nightly pipeline runs only the digest it has verified was signed by this repository's `images` workflow on `main`. Render still builds the app from source; moving it to the signed image is the next step |
| Abuse of the AI endpoint | Per-IP and daily limits; cached responses; works without it |
| Secrets in git | gitleaks on full history; push protection on |
| Personal data | Applicant fields excluded at fetch and asserted absent at validation |
| Third-party content on the page | The CSP allows one outside host, OpenFreeMap, for map tiles and fonts only (no scripts); map pop-ups set text, never HTML |
| Secrets in error reports | Sentry gets no frame local variables and no default personal data; a test sends a bearer token and asserts it is absent from the event |

## 11. Environments and delivery

- **Pull request:** lint, test, type-check, Terraform plan, security scans, and
  the AWS modules applied to a throwaway Floci emulator (a service container in
  the CI job). A CI-only `floci_override.tf` points the provider at it; the
  stacks themselves are unchanged. The job applies the bootstrap, then the data
  stack with S3-native state locking in the bootstrap bucket, requires a second
  plan with no changes, and asserts the bucket and role controls with the AWS CLI
  (`.github/floci/check.sh`). An emulator is not AWS: it proves the code applies,
  converges and sets what it says, not that real IAM would evaluate the
  policies the same way.
- **Merge to main:** `.github/workflows/images.yml` builds both images,
  scans them with Trivy, pushes them to GHCR, signs each digest with cosign
  (keyless) and attests its SBOM; on pull requests it builds and scans without
  pushing. Terraform apply (Render, Supabase, GitHub) after approval; Render
  deploys. OpenSSF Scorecard runs weekly and on merge (`scorecard.yml`) and
  publishes its result.
- **GitHub settings:** `terraform/stacks/github`, applied by
  `.github/workflows/github-settings.yml` (plan on pull request and weekly,
  apply on merge; state in the `terraform_github` schema). It owns the
  repository's description and features, Dependabot alerts and security
  updates, secret scanning with push protection, the `main` ruleset and the
  environments. The ruleset: changes reach `main` only by pull request, with
  the seven CI jobs that always run (lint and tests, scans, the Floci and kind jobs) as required checks (path-filtered workflows are
  not required: a check that never runs would block the merge), no force
  pushes, no deletion, nobody can bypass. No approving review is required,
  because GitHub does not let an author approve their own pull request.
  Credentials come from a GitHub App installed on this repository only; each
  run mints a one-hour token, read-only for plans, so no personal token exists.
- **Supabase settings:** `terraform/stacks/supabase`, applied by
  `.github/workflows/supabase-settings.yml` (same plan/apply/weekly pattern,
  state in `terraform_supabase`). It manages only `supabase_settings`, and of
  that only SSL enforcement (on). Turning it on showed that Terraform's pg state
  backend did not use TLS, so `ops/dburl.py` now adds `sslmode=require`.
  Disabling auth sign-ups (the app has no user accounts) needs the
  `project_admin_write` permission, which would let the CI token change any
  project setting; it was switched off once in the dashboard instead, a recorded
  exception to "no click-ops".
  The project resource is deliberately not managed: the provider resets the
  database password when the configured value differs from state, and an
  imported project has none, so adopting it could rotate the live password.
  Credentials: a scoped Supabase access token in the `supabase-settings`
  environment, limited to this one project, expiring after 90 days, read-only
  except for SSL enforcement (read-write), and with no access to SQL, backups,
  API key secrets, the JWT secret or signing keys. Supabase has
  no OIDC exchange, so it is a stored token, rotated when it expires. On 21 November 2026 the
  last legacy objects in `public` were dropped (six tables and a view left by the
  old app, readable with the anon key through the Data API; two held a copy of
  the capacity register, which may not be republished). `public` is now empty
  and the anon role has no access to `dw`.
- **Kubernetes:** `deploy/helm/dwellwise` packages the app image as a Helm
  chart, and a CI job installs it on every pull request into a throwaway kind
  cluster, in a namespace that enforces the Pod Security `restricted` profile.
  The chart runs non-root with a read-only root filesystem (an `emptyDir` for
  `/tmp`), drops all capabilities, uses the runtime-default seccomp profile,
  sets requests and limits, mounts no service-account token, and ships a
  NetworkPolicy (ingress on the app port; egress to DNS and Postgres only).
  Secrets come from an existing Secret the chart only references. Liveness and
  readiness both use `/health`, not `/ready`: a stale or unreachable data source
  should leave the site serving its last good data with the age shown, not take
  every pod out of the Service. `helm test` runs a smoke check with the app's own
  image (no extra image to trust). Production stays on Render; the cluster
  exists only for the length of the job.
- **Render:** stays on its Blueprint (`render.yaml`), which is Render's own
  configuration as code. The Terraform provider cannot update free-tier web
  services (render-oss/terraform-provider-render#80, open as of v1.9.1) and the
  API refuses to create them, so Terraform would fail on its first change.
- **Observability:** `.github/workflows/observability.yml` plans the Grafana
  stack on pull requests and applies it on merge. Its state sits in the
  project's Postgres (Terraform's `pg` backend, schema `terraform_observability`),
  so no state service or extra account is needed; tokens are secrets of the
  `observability` environment. The stack's `terraform` service account has the
  **Admin** role: with Editor, Grafana Cloud let it create a folder but refused
  to read it back (`folders:read`), which broke the first apply. Admin is what
  Grafana documents for provisioning; on a one-person stack the wider scope
  (it could also manage users) is an accepted trade-off. A narrower custom role
  is the upgrade path if the stack ever has more users.
- **Nightly:** `.github/workflows/pipeline.yml` builds the same pipeline image
  CI scans and runs it at 03:17 UTC: migrate, every source in order, prune.
  Database and Storage credentials are secrets of the `nightly` environment, so
  no other job can read them; values reach the container through an env file,
  never a command line. It can also be started by hand for one source.
- **Staging and production:** two Supabase projects (the free tier allows
  two); staging receives every merge, production on release.

## 12. Cost

| Service | Use | Monthly |
|---|---|---|
| Render | API container | $0 (free web service) |
| Supabase | Postgres + PostGIS, 500 MB | $0 (free) |
| GitHub Actions schedule, Supabase Storage | Nightly pipeline and raw files (1 GB free) | $0 |
| Grafana Cloud, Sentry, uptime probe | Observability | $0 (free tiers) |
| Groq API (Cloudflare Workers AI fallback) | The assistant (`/v1/ask`), optional | $0 (free tiers, capped below quota) |
| GitHub Actions | CI/CD on a public repo | $0 |

## 13. Decisions

| Decision | Chosen | Instead of | Because |
|---|---|---|---|
| Brief engine | Deterministic facts + optional AI summary | AI agent choosing tools | Testable, reliable on free quotas, monitorable |
| Cloud account | None: GitHub, Render, Supabase, Grafana Cloud | AWS free plan | No account that can bill; AWS is kept for another project. The AWS Terraform is applied to the Floci emulator in CI instead |
| Pipeline runtime | Scheduled GitHub Actions | Lambda + EventBridge Scheduler | No cloud account needed; free on a public repo; runs replayable from the raw store |
| CI credentials for GitHub settings | GitHub App, one-hour installation token per run (read-only for plans) | Fine-grained personal access token | No long-lived personal token; scoped to one repository; least privilege per run |
| Render configuration | Blueprint (`render.yaml`) | Terraform `render-oss/render` | The provider cannot update free-tier services (issue #80); a Blueprint is Render's native config as code |
| Terraform state for Grafana, GitHub and Supabase | Postgres `pg` backend in Supabase | HCP Terraform, S3 | Free, already there, has locking; no extra account. Kept in its own schema |
| App hosting | Render free | AWS App Runner or ECS | No free tier on those; Render is free with Docker |
| Database | Supabase (Postgres + PostGIS) | Amazon RDS | Free without expiry; PostGIS included |
| State locking (AWS modules) | S3-native lock file | DynamoDB table | One less resource; Terraform 1.10+ |
| Encryption at rest | SSE-S3 | Customer-managed KMS key | A KMS key costs ~$1/month; recorded as a reasoned scanner suppression |
| v2 assistant | AI agent with DwellWise's own API as its only tools, numbers checked against tool output | Model answering from its own knowledge | Facts stay in code (rule 6); hallucinated numbers are caught by a test, not by a user. The brief itself stays deterministic |
| Valuation | Area-level price indices and town aggregates | Per-site valuation | No free per-site data; sale addresses are personal data; area evidence fits a town-level brief |

## 14. Milestones

1. **Foundation** (done): keyless CI, scanning, AWS modules (written, not deployed;
   applied to the Floci emulator on every pull request).
2. **Delivery** (done): plan on pull request, apply on approval, drift check.
   Moves to the Render, Supabase and GitHub providers.
3. **Data:** pipeline core with counties and settlements (done); nightly run on
   GitHub Actions with raw copies in Supabase Storage; capacity registers,
   planning applications and protected sites; tests on fixtures; replay from the
   raw store.
4. **API** (first slice done): `/v1` endpoints, health, readiness, metrics; tests against a
   PostGIS container in CI.
5. **Web** (first slice done): hierarchical web app on the `/v1` API. The
   Ireland page becomes the national planning dashboard (F9) once planning
   applications load; each county page shows its own figures.
6. **Operate:** uptime probe with incidents as issues and runbooks (done);
   Grafana Cloud dashboards (service health and the same planning counts as
   metrics) and alerts, defined in Terraform; error tracking.
7. **Supply chain:** SBOM, signed images, OpenSSF Scorecard.
8. **Kubernetes:** Helm chart deployed to a throwaway kind cluster in CI on every
   pull request, under the Pod Security `restricted` profile.

v2, detailed in §16:

9. **Live developments dashboard.**
10. **Prices** (area level).
11. **Cost and feasibility calculator.**
12. **AI platform layer.**
13. **Scheme assistant.**
14. **UI redesign.**

## 15. Open questions

- Which register editions to keep: latest only, or history to show status
  changes over time?
- Whether staging needs its own Storage bucket or can share one with a prefix.
- How far back to load planning applications. v1 loads applications received
  from 1 January 2020 (about 264,000 of 513,000), to stay well inside the 500 MB
  database; widen it once the table's size is measured.
- ~~Whether commencement notices can be used.~~ Settled 24 Nov 2026: the
  National Building Control Office publishes them nationally under CC BY 4.0,
  refreshed daily (the Department's yearly files are CC BY-SA and stop in 2021).
- ~~The Property Price Register's reuse terms.~~ Not needed: the CSO's HPM04
  and HPM05 tables give the same sales as area statistics under CC BY 4.0
  (25 Nov 2026), without addresses.
- Each free AI tier's current limits and data terms; published figures
  disagree. Confirm in the provider's own documentation before M12.

## 16. v2: live developments, prices, costs and an AI assistant

Agreed 24 November 2026. The same constraints hold: $0 a month, open licences
only, facts from code, one milestone per pull request. The AI proposes
evidence; it never predicts a planning decision or values a site.

**M9. Live developments dashboard.** The Ireland, county and settlement pages
show recent applications (newest first), what is new since the last nightly
run, and a map (MapLibre with free vector tiles whose terms allow it). Every view
states when the data was captured and the newest application date in the
source, so "as recent as last night" is shown, not assumed. Commencement
notices add construction starts if their licence allows; otherwise the
dashboard shows applications and decisions only. Data age stays under the
existing freshness SLO.

Built in two parts. M9a (PR #50): construction starts from commencement notices
on the Ireland, county and town pages, and the planning panel's note on how far
its source runs. M9b: a map on the Ireland and county pages of schemes of five
homes or more, started (filled, survey blue) or applied for (ringed, grey), last
12 months, from `GET /v1/map/developments` (GeoJSON, coordinates rounded to
about 10 m). Nothing smaller is placed on a map. MapLibre GL (BSD-3) is loaded
only when a map is shown; tiles, fonts and sprites come from OpenFreeMap (free,
no key, no cookies), so the CSP allows `https://tiles.openfreemap.org` for
images and connections and `worker-src 'self'` for MapLibre's bundled worker.
Pop-ups are built with `textContent`, never HTML. Responses are gzipped.
Councils that state a number of units on under 10% of their applications in
the period (Cork County and Dún Laoghaire-Rathdown at 0%, South Dublin 4%,
Dublin City 6%, measured 25 Nov 2026) are named under the map, with their
share: their applications cannot be sized, so an empty area there is a gap in
the source, not an absence of schemes.

**M10. Prices, area level.** The CSO Residential Property Price Index (PxStat
API, CC BY 4.0; county and Eircode routing area) as a trend per county and per
settlement's routing area. Property Price Register sales, aggregated per town
(count and median by year, no addresses, small groups suppressed), only once
its terms are confirmed. A new brief section with the source and date of each
figure. Not a valuation of any site.

Built (M10): the CSO publishes the same stamp duty data as monthly statistics
by Eircode routing area (HPM04, 139 areas) and by county and council area
(HPM05), so the Property Price Register is not needed and no address is ever
fetched. A town has no figures of its own: it gets the routing area that most of
its commencement notices carry (only the first three characters of an Eircode
are kept, never the full code), and the response says how many notices that
is; with none, its county's figures, and it says so. Counties split into city
and county (Cork, Galway, Limerick, Waterford) show each part. Suppressed small
counts stay "not published". The brief gains section 04, "Sale prices nearby".

**M11. Cost and feasibility calculator.** Deterministic code: build cost per
square metre, the council's development contribution charges (from its
published scheme, cited with its date), professional fees, finance and a
contingency. Every input is the user's or a cited published rate; the result
shows its working. Stays in the browser like drafts.

As built (26 November 2026):

- `GET /v1/costs` computes the estimate (`app/api/dwellwise_api/costs.py`):
  land if given; build (homes × floor area × €/m²); development contributions
  per m² or per home; professional fees and contingency as a share of build;
  finance at a yearly rate for a number of months on half the cost before
  finance, as if drawn evenly. Each line carries its working in words. VAT is
  excluded and the response says so. No database, no model: the AI layer
  (M12) calls the same endpoint as a tool.
- Contribution rates are not stored. Schemes differ by council (per m², per
  home, thresholds, supplementary schemes for particular areas), are indexed
  every year and change with temporary waivers, so a stored rate would go
  wrong without anyone noticing. The page links each of the 31 councils'
  websites and the user enters the rate from the current scheme.
- Nothing is prefilled. Empty fields show hints; the build cost hint cites the
  SCSI's Real Costs of New Apartment Delivery (December 2025), a copyright
  report cited, never copied.
- `/costs` is a page of its own (the user's scheme is not the town's evidence,
  rule 7). Each brief links to it with its county and settlement; there the
  town's latest median sale price (M10) sits beside the cost per home, as an
  area figure. No margin and no residual land value: that would value a site.
- The form's figures stay in the browser's localStorage; the server keeps
  nothing.

**M12. AI platform layer.** The engineering core of v2:

- One thin client for OpenAI-compatible APIs; Groq free tier first,
  Cloudflare Workers AI as the fallback (Gemini's free tier trains on prompts,
  so it is out). The key is a secret on Render; nothing runs without it.
- Tools are DwellWise's own API only: search settlements, read a brief,
  national and county statistics, price index, cost calculator. No web access,
  no free-form SQL.
- Every number in an answer must appear in a tool result from the same run;
  an answer that fails the check is rejected, not shown. Text from public
  sources is treated as data, never as instructions.
- An evaluation set of questions runs in CI against recorded tool results, so a
  prompt or model change that breaks grounding fails the build.
- Per-IP and daily limits, responses cached by input, a kill switch, and the
  site fully usable with the AI off.
- Token use, latency, refusals and failures as Prometheus metrics on the
  Grafana dashboard, with an alert when the daily free quota is close.

Delivered in two pull requests. **M12a** (as built, 26 November 2026):

- `POST /v1/ask {question, settlement?}` (`app/api/dwellwise_api/ask.py`).
  The model (Groq `openai/gpt-oss-120b`, temperature 0) may call tools for at
  most five rounds, then answers in at most 150 words.
- Tools (`ai_tools.py`) are six allow-listed GET routes of DwellWise's own API,
  run in-process through the app's ASGI interface, so arguments meet the same
  validation and place resolution as a visitor's request: settlement search,
  brief, application and commencement statistics, sale prices, cost estimate.
  Undeclared arguments are dropped; a path argument is percent-encoded so it
  cannot reach another route. Results are trimmed to 6,000 characters to stay
  inside the free tier's tokens per minute.
- Grounding (`grounding.py`): every number in the answer must equal, by value,
  a number in a tool result from the same run or in the question. Rounded,
  converted or added-up figures fail. A failing answer is replaced by a
  refusal and never shown.
- Limits: 10 questions per IP per hour, 800 a day (below Groq's 1,000), answers
  that passed cached for 24 hours by question and town. Without a key, or with
  `AI_ENABLED=false`, `/v1/ask` answers 503 and nothing else changes. Questions
  are held only in memory for the cache and never logged with an address.
- Evaluation: `tests/ai_eval/cases.json` holds ten scripted transcripts (written
  by hand, not recorded from a model) replayed through the real loop in the
  required CI check: exact figures shown; rounded and summed figures refused;
  a tool not on the list never run, including when a tool result carries an
  injected instruction; a model that never stops calling tools refused.

**M12b** (as built, 26 November 2026; the Groq key went live on Render the
same day):

- Metrics: questions by outcome (answered, refused, cached, limited,
  unavailable), model calls and tokens by provider, the model's tool calls by
  tool and status, answer time, and today's questions and tokens beside their
  limits. Four panels on the service dashboard.
- Honest SLOs: `/v1/ask` is left out of the latency SLO alert and panels (a
  model call takes seconds) and out of the server-error ratio (it answers 503
  when its model is unreachable, which has its own metric). The model's tool
  calls carry an internal host and are not counted as visitor requests.
- Alerts at 80% of the daily question cap and of Groq's free 200,000 tokens a
  day, with a runbook (`docs/runbooks/ai-quota.md`). Today's counts live in
  memory, so a restart on Render's free plan resets them; Groq's own 429 is the
  backstop.
- Live evaluation (`.github/workflows/ai-eval.yml`): the real model over seven
  of the eval questions, answered from their recorded tool results. A case
  passes when the answer is grounded and the model called the tools listed; a
  failing case is asked once more. Weekly, by hand, and on pull requests that
  change the assistant; not a required check, because the model is not
  deterministic and the quota is shared with the live site.
- The question box: on the Ireland page and on each brief ("Ask about Navan"),
  shown only when `GET /v1/assistant` says the assistant is on. The answer is
  shown as plain paragraphs (the prompt asks for plain text, and any Markdown
  symbols are stripped, never rendered), with the sources it was checked
  against; a refusal is shown muted.

**Fallback provider** (29 November 2026). Groq's free tier ran out on a day of
testing; its Acceptable Use Policy forbids extra accounts to go past its limits,
so the fallback is a second provider: Cloudflare Workers AI, free 10,000 neurons
a day, the same `gpt-oss-120b`, no training on prompts and no retention, tool
calls checked against its OpenAI-compatible endpoint before it was switched on.
Cerebras was ruled out: its only free offer is a one-time trial credit behind a
payment method (rule 1). Configured by `AI_FALLBACK_*` settings (the token and
base URL as Render secrets); `docs/runbooks/ai-quota.md` holds the token's
expiry and renewal.

**M13. Scheme assistant.** The user describes a scheme ("eight homes in Cork,
which towns?"). The assistant asks what is missing, compares towns through the
tools, and returns a shortlist with the trade-offs, links to each brief and a
citation for every figure. It describes towns and evidence; it does not say
whether permission would be granted.

Decided 26 November 2026 (grilled before building):

- **Code ranks, the model explains.** `GET /v1/shortlist?county=&sort=` lists a
  county's towns side by side and returns the top five, with how many towns the
  county has. Columns, each from a loaded source: residential applications
  granted, refused and pending inside the boundary over the brief's five years;
  homes started in the last 12 months; protected sites touching the town or
  within 1 km; the latest CSO median sale price for the town's Eircode area.
  No population (not loaded) and no refusal rate (it would read as a likelihood
  of permission).
- **One stated sort, no score.** `sort` is one of started (default, highest
  first, ties by granted), granted, protected (fewest first) or price (lowest
  first). A weighted score would be a judgement dressed as a fact.
- **One county per shortlist.** A Place is Ireland, a county or a town; "north
  Cork" is none of them, so the assistant says it works per county. The number
  of homes does not filter anything: four councils rarely state units, so a
  size filter would empty Cork.
- **Treatment capacity is not in DwellWise's data** (section 01 links to the
  registers), so the assistant says so and never ranks or filters on it.
- **One loop, not a planner and specialists.** The shortlist tool does in one
  call what specialist steps would do in several; Groq's free 200,000 tokens a
  day allow only a few multi-call questions. Revisit if the evaluations fail.
- **A token budget per question:** 15,000, checked before every model call; a
  run that reaches it is refused. Each turn of a conversation is one question.
- **Follow-ups without server state.** The browser sends back up to four
  earlier messages (1,000 characters each). Only the user's own messages count
  as sources for grounding, never the assistant's earlier answers. Only
  questions without history are cached.
- **The table comes from code.** `/v1/ask` returns each shortlist the model
  fetched, beside an answer that passed (never beside a refusal). The page shows
  it under the answer with links to the briefs, so the order and the links never
  come from the model's prose.
- **Out of M13:** constraint screening (below) and a shortlist page without the
  assistant (M14); the endpoint is public and documented.

**M14. UI redesign.** After M9 to M13, so the design serves the finished
features. Rule 10 (minimal, hierarchical, one accent) is revisited in that pull
request.

Decided 26 November 2026 (grilled before building), in two pull requests:

- **Structure, not a new look.** Fonts and colour tokens stay. Rule 10 stays,
  plus a lighter tint of the accent for charts. Pages are 72rem wide on large
  screens; prose keeps its 46rem measure.
- **M14a, the frame:** header links (Towns, Cost estimate); the Ireland and
  county pages share one overview that fetches each dataset once and leads with
  three headline figures (applications and grants, homes started, the latest
  median sale price), each linking to its section; county pages add "Towns
  compared" (the M13 shortlist, ranked by code, working with the assistant off)
  and a sticky side list of sections on wide screens. Data tables open on
  demand (`<details>`, still found by find-in-page); wide tables scroll inside a
  named, focusable region; sections well below the fold skip rendering until
  near the screen (`content-visibility: auto` with a size placeholder), checked
  for keyboard reach; `color-scheme` is declared in the HTML so dark mode does
  not flash.
- **M14b, the brief:** a summary strip (residential grants, homes started,
  protected sites within 1 km, the area's median price) from data the brief
  already fetches; the side list; "Nearby alternatives" leaves the page until
  the capacity registers can be republished; the question box moves below the
  evidence.
- Proved by screenshots at 375, 768 and 1280 px, keyboard-only navigation, no
  extra requests, and no new dependency or API change.

**M15. UI revisit** (decided 26 November 2026, replaces M14's "structure, not
a new look"). Product truth lives in `PRODUCT.md`; the visual rules will live
in a root `DESIGN.md`, written from the built world at the end (M15e). The
owner chose **The Site Notice**: each place's record posted like a statutory
planning notice, a yellow board in heavy black caps, the evidence on white
notices pinned below; one self-hosted face (Archivo); no colour carries state.
Delivered as M15b (the brief), M15c (Ireland and county), M15d (cost estimate
and assistant), M15e (finish review, `DESIGN.md`, rule 10 rewritten, and the
Ireland page's copy corrected: it promises capacity and alternatives the
product does not show). Light only for now: the scene is a desk in daylight.

**M15 as built** (merged 26 and 27 November 2026, PRs #75 to #79): the brief (M15b), Ireland and county
pages (M15c), the cost estimate and question box (M15d), and the finish (M15e): a finish review turned the
board's figures from a stat grid into prescribed lines and gave the board the notice's printed border; the
visual system is recorded in the root `DESIGN.md` from the built site; CLAUDE.md rule 10 points to it. The
logo is coded SVG (PR #77).

**Constraint screening** (with M10 or M13, as licences allow): radon (EPA),
landslide susceptibility (GSI), recorded monuments (National Monuments
Service), beside the protected sites already shown. Flood data stays out.
Moved to v3 (M18), where it screens the user's own location.

## 17. v3: the user's land, scheme size and permit costs

Agreed 29 November 2026. The owner's aim: someone with land in mind, from a
self-builder planning one house to a firm planning a township on the scale of
Honeypark in Dún Laoghaire, gets the public record on their plan before they
spend money: the risks on and around the land, what the permits cost, what was
decided on schemes like theirs, and the questions to take to the council. The
same constraints hold: $0 a month, open licences only, facts from code, one
milestone per pull request.

Four decisions (owner, 29 November 2026):

1. **No probability of permission.** The data cannot carry one: the national
   dataset has decisions but no refusal reasons, and nothing here sees the
   zoning, the site or the planner. DwellWise shows the record instead:
   counts of comparable decisions (granted, refused, withdrawn, pending), each
   linked to its file. No percentages or rates, which read as a likelihood.
2. **A brief may describe a location the user marks** (rule 7 changed): its
   constraints and the record around it, never a verdict on it and never its
   value. What would fail and what to do instead remains a matter for a
   planning consultant and the council's section 247 meeting; DwellWise lists
   the questions the evidence raises for that meeting.
3. **Scheme size shapes the evidence.** A one-off house and a 100-home scheme
   are judged against different precedents, so the user states a size first.
4. **Permit costs are filled in from cited sources:** the statutory planning
   application fee by code, and each council's development contribution rates
   once that council's re-use terms are checked.

Still out: a likelihood of permission in any form, planning advice, valuing a
site or property, land price per square metre (no open source: the Property
Price Register has no land sales or floor areas, and the SCSI cost guides are
copyright), flood data, applicant names and addresses.

**M16. Fuller assistant answers.** Prompt only. One sentence that answers, then
the evidence in short paragraphs, each total with its period in words
("January 2025 to November 2026") and its source; dates in words, no internal
codes; a closing line naming the section of the brief to read next. At most
250 words (shortlists 140, up to three towns named, still never the whole
table). Differences between towns are stated, never labelled ("competition").
Proved by the live evaluation on the pull request. Built as specified: the
rules in `SYSTEM` and `SHORTLIST_NOTE` (`ask.py`); grounding is unchanged, and
dates in words still match because the years and days come from tool results.
Follow-up, after the first live answers: numbers in digits only ("one to
three" escaped the grounding check, which reads digits), no size words
("many", "modest", "leading"), the county page's section named as Towns
compared. A Groq 429 is waited out once when it asks for 10 seconds or less;
otherwise `/v1/ask` says the assistant is busy, apart from an outage, and the
status code is logged. The model call runs in a worker thread so a slow call
no longer holds up other visitors. Then a check by code: an answer holding a
word that judges a figure (`VERDICT_WORDS` in `grounding.py`: "modest",
"steady", "sharply", "many", "leading" and others) is sent back once to be
rewritten without it, then refused like an ungrounded number; the refusal log
names the words. The same check catches numbers written in words ("twelve";
"one" is allowed for "one-off" and "one of", and so is a number the user wrote
in words, as grounding allows the user's own numbers) and internal codes ("code
11016"). A live answer gave County Meath's application total as Navan's:
the application stats had no town figures, so `GET /v1/stats/applications`
now takes `settlement` (applications whose recorded town is that settlement)
and names the town in its response, the tool passes it, and the prompt says a
county's figures are the county's. Grounding then accepts a number written with a narrow
space between digit groups under either reading: as one number (420 000 is 420000) or as
separate numbers ("8 110 m2" for 8 homes of 110 m2), if every number in that reading is in
the data; a live evaluation had refused the second as 8110. The model's source markers in
lenticular brackets (`【application_stats】`) are removed before any check, since the page
names its sources and digits inside a marker are not figures.

**M17. Scheme size and comparable decisions.** The user picks a size band: one
home, 2 to 9, 10 to 99, 100 or more (large-scale residential). The brief's
precedents and a new "Decided on schemes this size" count use applications in
that band within the town, from 2020. Four councils rarely state units (M9b),
so for them the count says how many applications could not be sized rather
than showing a false zero. Strategic housing developments decided by An Bord
Pleanála from 2017 to 2021 are not in the council dataset; the brief says so
for the 100-or-more band until a source with an open licence is found.

Decided 29 November 2026 (grilled before building), in two pull requests:

- **Bands** at the thresholds Irish planning draws: one home (a one-off house), 2 to 9
  (below Part V), 10 to 99 (Part V), 100 or more (large-scale residential), and every
  residential application as the default. A residential application with no units
  stated is a one-off house, since the pipeline marks residential only for stated
  units or the one-off flag, so it counts as 1 home.
- **Unsized schemes cannot be counted.** A scheme from a council that leaves units blank
  is not marked residential at all, so no count of "residential applications with no
  size" exists. Instead, as under the M9b map, the brief names the town's councils that
  state a number of homes on under 10% of their applications in the period, with the
  share: their schemes are missing from any one size.
- Inside the town's boundary, the brief's five years, by date received; the five
  decision counts and the precedents list, newest first. No percentages.
- **Each application links to its council file** (`LinkAppDetails`, on 92% of
  applications since 2020; Dublin City Council publishes none), kept only as a plain
  http(s) address.
- Appeals (An Bord Pleanála outcomes, about 10,000 recorded, worded inconsistently) are a
  later follow-up, without rates.
- **M17a** (pipeline and API): `dw.planning_application.link`;
  `GET /v1/settlements/{code}/brief?size=one|2-9|10-99|100-plus` narrows
  `precedents.residential` and `precedents.recent`, each application carries `link`, and
  `precedents.sparse_units` names the councils that rarely state units. The size is two
  bound parameters (lowest and highest homes), never SQL text. **M17b** (the brief): size
  buttons on the planning precedents notice, the size in the URL, the line "Council
  decisions on applications for 10 to 99 homes in Navan received since November 2021.
  They describe the town's record, not your site, and do not predict a decision.", the
  board left town-wide, DESIGN.md (visual) updated.
- **M17b as built:** the size buttons sit at the top of the planning precedents notice;
  the chosen size is in the URL and fetches that size's precedents; the "x% of decided
  ones granted" share is gone from the brief (a rate reads as a likelihood); a
  residential application with no units shows 1 dwelling; each reference links to its
  council file. The councils that rarely state homes are named in every view, not only
  with a size chosen: their schemes are missing from "All residential" too.

**M18. Screening the user's location.** The user drops a pin or draws a
boundary on the map (MapLibre, M9b). `POST /v1/sites/screen` takes the point or
polygon in the body, so the location stays out of URLs and access logs; it is
not stored, logged or cached by location. The result, all from code:

- the settlement it falls in or nearest to, linking that town's brief;
- protected sites, recorded monuments, radon and landslide susceptibility on or
  near the location, each layer fetched only after its licence is checked
  (NPWS sites are already loaded);
- planning applications within 1 km, by the M17 size band, decided and pending;
- the questions this raises for the section 247 meeting, written by code from
  the findings (for example: an SAC within 1 km, so ask whether screening for
  appropriate assessment is needed; no spare wastewater capacity listed, so ask
  about a Confirmation of Feasibility from Uisce Éireann).

Coordinates are rounded to about 10 m before any query. Zoning (the national
generalised zoning layer) is added only if its licence allows reuse.

Decided 3 December 2026 (grilled before building; every layer's licence checked first):

- **The location** is a GeoJSON Point or a Polygon of one ring (at most 200 positions, at most
  200 ha), longitude and latitude inside a box around Ireland. It is moved to ITM and snapped to a
  10 m grid before any join. The first page takes a pin; drawing a boundary waits until it is needed.
- **One radius, 1 km, for every layer.** Each finding is "on the location" or a distance rounded to
  10 m. The town is the one the location is in, else the nearest boundary within 10 km with its
  distance, else the county alone. A location in no county is refused.
- **Size** is the brief's optional `size` (M17 bands); applications within 1 km are counted by
  decision class, never as a rate, and the councils nearby that rarely state homes are named.
- **Questions for the section 247 meeting** come from a fixed table in code, each naming the finding
  that raised it: a SAC or SPA within 1 km (is screening for appropriate assessment needed?), 10 or
  more homes (Part V), a recorded monument within 1 km (is an archaeological assessment needed?),
  2 or more homes (a Confirmation of Feasibility from Uisce Éireann, linked to the
  capacity register, whose ratings are never copied).
- **Layers and licences** (checked 3 December 2026; all CC BY 4.0 unless said): the EPA Radon Risk
  Map (its server challenges automated requests and it is never updated, so one dated copy,
  published as a release of this repository; worded in the map's own statement about homes in the area, never the
  site); GSI landslide susceptibility (queried from GSI's map service, shown with its 1:50,000 scale
  and data age; dropped if the service will not answer queries); the National Monuments Service's
  Sites and Monuments Record (points, each linked to the Historic Environment Viewer; its zone
  polygons are not screening areas and stay out); the Department of Housing's generalised zoning
  (non-statutory, said so, with the plan's name and dates and the council's own zone code; Donegal is
  missing). Out: NIAH until its web terms are read, protected structures (council by council only),
  the wastewater registers (all rights reserved: linked, never copied), OPW flood maps (CC BY-NC-ND).
- **Pull requests:** M18a, the API from data already loaded (town, protected sites, applications,
  questions); M18b, each new layer in its own schema PR, then a pipeline run, then the code that reads
  it (§6), zoning last; M18c, the `/sites` page, linked from the header and each brief.
- **M18a as built:** `POST /v1/sites/screen` (`screen.py`, one query in
  `repositories.site_screen`) returns the county, the town, the area of a boundary, protected sites
  and applications within 1 km, the questions, and the layers still pending (monuments, radon,
  landslide, zoning). The request-log line holds the route, never the body.
- **M18c as built:** `/sites` takes one pin, by a click, a drag, a button that puts it in the middle of
  the map, or typed coordinates (so no step needs a pointer), with the 1 km ring drawn round it. Below
  it: the questions, protected sites, the layers not screened, and the applications with their
  distances. The pin lives in the page's memory only, never in the URL, a link or browser storage, so
  a screening cannot be shared by its address; the starting town and the scheme size may be in the URL.
  OpenFreeMap serves the map's tiles, so it can see the area viewed, and the page says so.
- **M18b, monuments:** the table and its source ship first (`dw.monument`, §6); the screen reads
  them in the next pull request, after a pipeline run, and must name the records it cannot place.
- **M18b, radon:** the table and its source ship first (`dw.radon_area`, §6); the screen reads them
  in the next pull request, once the map is loaded.
- **M18b, radon, as built:** the screen gives the EPA's statement for the area the location is in
  (the nearest area within 100 m where a thin gap was left, otherwise "no statement"), and any area of
  higher risk within 1 km with its distance. It is worded as a prediction for the area, and raises no
  section 247 question: radon protection belongs to the building regulations, which have a separate EPA map.
- **M18b, zoning, as built:** the screen gives every zone on the location, or the nearest within 1 km
  when there is none: the national type, the council's zone and objective, the plan with its dates (and
  that it has ended, when it has) and its link. The page calls it a generalised copy and never the legal
  zoning. Half of the towns' centre points lie in no zone, so "no zone" is explained, and a county with
  no plan in the copy (Donegal) is told apart. It raises no section 247 question.
- **M18b, monuments, as built:** the screen returns how many records lie within 1 km, the nearest
  ten (central Dublin has 684), each linked to the Historic Environment Viewer, and how many of the
  county's records give no location; the page says that number even when none is nearby. One within
  1 km raises the question "Is an archaeological assessment needed for this proposal?".

**M19. Permit costs.** The cost page fills in two lines the user now types:

- The planning application fee, computed by code from the fee classes in the
  Planning and Development Regulations (homes, floor area, site area), with the
  regulation cited.
- Development contributions: each council's current scheme stored as data
  (rate per m² or per home, thresholds, the scheme's year and a link), added
  council by council after its re-use terms are checked. This reverses the M11
  decision not to store rates; the reason for it still holds, so each rate shows
  its scheme and year, a nightly check flags any scheme older than its
  indexation date, and the user can always overwrite the figure.

**M20. The assistant for sites and sizes.** The assistant gains the screening
and comparable-decision tools: "I have two acres outside Kilcullen for 20
homes" leads to the town, the size band, the screen's findings and the
meeting questions, every figure checked as before. It describes the location;
it never says whether permission would be granted.

## 18. The new look (M21)

Agreed 2 January 2027. The owner replaced The Site Notice (M15) with a clean, modern look, choosing layout A of three
working samples, in blue and gold. The audit, the specification and the measures are in
[`redesign-proposal.md`](redesign-proposal.md); the look as built is in the root [`DESIGN.md`](../DESIGN.md). One pull
request each:

- **M21a, foundations and the town brief:** colours, four type sizes, 8px spacing, a header with town search, section
  links at every width, a footer with links, a browser title per page, and the brief in two columns with charts of
  homes started and sale prices. Every other page takes the new style in its old order.
- **M21b:** Ireland and county layouts. **M21c:** location and cost layouts. **M21d:** print and the final
  accessibility check.

Two changes go beyond the look. Ireland and county pages no longer show the share of decided applications that were
granted, which read as a likelihood (CLAUDE.md, Scope, Out). `GET /v1/map/developments` takes a `settlement` as well as a county,
filtered by the town's own code: Drogheda's schemes lie in Louth and Meath, so its county alone would miss some.
