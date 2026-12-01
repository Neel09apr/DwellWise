"""The assistant without a model: scripted transcripts replayed through the real loop, tools and checks.

The transcripts in ai_eval/cases.json are written by hand, not recorded from a
model: they fix how the loop, the tool allow-list and the grounding check must
behave, so a change that lets an unchecked number through fails the build.
"""

import asyncio
import json
import urllib.error
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import dwellwise_api.routers.ask as ask_route
from dwellwise_api.ai_client import AiUnavailable, ChatClient, Provider
from dwellwise_api.ai_tools import TOOLS, AppTools, request_for
from dwellwise_api.ask import REFUSAL, AskService, Gate, Limited, answer
from dwellwise_api.config import Settings
from dwellwise_api.main import create_app

CASES = json.loads((Path(__file__).parent / "ai_eval" / "cases.json").read_text(encoding="utf-8"))


def scripted(turns):
    script = list(turns)

    def chat(_messages, _tools):
        return {"message": script.pop(0), "provider": "script", "tokens": 10}

    chat.script = script
    return chat


def recorded(results):
    ran = []

    async def tools(name, arguments):
        if name not in TOOLS:  # the real runner refuses these before any request; so does this stand-in
            return json.dumps({"error": f"no tool is called {name}"})
        ran.append(name)
        return results[name]

    tools.ran = ran
    return tools


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_the_eval_set(case):
    tools = recorded(case["tool_results"])
    result = asyncio.run(
        answer(case["question"], case["settlement"], scripted(case["turns"]), tools, case.get("history"))
    )
    assert result["grounded"] is (case["expect"] == "grounded")
    if case["expect"] == "rejected":
        assert result["answer"] == REFUSAL
    else:
        assert result["answer"] == case["turns"][-1]["content"]
    if "expect_tools" in case:
        assert result["tools"] == case["expect_tools"]
    for name in case.get("expect_not_run", []):
        assert name not in tools.ran


def test_tool_calls_become_only_allow_listed_routes():
    assert request_for("settlement_brief", {"code": "../../health"}) == (
        "/v1/settlements/..%2F..%2Fhealth/brief",
        {},
    )
    assert request_for("sale_prices", {"settlement": "11016", "sql": "drop", "county": {"x": 1}}) == (
        "/v1/prices", {"settlement": "11016"},
    )  # fmt: skip
    assert request_for("application_stats", {"residential": True})[1] == {"residential": "true"}
    assert request_for("application_stats", {"settlement": "11016"})[1] == {
        "settlement": "11016"
    }  # town figures
    with pytest.raises(KeyError):
        request_for("run_sql", {})


def test_tools_run_through_the_app_itself_with_its_validation():
    app = create_app(Settings())  # no database: the cost estimate needs none
    tools = AppTools(app)
    args = {"homes": 8, "floor_area_m2": 110, "build_cost_per_m2": 2800, "contribution": 117,
            "contribution_basis": "per_m2", "fees_pct": 10, "contingency_pct": 5, "finance_rate_pct": 8,
            "finance_months": 18}  # fmt: skip
    ok = json.loads(asyncio.run(tools("cost_estimate", args)))
    assert ok["status"] == 200 and ok["body"]["total"] == 3_112_754
    bad = json.loads(asyncio.run(tools("cost_estimate", {**args, "homes": 0})))
    assert bad["status"] == 422
    assert "no tool" in json.loads(asyncio.run(tools("run_sql", {})))["error"]


def test_the_gate_limits_each_visitor_and_the_day_and_caches_for_a_day():
    now = [1_800_000_000.0]
    gate = Gate(per_ip_hour=2, daily_cap=3, clock=lambda: now[0])
    gate.admit("a")
    gate.admit("a")
    with pytest.raises(Limited, match="2 questions an hour"):
        gate.admit("a")
    gate.admit("b")
    with pytest.raises(Limited, match="as many questions as it can today"):
        gate.admit("c")
    now[0] += 86_400  # a new day, and more than an hour later for "a"
    gate.admit("a")
    gate.remember(("q", ""), {"answer": "x"})
    assert gate.cached(("q", "")) == {"answer": "x"}
    now[0] += 86_401
    assert gate.cached(("q", "")) is None


def test_a_failing_provider_hands_over_to_the_next_and_none_means_unavailable():
    calls = []

    def post(provider, _body):
        calls.append(provider.name)
        if provider.name == "groq":
            raise urllib.error.HTTPError("u", 429, "busy", {}, None)
        return {"choices": [{"message": {"content": "ok"}}], "usage": {"total_tokens": 7}}

    client = ChatClient(
        [Provider("groq", "https://g", "m", "k"), Provider("fallback", "https://f", "m", "k")], post
    )
    assert client([], []) == {"message": {"content": "ok"}, "provider": "fallback", "tokens": 7}
    assert calls == ["groq", "fallback"]
    with pytest.raises(AiUnavailable):
        ChatClient([Provider("groq", "https://g", "m", "k")], post)([], [])


def limited(retry_after=None):
    headers = {} if retry_after is None else {"retry-after": retry_after}
    return urllib.error.HTTPError("u", 429, "Too Many Requests", headers, None)


def test_a_short_rate_limit_is_waited_out_once_and_a_long_one_is_busy(caplog):
    groq = Provider("groq", "https://g", "m", "k")
    ok = {"choices": [{"message": {"content": "ok"}}], "usage": {"total_tokens": 3}}
    waits, script = [], [limited("2"), ok]

    def post(_provider, _body):
        step = script.pop(0)
        if isinstance(step, Exception):
            raise step
        return step

    assert ChatClient([groq], post, waits.append)([], [])["message"] == {"content": "ok"}
    assert waits == [2.0] and script == []  # waited as asked, then sent once more

    for retry_after in ("30", "-1", None, "soon"):  # too long, negative, absent, not a number: no wait
        waits, script = [], [limited(retry_after)]
        with pytest.raises(AiUnavailable) as exc:
            ChatClient([groq], post, waits.append)([], [])
        assert exc.value.busy is True and waits == []

    waits, script = [], [limited("1"), limited("1")]  # still limited after the wait: busy, one retry only
    with pytest.raises(AiUnavailable) as exc:
        ChatClient([groq], post, waits.append)([], [])
    assert exc.value.busy is True and waits == [1.0]
    assert '"status": 429' in caplog.text  # the provider's HTTP code is logged


def test_an_outage_is_not_busy():
    def post(provider, _body):
        if provider.name == "a":
            raise limited()
        raise urllib.error.HTTPError("u", 503, "down", {}, None)

    with pytest.raises(AiUnavailable) as exc:
        ChatClient([Provider("a", "https://a", "m", "k"), Provider("b", "https://b", "m", "k")], post)([], [])
    assert exc.value.busy is False
    with pytest.raises(AiUnavailable) as exc:
        ChatClient([], post)([], [])
    assert exc.value.busy is False


@pytest.mark.parametrize(("busy", "says"), [(True, "busy right now"), (False, "cannot reach its model")])
def test_a_busy_model_is_told_apart_from_an_outage(busy, says):
    class Down:
        async def ask(self, *_args):
            raise AiUnavailable("x", busy=busy)

    app = create_app(Settings())
    with TestClient(app) as c:
        app.state.ai = Down()
        response = c.post("/v1/ask", json={"question": "What do homes sell for in Navan?"})
    assert response.status_code == 503
    assert says in response.json()["error"]["message"]


def test_without_a_key_the_assistant_is_off_and_says_so():
    with TestClient(create_app(Settings())) as c:
        response = c.post("/v1/ask", json={"question": "What do homes sell for in Navan?"})
    assert response.status_code == 503
    assert "switched off" in response.json()["error"]["message"]


def test_the_fallback_runs_only_when_fully_configured_and_carries_its_name():
    cloudflare = {
        "AI_API_KEY": "k",
        "AI_FALLBACK_API_KEY": "t",
        "AI_FALLBACK_MODEL": "@cf/openai/gpt-oss-120b",
    }
    assert [p.name for p in Settings.from_env(cloudflare).ai_providers()] == ["groq"]  # no base URL yet: off
    named = {**cloudflare, "AI_FALLBACK_BASE_URL": "https://cf/ai/v1", "AI_FALLBACK_NAME": "cloudflare"}
    assert [p.name for p in Settings.from_env(named).ai_providers()] == ["groq", "cloudflare"]
    unnamed = {k: v for k, v in named.items() if k != "AI_FALLBACK_NAME"}
    assert [p.name for p in Settings.from_env(unnamed).ai_providers()] == ["groq", "fallback"]


def test_the_kill_switch_wins_over_a_key():
    assert Settings(ai_api_key="k", ai_enabled=False).ai_providers() == []
    assert Settings.from_env({"AI_API_KEY": "k", "AI_ENABLED": "false"}).ai_providers() == []
    assert [p.name for p in Settings.from_env({"AI_API_KEY": "k"}).ai_providers()] == ["groq"]


def test_the_route_checks_answers_caches_good_ones_and_limits_visitors(monkeypatch):
    case = CASES[0]
    chat = scripted(case["turns"])

    async def tools(name, _arguments):
        return case["tool_results"][name]

    monkeypatch.setattr(ask_route, "AppTools", lambda _app: tools)
    app = create_app(Settings())
    with TestClient(app) as c:
        app.state.ai = AskService(chat, Gate(per_ip_hour=1, daily_cap=10))
        first = c.post("/v1/ask", json={"question": "What do homes sell for in Navan?"})
        again = c.post("/v1/ask", json={"question": "  what do HOMES sell for in navan? "})
        other = c.post("/v1/ask", json={"question": "Another question here"})
        too_long = c.post("/v1/ask", json={"question": "x" * 501})
    assert first.status_code == 200
    assert (first.json()["grounded"], first.json()["cached"]) == (True, False)
    assert first.json()["tools"] == ["search_settlements", "sale_prices"]
    assert (
        again.json()["cached"] is True and chat.script == []
    )  # the cache answered; the script was used once
    assert other.status_code == 429
    assert too_long.status_code == 422


def test_a_refused_answer_is_not_cached_so_the_next_ask_tries_again():
    rejected = next(c for c in CASES if c["name"] == "a rounded price is refused")
    chat = scripted(rejected["turns"] * 2)
    service = AskService(chat, Gate())
    tools = recorded(rejected["tool_results"])
    first = asyncio.run(service.ask(rejected["question"], rejected["settlement"], "a", tools))
    second = asyncio.run(service.ask(rejected["question"], rejected["settlement"], "a", tools))
    assert first["grounded"] is False and second["cached"] is False
    assert chat.script == []  # the model was asked twice


def test_the_key_never_shows_and_a_malformed_reply_counts_as_a_failure():
    provider = Provider("groq", "https://g", "m", "sk-secret")
    assert "sk-secret" not in repr(provider)
    with pytest.raises(AiUnavailable, match="malformed reply"):
        ChatClient([provider], lambda _p, _b: {"choices": []})([], [])


def sample(name: str, labels: dict | None = None) -> float:
    from dwellwise_api.metrics import REGISTRY

    return REGISTRY.get_sample_value(name, labels or {}) or 0.0


def test_outcomes_tokens_and_todays_use_are_measured():
    good = CASES[0]
    service = AskService(scripted(good["turns"]), Gate())
    before = sample("dwellwise_ai_questions_total", {"outcome": "answered"})
    cached_before = sample("dwellwise_ai_questions_total", {"outcome": "cached"})
    asyncio.run(service.ask(good["question"], None, "a", recorded(good["tool_results"])))
    asyncio.run(service.ask(good["question"], None, "a", recorded(good["tool_results"])))
    assert sample("dwellwise_ai_questions_total", {"outcome": "answered"}) == before + 1
    assert sample("dwellwise_ai_questions_total", {"outcome": "cached"}) == cached_before + 1
    assert sample("dwellwise_ai_today", {"kind": "questions"}) == 1
    assert sample("dwellwise_ai_today", {"kind": "tokens"}) == 30  # three scripted model calls of 10 tokens
    assert sample("dwellwise_ai_daily_limit", {"kind": "questions"}) == 800

    refused = next(c for c in CASES if c["name"] == "a rounded price is refused")
    before = sample("dwellwise_ai_questions_total", {"outcome": "refused"})
    refusing = AskService(scripted(refused["turns"]))
    asyncio.run(refusing.ask(refused["question"], None, "b", recorded(refused["tool_results"])))
    assert sample("dwellwise_ai_questions_total", {"outcome": "refused"}) == before + 1


def test_limited_and_unavailable_questions_are_counted():
    limited = sample("dwellwise_ai_questions_total", {"outcome": "limited"})
    with pytest.raises(Limited):
        asyncio.run(AskService(scripted([]), Gate(per_ip_hour=0)).ask("q?", None, "a", recorded({})))
    assert sample("dwellwise_ai_questions_total", {"outcome": "limited"}) == limited + 1

    def down(_messages, _tools):
        raise AiUnavailable("down")

    unavailable = sample("dwellwise_ai_questions_total", {"outcome": "unavailable"})
    with pytest.raises(AiUnavailable):
        asyncio.run(AskService(down).ask("q?", None, "a", recorded({})))
    assert sample("dwellwise_ai_questions_total", {"outcome": "unavailable"}) == unavailable + 1


def test_model_calls_are_counted_per_provider():
    ok = sample("dwellwise_ai_model_calls_total", {"provider": "p1", "outcome": "ok"})
    failed = sample("dwellwise_ai_model_calls_total", {"provider": "p0", "outcome": "failed"})

    def post(provider, _body):
        if provider.name == "p0":
            raise urllib.error.HTTPError("u", 503, "down", {}, None)
        return {"choices": [{"message": {"content": "ok"}}], "usage": {"total_tokens": 5}}

    ChatClient([Provider("p0", "https://a", "m", "k"), Provider("p1", "https://b", "m", "k")], post)([], [])
    assert sample("dwellwise_ai_model_calls_total", {"provider": "p1", "outcome": "ok"}) == ok + 1
    assert sample("dwellwise_ai_model_calls_total", {"provider": "p0", "outcome": "failed"}) == failed + 1
    assert sample("dwellwise_ai_tokens_total", {"provider": "p1"}) >= 5


def test_the_models_tool_calls_are_not_counted_as_visitors():
    app = create_app(Settings())
    args = {"homes": 8, "floor_area_m2": 110, "build_cost_per_m2": 2800, "contribution": 117,
            "contribution_basis": "per_m2", "fees_pct": 10, "contingency_pct": 5, "finance_rate_pct": 8,
            "finance_months": 18}  # fmt: skip
    visitor = {"method": "GET", "route": "/v1/costs", "status": "200"}
    before = sample("dwellwise_http_requests_total", visitor)
    tool = sample("dwellwise_ai_tool_calls_total", {"tool": "cost_estimate", "status": "200"})
    asyncio.run(AppTools(app)("cost_estimate", args))
    assert sample("dwellwise_http_requests_total", visitor) == before
    assert sample("dwellwise_ai_tool_calls_total", {"tool": "cost_estimate", "status": "200"}) == tool + 1
    with TestClient(app) as c:
        c.get("/v1/costs", params=args)
    assert sample("dwellwise_http_requests_total", visitor) == before + 1


def test_the_status_says_whether_the_assistant_is_on():
    with TestClient(create_app(Settings())) as c:
        assert c.get("/v1/assistant").json() == {"enabled": False}
    with TestClient(create_app(Settings(ai_api_key="k"))) as c:
        assert c.get("/v1/assistant").json() == {"enabled": True}


def test_todays_tokens_start_again_at_midnight_utc():
    now = [1_800_000_000.0]
    gate = Gate(clock=lambda: now[0])
    gate.admit("a")
    gate.spend(150_000)
    gate.report()
    assert sample("dwellwise_ai_today", {"kind": "tokens"}) == 150_000
    now[0] += 86_400
    gate.admit("a")
    gate.report()
    assert sample("dwellwise_ai_today", {"kind": "tokens"}) == 0
    assert sample("dwellwise_ai_today", {"kind": "questions"}) == 1


def test_a_tool_call_the_provider_rejects_becomes_the_refusal_not_an_outage():
    import io

    def post(_provider, _body):
        body = io.BytesIO(
            b'{"error":{"code":"tool_use_failed","message":"run_sql was not in request.tools"}}'
        )
        raise urllib.error.HTTPError("u", 400, "Bad Request", {}, body)

    client = ChatClient([Provider("groq", "https://g", "m", "k")], post)
    reply = client([], [])
    assert reply["message"] == {"content": ""}
    assert (
        reply["rejected"] == "the call was not valid"
    )  # the message names run_sql, but not as "call tool '...'"
    result = asyncio.run(answer("What is being built in Athy?", "1", client, recorded({})))
    assert (result["grounded"], result["answer"]) == (False, REFUSAL)  # rejected every time: refused
    assert len(result["rejected"]) == 3  # two retries with feedback, then the empty reply is refused

    def other_400(_provider, _body):
        raise urllib.error.HTTPError("u", 400, "Bad Request", {}, io.BytesIO(b'{"error":{"code":"invalid"}}'))

    with pytest.raises(AiUnavailable, match="HTTP 400"):
        ChatClient([Provider("groq", "https://g", "m", "k")], other_400)([], [])


def test_a_refusal_logs_the_numbers_that_failed_and_never_the_question(caplog):
    import logging

    refused = next(c for c in CASES if c["name"] == "a rounded price is refused")
    with caplog.at_level(logging.INFO, logger="dwellwise.api.ask"):
        result = asyncio.run(
            AskService(scripted(refused["turns"])).ask(
                refused["question"], None, "203.0.113.9", recorded(refused["tool_results"])
            )
        )
    assert result["ungrounded"] == ["420"]
    (line,) = [r.getMessage() for r in caplog.records if "assistant_refused" in r.getMessage()]
    assert json.loads(line) == {
        "event": "assistant_refused",
        "ungrounded": ["420"],
        "forbidden": [],
        "tools": ["sale_prices"],
        "rejected": [],
        "over_budget": False,
    }
    assert refused["question"] not in line and "203.0.113.9" not in line


def test_after_a_rejected_tool_call_the_model_is_told_why_and_may_try_again():
    from dwellwise_api.ai_client import _rejection

    groq = b"tool call validation failed: attempted to call tool 'run_sql' which was not in request.tools"
    assert _rejection(groq) == "the tool run_sql is not on the list"
    good = CASES[0]
    turns = list(good["turns"])
    seen = []

    def chat(messages, _tools):
        seen.append(messages[-1])
        if len(seen) == 1:
            return {
                "message": {"content": ""},
                "provider": "p",
                "tokens": 0,
                "rejected": "the tool run_sql is not on the list",
            }
        return {"message": turns.pop(0), "provider": "p", "tokens": 1}

    result = asyncio.run(answer(good["question"], None, chat, recorded(good["tool_results"])))
    assert result["grounded"] is True and result["rejected"] == ["the tool run_sql is not on the list"]
    assert "rejected: the tool run_sql is not on the list" in seen[1]["content"]


SHORTLIST_CASE = next(c for c in CASES if c["name"] == "a shortlist quoted exactly is shown")


def test_the_shortlist_comes_back_in_the_codes_order_whatever_the_prose_says():
    case = SHORTLIST_CASE
    reordered = [*case["turns"][:-1], {"role": "assistant", "content": "Athy (120 started) and Naas (640)."}]
    result = asyncio.run(answer(case["question"], None, scripted(reordered), recorded(case["tool_results"])))
    assert result["grounded"] is True
    (table,) = result["shortlists"]
    assert [t["name"] for t in table["towns"]] == ["Naas", "Newbridge", "Athy"]


def test_no_shortlist_is_shown_beside_a_refusal_or_from_a_failed_call():
    case = next(c for c in CASES if c["name"] == "a shortlist figure the data does not hold is refused")
    refused = asyncio.run(
        answer(case["question"], None, scripted(case["turns"]), recorded(case["tool_results"]))
    )
    assert refused["grounded"] is False and refused["shortlists"] == []
    failed = {"shortlist": json.dumps({"status": 404, "body": {"towns": []}})}
    turns = [SHORTLIST_CASE["turns"][0], {"role": "assistant", "content": "No county by that name."}]
    result = asyncio.run(answer("Eight homes in Atlantis?", None, scripted(turns), recorded(failed)))
    assert result["grounded"] is True and result["shortlists"] == []


def test_a_question_stops_at_its_token_budget():
    from dwellwise_api.ask import TOKEN_BUDGET

    calls = []

    def chat(_messages, _tools):  # a model that keeps searching and spends heavily
        calls.append(1)
        turn = SHORTLIST_CASE["turns"][0]
        return {"message": turn, "provider": "script", "tokens": TOKEN_BUDGET // 2}

    result = asyncio.run(
        answer("Eight homes in Kildare?", None, chat, recorded(SHORTLIST_CASE["tool_results"]))
    )
    assert result["answer"] == REFUSAL and result["over_budget"] is True
    assert len(calls) == 2  # the third call would start at the budget, so it is never made


def test_history_reaches_the_model_and_a_follow_up_is_never_cached():
    seen = []

    def chat(messages, _tools):
        seen.append(messages)
        return {"message": {"role": "assistant", "content": "Which county?"}, "provider": "s", "tokens": 1}

    service = AskService(chat, Gate())
    history = [{"role": "user", "content": "Eight homes"}, {"role": "assistant", "content": "Where?"}]
    for _ in range(2):
        result = asyncio.run(service.ask("Somewhere quiet", None, "a", recorded({}), history))
        assert result["cached"] is False
    assert len(seen) == 2
    assert [m["role"] for m in seen[0]] == ["system", "user", "assistant", "user"]
    assert seen[0][1]["content"] == "Eight homes"


def test_the_route_takes_at_most_four_earlier_messages_and_returns_the_shortlist(monkeypatch):
    case = SHORTLIST_CASE
    monkeypatch.setattr(ask_route, "AppTools", lambda _app: recorded(case["tool_results"]))
    app = create_app(Settings())
    turn = {"role": "user", "content": "Eight homes"}
    with TestClient(app) as c:
        app.state.ai = AskService(scripted(case["turns"]), Gate())
        ok = c.post("/v1/ask", json={"question": case["question"], "history": [turn]})
        too_many = c.post("/v1/ask", json={"question": case["question"], "history": [turn] * 5})
        bad_role = c.post(
            "/v1/ask", json={"question": case["question"], "history": [{**turn, "role": "system"}]}
        )
    assert ok.status_code == 200
    assert [t["code"] for t in ok.json()["shortlists"][0]["towns"]] == ["10001", "10002", "10003"]
    assert too_many.status_code == 422 and bad_role.status_code == 422


def test_after_a_shortlist_the_model_is_reminded_not_to_list_the_towns_and_only_then():
    from dwellwise_api.ask import SHORTLIST_NOTE

    def run(results):
        seen = []
        turns = [SHORTLIST_CASE["turns"][0], {"role": "assistant", "content": "Sorted by homes started."}]
        script = list(turns)

        def chat(messages, _tools):
            seen.append([m["content"] for m in messages])
            return {"message": script.pop(0), "provider": "s", "tokens": 1}

        asyncio.run(answer("Eight homes in Kildare?", None, chat, recorded(results)))
        return seen[-1]  # what the model saw before it answered

    assert run(SHORTLIST_CASE["tool_results"])[-1] == SHORTLIST_NOTE
    failed = {"shortlist": json.dumps({"status": 404, "body": {"error": "No county is called Atlantis."}})}
    assert SHORTLIST_NOTE not in run(failed)


def test_words_that_judge_a_figure_are_found_whole_and_in_any_case():
    from dwellwise_api.grounding import forbidden

    assert forbidden("Starts were Modest, then rose SHARPLY; many towns.") == ["many", "modest", "sharply"]
    assert forbidden("Kilkenny shows 86 homes started; quietly, strength, steadiness, fewer.") == []


def test_a_judging_answer_gets_one_rewrite_then_is_refused():
    seen = []

    def chat_with(turns):
        script = list(turns)

        def chat(messages, _tools):
            seen.append(messages[-1]["content"])
            return {"message": {"content": script.pop(0)}, "provider": "script", "tokens": 10}

        chat.script = script
        return chat

    ask = "How many homes started in Navan?"  # the user's own "many" is not the answer's
    fixed = chat_with(["Starts were modest: 67 homes.", "67 homes started."])
    ask += " Is it 67?"  # 67 comes from the question, so only the words decide
    result = asyncio.run(answer(ask, None, fixed, recorded({})))
    assert (result["answer"], result["grounded"]) == ("67 homes started.", True)
    assert "modest" in seen[-1] and fixed.script == []  # the rewrite named the word

    seen.clear()
    stubborn = chat_with(["A steady 67 homes.", "A steady 67 homes.", "never asked"])
    result = asyncio.run(answer(ask, None, stubborn, recorded({})))
    assert result["answer"] == REFUSAL and result["forbidden"] == ["steady"]
    assert stubborn.script == ["never asked"]  # one rewrite only


def test_numbers_in_words_and_internal_codes_are_forbidden_but_ordinary_words_are_not():
    from dwellwise_api.grounding import forbidden

    said = "In the last twelve months Navan (settlement code 11016) had three schemes; CODE: 7 too."
    assert forbidden(said) == ["code 11016", "code: 7", "three", "twelve"]
    assert forbidden("A one-off house, no one else, one of 2 towns; postcode R95; coded data.") == []


def test_a_number_the_user_wrote_in_words_may_be_repeated_but_not_a_judging_word():
    from dwellwise_api.grounding import forbidden

    assert forbidden("Which county for your eight homes?", "I want to build eight homes.") == []
    assert forbidden("Many towns, nine homes.", "How many homes? Eight.") == ["many", "nine"]
    chat = scripted([{"content": "Which county are your eight homes in?"}])
    result = asyncio.run(answer("I want to build eight homes.", None, chat, recorded({})))
    assert result["grounded"] is True and chat.script == []  # no rewrite asked for


def test_source_markers_are_stripped_before_the_answer_is_checked():
    marked = "Navan had 88 applications \u3010application_stats\u3011"
    said = marked + " and 22 homes started \u30103\u2020L1-L5\u3011."
    chat = scripted([{"content": said}])
    result = asyncio.run(answer("Navan: 88 applications? 22 homes?", None, chat, recorded({})))
    assert result["answer"] == "Navan had 88 applications and 22 homes started."
    assert result["grounded"] is True  # the 3, 1 and 5 inside the marker were never figures
