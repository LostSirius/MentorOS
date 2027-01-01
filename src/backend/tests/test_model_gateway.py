"""Offline routing, stream ownership and failure tests. No provider keys needed."""

import json
import os
import unittest
from contextlib import closing
from unittest.mock import AsyncMock, patch

import httpx
from fastapi import HTTPException
from fastapi.testclient import TestClient

import model_gateway as gateway
from research_catalog import detect_skill

with patch("runtime_config.configure_environment"):
    import main


MESSAGES = [
    {"role": "system", "content": "Use the supplied JSON contract."},
    {"role": "user", "content": "Peer review and literature review are quoted in my results."},
]


class RouteTests(unittest.TestCase):
    def test_gateway_preserves_context_exhaustion_as_truncation(self):
        for reason in ("max_tokens", "model_context_window_exceeded"):
            with self.subTest(reason=reason):
                completion = gateway.anthropic_completion({
                    "content": [{"type": "text", "text": "partial"}],
                    "stop_reason": reason,
                }, "fixture")
                self.assertEqual(completion["choices"][0]["finish_reason"], "length")
        self.assertEqual(gateway.finish_reason("end_turn"), "stop")
        self.assertEqual(gateway.finish_reason("tool_use"), "tool_calls")

    def test_model_options_match_supported_api_parameters(self):
        request = gateway.ChatCompletionRequest(messages=MESSAGES, temperature=0, max_tokens=256)
        for model in ("gpt-5-mini", "o3", "o4-mini"):
            with self.subTest(model=model), patch.dict(os.environ, {
                "OPENAI_MODEL": model, "ANTHROPIC_API_KEY": "",
            }):
                _, _, data, anthropic = gateway.provider_request(request, MESSAGES, "fixture")
                self.assertFalse(anthropic)
                self.assertEqual(data["model"], model)
                self.assertEqual(data["max_completion_tokens"], 256)
                self.assertNotIn("max_tokens", data)
                self.assertNotIn("temperature", data)

        for model in ("", "claude-opus-4-7", "claude-sonnet-4-6", "proxy-model"):
            with self.subTest(model=model), patch.dict(os.environ, {"ANTHROPIC_MODEL": model}):
                _, _, data, anthropic = gateway.provider_request(request, MESSAGES, "sk-ant-fixture")
                self.assertTrue(anthropic)
                self.assertEqual(data["model"], model or "claude-sonnet-4-6")
                self.assertEqual(data["max_tokens"], 256)
                if model == "claude-opus-4-7":
                    self.assertNotIn("temperature", data)
                else:
                    self.assertEqual(data["temperature"], 0)

    def test_latest_user_intent_wins_over_history_and_procedure_text(self):
        for text, expected in [
            ("继续", "literature-review"),
            ("Please design an experiment", "benchmark-paper-template"),
            ("按审稿意见修改", "paper-polish"),
            ("图表设计", "figure-designer"),
            ("How are you?", ""),
        ]:
            with self.subTest(text=text):
                self.assertEqual(detect_skill(MESSAGES + [{"role": "user", "content": text}]), expected)
        self.assertEqual(detect_skill([{"role": "system", "content": "literature-review"}]), "")

    def test_module_system_contract_survives_without_a_second_classification(self):
        request = {"messages": MESSAGES, "stream": False, "temperature": 0}
        headers = {"X-MentorOS-Procedure": "supplied", "X-API-Key": "fixture"}
        forward = AsyncMock(return_value={"choices": []})
        with patch.object(main, "forward_to_llm", forward), closing(TestClient(main.app)) as client:
            result = client.post("/v1/chat/completions", json=request, headers=headers)
            self.assertEqual(result.status_code, 200)
            self.assertEqual(forward.await_args.args[1], MESSAGES)
            response = client.post("/v1/chat/completions", headers=headers,
                                   json={"messages": MESSAGES[1:]})
            self.assertEqual(response.status_code, 400)
            forward.assert_awaited_once()
            result = client.post("/v1/chat/completions", json=request, headers={"X-API-Key": "fixture"})
            self.assertEqual(result.status_code, 200)
            self.assertIn("RESEARCH PROCEDURE", forward.await_args.args[1][0]["content"])

    def test_missing_api_key_is_not_a_successful_review(self):
        with patch.dict(os.environ, {"OPENAI_API_KEY": "", "ANTHROPIC_API_KEY": ""}), \
                closing(TestClient(main.app)) as client:
            result = client.post("/v1/chat/completions", json={"messages": MESSAGES})
        self.assertEqual(result.status_code, 400)


class Parts(httpx.AsyncByteStream):
    """An instrumented producer exposes accidental response buffering."""

    def __init__(self, parts):
        self.parts = parts
        self.consumed = 0
        self.closed = False

    async def __aiter__(self):
        for part in self.parts:
            self.consumed += 1
            yield part

    async def aclose(self):
        self.closed = True


class ProviderTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        env = patch.dict(os.environ, {
            "ANTHROPIC_API_KEY": "", "OPENAI_BASE_URL": "http://127.0.0.1:1/v1/",
            "ANTHROPIC_BASE_URL": "http://127.0.0.1:1/",
            "ANTHROPIC_MODEL": "", "OPENAI_MODEL": "",
        })
        env.start()
        self.addCleanup(env.stop)

    async def send(self, handler, *, stream=True, api_key="fixture"):
        request = gateway.ChatCompletionRequest(
            messages=MESSAGES, stream=stream, temperature=0, max_tokens=200
        )
        self.client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        with patch.object(gateway.httpx, "AsyncClient", return_value=self.client):
            return await gateway.forward_to_llm(request, MESSAGES, api_key)

    async def test_first_bytes_arrive_before_the_rest_and_disconnect_closes_both(self):
        parts = Parts([b"data: first\n\n", b"data: next\n\n", b"data: [DONE]\n\n"])

        def respond(request):
            self.assertEqual(request.url.path, "/v1/chat/completions")
            self.assertEqual(json.loads(request.content)["temperature"], 0)
            self.assertEqual(json.loads(request.content)["max_tokens"], 200)
            return httpx.Response(200, stream=parts)

        response = await self.send(respond)
        self.assertEqual(parts.consumed, 0)
        self.assertEqual(await anext(response.body_iterator), parts.parts[0])
        self.assertEqual(parts.consumed, 1)
        self.assertFalse(self.client.is_closed)
        await response.body_iterator.aclose()
        self.assertTrue(parts.closed and self.client.is_closed)

    async def test_translates_text_deltas_and_stop_reason_across_transport_boundaries(self):
        event_list = [
            {"type": "message_start", "message": {"id": "msg-7", "model": "fixture"}},
            {"type": "ping"},
            {"type": "content_block_delta", "delta": {"type": "thinking_delta", "thinking": "private"}},
            {"type": "content_block_delta", "delta": {"type": "text_delta", "text": "新稿"}},
            {"type": "message_delta", "delta": {"stop_reason": "max_tokens"}},
            {"type": "message_stop"},
        ]
        body = "".join(f'event: {e["type"]}\r\ndata: {json.dumps(e, ensure_ascii=False)}\r\n\r\n'
                       for e in event_list).encode()
        parts = Parts([body[i:i + 3] for i in range(0, len(body), 3)])
        response = await self.send(lambda _: httpx.Response(200, stream=parts), api_key="sk-ant-fixture")
        chunks = [chunk async for chunk in response.body_iterator]
        self.assertEqual(len(chunks), 3)
        text, finish = [json.loads(part.removeprefix("data: ")) for part in chunks[:2]]
        self.assertEqual(text["id"], "msg-7")
        self.assertEqual(text["choices"][0]["delta"], {"content": "新稿"})
        self.assertEqual(finish["choices"][0]["finish_reason"], "length")
        self.assertEqual(chunks[2], "data: [DONE]\n\n")
        self.assertTrue(parts.closed and self.client.is_closed)

    async def test_interrupted_message_does_not_emit_done_or_return_sensitive_text(self):
        for data in [b'{"type":"error","error":"private"}', b'{"type":"ping"}', b'invalid']:
            with self.subTest(data=data):
                parts = Parts([b"data: " + data + b"\n\n"])
                response = await self.send(lambda _: httpx.Response(200, stream=parts),
                                           api_key="sk-ant-fixture")
                events = "".join([chunk async for chunk in response.body_iterator])
                self.assertIn("interrupted", events)
                self.assertNotIn("private", events)
                self.assertNotIn("[DONE]", events)
                self.assertTrue(parts.closed and self.client.is_closed)

    async def test_nonstream_collects_all_and_only_text_blocks(self):
        def respond(request):
            data = json.loads(request.content)
            self.assertEqual(data["system"], MESSAGES[0]["content"])
            self.assertEqual(data["messages"], MESSAGES[1:])
            self.assertEqual(data["temperature"], 0)
            return httpx.Response(200, json={"content": [
                {"type": "text", "text": "A"}, {"type": "other"}, {"type": "text", "text": "B"}
            ]})

        body = await self.send(respond, stream=False, api_key="sk-ant-fixture")
        self.assertEqual(body["choices"][0]["message"]["content"], "AB")
        self.assertTrue(self.client.is_closed)

    async def test_upstream_failure_closes_resources_and_does_not_expose_manuscript(self):
        for status in (401, 429, 500):
            with self.subTest(status=status), self.assertRaises(HTTPException) as error:
                await self.send(lambda _: httpx.Response(status, text="private text"))
            self.assertEqual(error.exception.status_code, status)
            self.assertNotIn("private", error.exception.detail)
            self.assertTrue(self.client.is_closed)

    async def test_timeout_has_distinct_status_and_closes_client(self):
        def timeout(_):
            raise httpx.ReadTimeout("private input")

        with self.assertRaises(HTTPException) as error:
            await self.send(timeout)
        self.assertEqual(error.exception.status_code, 504)
        self.assertTrue(self.client.is_closed)
