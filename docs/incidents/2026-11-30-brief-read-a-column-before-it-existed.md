# The brief read a column before the database had it

| | |
|---|---|
| Date | 2026-11-30 |
| Duration | about 10 minutes (Render's deploy of PR #104, a few minutes after 00:05, to 00:21 UTC) |
| User impact | Every brief's planning precedents and protected sites failed ("Something went wrong on our side"); the assistant's brief tool failed with it. The rest of the site worked |
| Error budget spent | Not measured: the synthetic checks do not probe a brief |
| Detected by | A person, checking M17b in a browser against the live API |

## Summary

PR #104 (M17a) added `dw.planning_application.link` and an API query that reads
it. The column is created by the pipeline's migration `007`, and migrations run
only when the pipeline runs: nightly at 03:17 UTC. Render deployed the new API
minutes after the merge, so `GET /v1/settlements/{code}/brief` failed with
`column "link" does not exist` until the planning source was run by hand.

## Timeline (UTC)

- 00:05  PR #104 merges; CI green, including the PostGIS tests (which build the
  schema from the migrations, so the column existed there).
- ~00:08  Render deploys the new API. Every brief returns 500.
- ~00:15  A browser check of M17b shows the precedents notice failing; the API
  log says the column does not exist. The live brief returns 500.
- 00:16  The nightly pipeline is started by hand for `planning` only: it applies
  every migration, then reloads applications (now with their file links).
- 00:21  The run succeeds; the live brief returns 200, each size checked.

## What went wrong

- **Code and schema shipped on different clocks.** The API deploys on merge; the
  schema changes on the pipeline's next run. A PR that adds a column and reads
  it in the same change is broken in production for up to a day.
- **The tests could not see it.** CI builds the database from every migration
  before testing, so the column always existed there. That is the right test of
  the code and the wrong test of the rollout.
- **Nothing watched a brief.** The synthetic checks cover the endpoints the SLO
  names; a brief is the product's main page and is not among them.

## What went well

- The cause was in the first log line, and the fix was a job that already
  exists, runs every night and needed no new access.

## Actions

- A change that adds a column ships the migration first: merged, then the
  pipeline run by hand, before any code that reads the column. DESIGN.md §6 says
  so (PR for M17b).
- Add a brief to the synthetic checks: done 1 December (`dwellwise-brief`, every
  5 minutes, and the alert "Brief failing", with a runbook section).
