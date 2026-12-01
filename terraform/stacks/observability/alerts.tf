# Each alert: one Prometheus query (A) and a threshold on it (B). Rules route to
# the owner's email directly, so the stack-wide notification policy is untouched.
locals {
  alerts = {
    slow = {
      name      = "Slow responses"
      expr      = "histogram_quantile(0.95, sum by (le) (rate(dwellwise_http_request_duration_seconds_bucket{route=~\"/v1/.*\",route!=\"/v1/ask\"}[10m])))"
      threshold = 0.8
      for       = "10m"
      summary   = "p95 latency of /v1 routes (not the assistant) is above the 800 ms SLO."
      runbook   = "docs/runbooks/slow-responses.md"
      no_data   = "OK" # no /v1 traffic is not slowness
    }
    errors = {
      name = "Server errors"
      # /ready answers 503 when data is stale, /v1/ask when its model is unreachable; each has its own signal.
      expr      = "sum(rate(dwellwise_http_requests_total{status=~\"5..\",route!~\"/ready|/v1/ask\"}[10m])) / sum(rate(dwellwise_http_requests_total{route!~\"/ready|/v1/ask\"}[10m]))"
      threshold = 0.05
      for       = "10m"
      summary   = "More than 5% of requests fail with a server error."
      runbook   = "docs/runbooks/api-down.md"
      no_data   = "OK"
    }
    ai_questions = {
      name      = "Assistant near its daily cap"
      expr      = "max(dwellwise_ai_today{kind=\"questions\"}) / max(dwellwise_ai_daily_limit{kind=\"questions\"})"
      threshold = 0.8
      for       = "0m"
      summary   = "The assistant has used 80% of today's question cap; it will refuse questions at the cap."
      runbook   = "docs/runbooks/ai-quota.md"
      no_data   = "OK" # no metric while the assistant is off
    }
    ai_tokens = {
      name      = "Assistant near the provider's daily tokens"
      expr      = "max(dwellwise_ai_today{kind=\"tokens\"}) / max(dwellwise_ai_daily_limit{kind=\"tokens\"})"
      threshold = 0.8
      for       = "0m"
      summary   = "The assistant has used 80% of Groq's free daily tokens; Groq will start refusing calls."
      runbook   = "docs/runbooks/ai-quota.md"
      no_data   = "OK"
    }
    stale = {
      name      = "Data stale"
      expr      = "max(dwellwise_data_age_hours)"
      threshold = 48
      for       = "15m"
      summary   = "A data source has not loaded for more than 48 hours."
      runbook   = "docs/runbooks/data-stale.md"
      no_data   = "OK" # covered by "Metrics missing"
    }
    # Error-budget burn (docs/slo.md). Burn rate = error rate / the 1% budget.
    # Multiwindow: the long window shows it matters, the short one that it is
    # still happening, so a blip that has ended does not page. The short windows
    # are 10m and 30m: checks run every 2 minutes and rate() needs two samples.
    burn_fast = {
      name      = "Error budget burning fast"
      expr      = "((1 - sum(rate(probe_all_success_sum{job=\"dwellwise-health\"}[1h])) / sum(rate(probe_all_success_count{job=\"dwellwise-health\"}[1h]))) / 0.01 > 14.4) and ((1 - sum(rate(probe_all_success_sum{job=\"dwellwise-health\"}[10m])) / sum(rate(probe_all_success_count{job=\"dwellwise-health\"}[10m]))) / 0.01 > 14.4)"
      threshold = 14.4
      for       = "2m"
      summary   = "Availability is burning the 14-day error budget 14x faster than allowed: about 4% of it an hour, all of it in a day."
      runbook   = "docs/runbooks/api-down.md"
      no_data   = "OK" # the query is empty while the budget is safe
    }
    burn_slow = {
      name      = "Error budget burning slowly"
      expr      = "((1 - sum(rate(probe_all_success_sum{job=\"dwellwise-health\"}[6h])) / sum(rate(probe_all_success_count{job=\"dwellwise-health\"}[6h]))) / 0.01 > 6) and ((1 - sum(rate(probe_all_success_sum{job=\"dwellwise-health\"}[30m])) / sum(rate(probe_all_success_count{job=\"dwellwise-health\"}[30m]))) / 0.01 > 6)"
      threshold = 6
      for       = "15m"
      summary   = "Availability is burning the 14-day error budget 6x faster than allowed: it would be gone in under 2.5 days."
      runbook   = "docs/runbooks/api-down.md"
      no_data   = "OK"
    }
    # The monitor's own heartbeat: if the probes stop reporting, the burn alerts
    # see no data and stay quiet, the way the GitHub probe failed silently.
    probes_missing = {
      name      = "Synthetic checks missing"
      expr      = "absent_over_time(probe_all_success_count{job=\"dwellwise-health\"}[15m])"
      threshold = 0
      for       = "5m"
      summary   = "No synthetic /health results for 15 minutes: availability is not being measured."
      runbook   = "docs/runbooks/api-down.md"
      no_data   = "OK" # the query is empty while results arrive
    }
    brief = {
      name      = "Brief failing"
      expr      = "1 - sum(rate(probe_all_success_sum{job=\"dwellwise-brief\"}[15m])) / sum(rate(probe_all_success_count{job=\"dwellwise-brief\"}[15m]))"
      threshold = 0.5
      for       = "5m"
      summary   = "More than half of the brief checks in 15 minutes failed: briefs are broken while /health may be fine."
      runbook   = "docs/runbooks/api-down.md"
      no_data   = "OK" # covered by "Synthetic checks missing" for the probes as a whole
    }
    missing = {
      name      = "Metrics missing"
      expr      = "absent_over_time(dwellwise_http_requests_total[20m])"
      threshold = 0
      for       = "5m"
      summary   = "No metrics from the API for 20 minutes: the service or the scrape is down."
      runbook   = "docs/runbooks/api-down.md"
      no_data   = "OK" # the query is empty while metrics arrive
    }
  }
}

resource "grafana_rule_group" "service" {
  name             = "DwellWise service"
  folder_uid       = grafana_folder.dwellwise.uid
  interval_seconds = 60

  dynamic "rule" {
    for_each = local.alerts
    content {
      name           = rule.value.name
      condition      = "B"
      for            = rule.value.for
      no_data_state  = rule.value.no_data
      exec_err_state = "Error"
      labels         = { service = "dwellwise" }
      annotations = {
        summary     = rule.value.summary
        runbook_url = "${local.repo_blob}/${rule.value.runbook}"
      }

      data {
        ref_id         = "A"
        datasource_uid = var.prometheus_uid
        relative_time_range {
          from = 1800
          to   = 0
        }
        model = jsonencode({
          refId   = "A"
          expr    = rule.value.expr
          instant = true
        })
      }

      data {
        ref_id         = "B"
        datasource_uid = "__expr__"
        relative_time_range {
          from = 0
          to   = 0
        }
        model = jsonencode({
          refId      = "B"
          type       = "threshold"
          expression = "A"
          datasource = { type = "__expr__", uid = "__expr__" }
          conditions = [{ evaluator = { type = "gt", params = [rule.value.threshold] } }]
        })
      }

      notification_settings {
        contact_point = grafana_contact_point.owner.name
      }
    }
  }
}
