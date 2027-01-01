"""Provider translation for the local OpenAI-compatible research gateway.

Keep the client alive for the lifetime of the SSE stream. See
docs/research-methods.md for the HTTPX and Messages protocol references.
"""

import json
import os
import re
import time
from collections.abc import AsyncIterator
from typing import Literal

import httpx
from anyio import CancelScope
from fastapi import HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

# Keep parity with src/frontend/lib/models/generation-options.ts. These are
# protocol capabilities, never an instruction to switch the selected model.
OPENAI_REASONING = re.compile(r"^(?:o[134]|gpt-[56])(?:[.-]|$)", re.I)
CLAUDE_FIXED_SAMPLING = re.compile(
    r"^claude-(?:mythos(?:-|$)|(?:opus|sonnet|haiku|fable)-(?:4-[789]|[5-9])(?:-|$))", re.I
)


class ChatMessage(BaseModel):
    role: Literal["system", "user", "assistant"]
    content: str | None = None


class ChatCompletionRequest(BaseModel):
    model: str = "supervisor-skills"
    messages: list[ChatMessage] = Field(min_length=1)
    temperature: float | None = Field(default=0.7, ge=0, le=2)
    stream: bool = True
    max_tokens: int | None = Field(default=None, gt=0)
    api_key: str | None = None


def provider_request(request: ChatCompletionRequest, messages: list[dict], api_key: str):
    """Return the selected provider's endpoint, headers, body and stream dialect."""
    anthropic = api_key.startswith("sk-ant-") or api_key == os.getenv("ANTHROPIC_API_KEY", "").strip()
    headers = {"Content-Type": "application/json"}
    payload = {"messages": messages, "stream": request.stream}
    if request.temperature is not None:
        payload["temperature"] = request.temperature
    if request.max_tokens is not None:
        payload["max_tokens"] = request.max_tokens

    if anthropic:
        url = (os.getenv("ANTHROPIC_BASE_URL") or "https://api.anthropic.com").rstrip("/")
        headers.update({"x-api-key": api_key, "anthropic-version": "2023-06-01"})
        payload.update({
            "model": os.getenv("ANTHROPIC_MODEL") or "claude-sonnet-4-6",
            "messages": [m for m in messages if m["role"] != "system"],
            "system": "\n\n".join(m["content"] or "" for m in messages if m["role"] == "system"),
            "max_tokens": request.max_tokens or 4096,
        })
        if CLAUDE_FIXED_SAMPLING.match(payload["model"]):
            payload.pop("temperature", None)
        return url + "/v1/messages", headers, payload, True

    url = (os.getenv("OPENAI_BASE_URL") or "https://api.openai.com/v1").rstrip("/")
    headers["Authorization"] = f"Bearer {api_key}"
    payload["model"] = os.getenv("OPENAI_MODEL") or "gpt-4o"
    if OPENAI_REASONING.match(payload["model"]):
        payload.pop("temperature", None)
        if "max_tokens" in payload:
            payload["max_completion_tokens"] = payload.pop("max_tokens")
    return url + "/chat/completions", headers, payload, False


def finish_reason(reason: str | None) -> str:
    # Both limits can leave a sentence or generated JSON incomplete.
    if reason in ("max_tokens", "model_context_window_exceeded"):
        return "length"
    return "tool_calls" if reason == "tool_use" else "stop"


def anthropic_completion(data: dict, model: str) -> dict:
    text = "".join(
        part["text"] for part in data["content"] if part.get("type") == "text"
    )
    return {
        "id": data.get("id", "local-completion"),
        "object": "chat.completion",
        "created": int(time.time()),
        "model": data.get("model") or model,
        "choices": [{
            "index": 0,
            "message": {"role": "assistant", "content": text},
            "finish_reason": finish_reason(data.get("stop_reason")),
        }],
    }


async def events(response: httpx.Response) -> AsyncIterator[dict]:
    """SSE records are separated by blank lines, not transport chunk boundaries."""
    lines: list[str] = []
    async for line in response.aiter_lines():
        if line.startswith("data:"):
            lines.append(line[5:].removeprefix(" "))
        elif not line and lines:
            data = json.loads("\n".join(lines))
            lines.clear()
            if not isinstance(data, dict):
                raise ValueError("Invalid upstream event")
            yield data


async def anthropic_stream(response: httpx.Response, model: str) -> AsyncIterator[str]:
    metadata = {
        "id": "local-completion",
        "object": "chat.completion.chunk",
        "created": int(time.time()),
        "model": model,
    }
    reason = "stop"

    def chunk(delta: dict, stop: str | None = None):
        choices = [{"index": 0, "delta": delta, "finish_reason": stop}]
        return "data: " + json.dumps({**metadata, "choices": choices}) + "\n\n"

    async for event in events(response):
        kind = event.get("type")
        if kind == "message_start":
            message = event.get("message", {})
            for field in ("id", "model"):
                if message.get(field):
                    metadata[field] = message[field]
        elif kind == "content_block_delta":
            delta = event.get("delta", {})
            if delta.get("type") == "text_delta" and delta.get("text"):
                yield chunk({"content": delta["text"]})
        elif kind == "message_delta":
            reason = finish_reason(event.get("delta", {}).get("stop_reason"))
        elif kind == "message_stop":
            yield chunk({}, reason)
            yield "data: [DONE]\n\n"
            return
        elif kind == "error":
            raise ValueError("Upstream returned an error event")
    # An incomplete stream must never be labeled as a finished response.
    raise ValueError("Missing final message event")


async def close_connection(client: httpx.AsyncClient, response: httpx.Response | None):
    # A disconnect can cancel the ASGI task while resources are still open.
    with CancelScope(shield=True):
        try:
            if response is not None:
                await response.aclose()
        finally:
            await client.aclose()


async def forward_to_llm(request: ChatCompletionRequest, messages: list[dict], api_key: str):
    url, headers, payload, anthropic = provider_request(request, messages, api_key)
    client = httpx.AsyncClient(timeout=120.0, trust_env=False)
    response = None
    streaming = False
    try:
        upstream = client.build_request("POST", url, headers=headers, json=payload)
        response = await client.send(upstream, stream=request.stream)
        if response.status_code != 200:
            # Provider errors can echo request content or secrets.
            code = response.status_code if response.is_error else 502
            raise HTTPException(code, "The configured provider rejected this request.")

        if not request.stream:
            data = response.json()
            if not isinstance(data, dict):
                raise ValueError("Invalid response")
            return anthropic_completion(data, payload["model"]) if anthropic else data

        async def stream_body():
            try:
                if anthropic:
                    async for part in anthropic_stream(response, payload["model"]):
                        yield part
                else:
                    async for part in response.aiter_bytes():
                        yield part
            except (httpx.HTTPError, ValueError, TypeError, AttributeError):
                yield 'data: {"error":{"message":"The model stream was interrupted."}}\n\n'
            finally:
                await close_connection(client, response)

        stream = StreamingResponse(
            stream_body(), media_type="text/event-stream",
            headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
        )
        streaming = True
        return stream
    except httpx.TimeoutException:
        raise HTTPException(504, "The configured provider timed out.") from None
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
        raise HTTPException(502, "The configured provider returned an invalid response.") from None
    finally:
        if not streaming:
            await close_connection(client, response)
