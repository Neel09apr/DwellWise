"""One thin client for OpenAI-compatible chat APIs: Groq's free tier first, a fallback after it.

Standard library only. A provider that answers 429 or 5xx, cannot be reached,
or sends a malformed reply hands the request to the next one; when none
answers, ``AiUnavailable``. Every call is counted per provider.
"""

from __future__ import annotations

import json
import logging
import re
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field

from .metrics import AI_MODEL_CALLS, AI_TOKENS

TIMEOUT_SECONDS = 30
RETRY_AFTER_MAX = 10  # a 429 asking to wait this long or less is retried once; Groq's per-minute limits

log = logging.getLogger("dwellwise.api.ai")


class AiUnavailable(RuntimeError):
    """No configured provider could answer. ``busy``: every one said 429, a rate limit, not an outage."""

    def __init__(self, message: str, busy: bool = False):
        super().__init__(message)
        self.busy = busy


def _retry_after(exc: urllib.error.HTTPError) -> float | None:
    """Seconds the provider asked to wait, when it said and it is short enough to wait for."""
    try:
        seconds = float((exc.headers or {}).get("retry-after"))
    except (TypeError, ValueError):
        return None
    return seconds if 0 <= seconds <= RETRY_AFTER_MAX else None


@dataclass(frozen=True)
class Provider:
    name: str
    base_url: str  # e.g. https://api.groq.com/openai/v1
    model: str
    api_key: str = field(repr=False)  # never in a repr, so never in a log or an error report


def _post(provider: Provider, body: dict) -> dict:
    url = provider.base_url.rstrip("/") + "/chat/completions"
    if not url.startswith("https://"):
        raise AiUnavailable(f"refusing a non-HTTPS provider: {provider.name}")
    request = urllib.request.Request(  # noqa: S310 - HTTPS checked above
        url,
        data=json.dumps(body).encode(),
        headers={
            "Authorization": f"Bearer {provider.api_key}",
            "Content-Type": "application/json",
            "User-Agent": "dwellwise-api",
        },
    )
    with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:  # noqa: S310
        return json.loads(response.read())


def _body(exc: urllib.error.HTTPError) -> bytes:
    try:
        return exc.read() or b""
    except (OSError, AttributeError, TypeError):
        return b""


def _rejection(body: bytes) -> str:
    """Why the provider rejected a tool call, in a few words: the tool's name, never its arguments."""
    found = re.search(rb"call tool '([A-Za-z0-9_.\-]{1,64})'", body)
    return f"the tool {found.group(1).decode()} is not on the list" if found else "the call was not valid"


class ChatClient:
    """``chat(messages, tools)`` returns the assistant message, the provider's name and the tokens used."""

    def __init__(self, providers: list[Provider], post=_post, sleep=time.sleep):
        self.providers = providers
        self.post = post
        self.sleep = sleep

    def _send(self, provider: Provider, body: dict) -> dict:
        """One request; a short 429 is waited out and sent once more. Runs in a worker thread (ask.py)."""
        try:
            return self.post(provider, body)
        except urllib.error.HTTPError as exc:
            wait = _retry_after(exc) if exc.code == 429 else None
            if wait is None:
                raise
            self.sleep(wait)
            return self.post(provider, body)

    def __call__(self, messages: list[dict], tools: list[dict]) -> dict:
        failures, codes = [], []
        for provider in self.providers:
            body = {"model": provider.model, "messages": messages, "tools": tools, "temperature": 0}
            try:
                answer = self._send(provider, body)
                message = answer["choices"][0]["message"]
                tokens = int((answer.get("usage") or {}).get("total_tokens") or 0)
            except urllib.error.HTTPError as exc:
                body = _body(exc)
                if exc.code == 400 and b"tool_use_failed" in body:
                    # The provider rejected a tool call the model got wrong: a tool not on the list (as an
                    # injected instruction asks for) or arguments that are not valid JSON. Nothing ran.
                    AI_MODEL_CALLS.labels(provider.name, "tool_use_failed").inc()
                    return {"message": {"content": ""}, "provider": provider.name, "tokens": 0,
                            "rejected": _rejection(body)}  # fmt: skip
                AI_MODEL_CALLS.labels(provider.name, "failed").inc()
                log.warning(
                    json.dumps({"event": "model_call_failed", "provider": provider.name, "status": exc.code})
                )
                codes.append(exc.code)
                if exc.code == 429 or exc.code >= 500:
                    failures.append(f"{provider.name}: HTTP {exc.code}")
                    continue
                raise AiUnavailable(f"{provider.name} refused the request: HTTP {exc.code}") from exc
            except (urllib.error.URLError, TimeoutError, ValueError) as exc:
                AI_MODEL_CALLS.labels(provider.name, "failed").inc()
                log.warning(
                    json.dumps(
                        {"event": "model_call_failed", "provider": provider.name, "error": type(exc).__name__}
                    )
                )
                failures.append(f"{provider.name}: {type(exc).__name__}")
                continue
            except (KeyError, IndexError, TypeError, AttributeError):
                AI_MODEL_CALLS.labels(provider.name, "failed").inc()
                failures.append(f"{provider.name}: malformed reply")
                continue
            AI_MODEL_CALLS.labels(provider.name, "ok").inc()
            AI_TOKENS.labels(provider.name).inc(tokens)
            return {"message": message, "provider": provider.name, "tokens": tokens}
        busy = bool(codes) and len(codes) == len(failures) and set(codes) == {429}
        raise AiUnavailable("; ".join(failures) or "no AI provider is configured", busy=busy)
