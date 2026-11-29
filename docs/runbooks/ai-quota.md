# Runbook: assistant near its daily limit

**Signal:** "Assistant near its daily cap" (80% of `AI_DAILY_CAP`, 800 by
default) or "Assistant near the provider's daily tokens" (80% of Groq's free
200,000 tokens a day).

**What users see:** nothing yet. At the cap, `/v1/ask` answers 429 "as many
questions as it can today"; when Groq answers 429 (its per-minute or daily
token limit) the client waits once if Groq asks for 10 seconds or less, and
otherwise the question box says the assistant is busy and to try again in a
minute. Each failed model call is logged as `model_call_failed` with Groq's
HTTP status (no question, no address). Every other part of
the site works without the assistant.

## Check, in order

1. **Is it real traffic or one visitor?** Dashboard, "Assistant questions per
   hour": a flat line of `limited` means the per-visitor limit (10 an hour) is
   doing its job. A steep climb of `answered` and `refused` is real use.
2. **Is the live evaluation running?** Actions, `ai-eval`: each run makes about
   20 model calls on the same Groq quota. Do not start it by hand on a busy day.
3. **Too much?** Set `AI_ENABLED=false` on Render (the kill switch). The
   question box hides itself; nothing else changes. Set it back the next day.
4. **Every day?** Lower `AI_DAILY_CAP`. Never a paid tier (rule 1), and never a
   second Groq account: Groq's Acceptable Use Policy forbids "registering
   multiple accounts" to go beyond its limits.

## The fallback: Cloudflare Workers AI

When Groq answers 429, the client asks Cloudflare Workers AI instead: the same
model (`@cf/openai/gpt-oss-120b`) on Cloudflare's free 10,000 neurons a day
(about 100,000 input and 100,000 output tokens), reset at 00:00 UTC; past it,
requests fail rather than bill. Cloudflare does not train on prompts and keeps
no inputs or outputs (Workers AI data usage page, checked 29 November 2026).
Metrics and logs label it `cloudflare`. The visitor sees "busy" only when both
providers answer 429.

- **Settings on Render:** `AI_FALLBACK_API_KEY` (the token) and
  `AI_FALLBACK_BASE_URL`
  (`https://api.cloudflare.com/client/v4/accounts/<account id>/ai/v1`) are
  dashboard secrets; `AI_FALLBACK_MODEL` and `AI_FALLBACK_NAME` are in
  `render.yaml`. Without the token or the base URL the fallback is off.
- **The token** is `dwellwise-workers-ai` (Workers AI Read and Write, this
  account only, no IP filter because Render's free plan has no fixed outbound
  address). **It expires on 29 November 2027**: before then, create a new one
  from the Workers AI template in Cloudflare (Profile, API tokens), replace
  `AI_FALLBACK_API_KEY` on Render, then delete the old token.
- **Is it answering?** A `model_call_failed` line for `groq` followed by an
  answer, and `dwellwise_ai_model_calls_total{provider="cloudflare",outcome="ok"}`
  rising on the metrics.

Today's count lives in the service's memory: a restart on Render's free plan
resets it, so Groq's own limit is the backstop. Both counts reset at 00:00 UTC.
