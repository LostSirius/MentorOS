/** @jest-environment node */
import { NextRequest } from "next/server"
import { POST } from "@/app/api/copilot/generate/route"
import { generateModelText, modelFailure } from "@/lib/server/model-client"
import { getServerProfile } from "@/lib/server/server-chat-helpers"
import { workspaceModel, workspaceModels } from "@/lib/models/workspace"
import {
  anthropicOptions,
  openAIOptions
} from "@/lib/models/generation-options"
import { chatFailure } from "@/lib/server/model-errors"
import type { LLM } from "@/types"

jest.mock("@/lib/server/server-chat-helpers", () => ({
  getServerProfile: jest.fn()
}))
jest.mock("@/lib/local/client", () => ({ createLocalClient: jest.fn() }))
const profile = getServerProfile as jest.Mock
const input = () => ({
  provider: "ollama",
  chatSettings: { model: "fixture", temperature: 0 },
  messages: [{ role: "user" as const, content: "Sample manuscript" }],
  timeoutMs: 5000,
  signal: new AbortController().signal
})
const model = (modelId: string, provider: LLM["provider"]): LLM => ({
  modelId,
  modelName: modelId,
  provider,
  hostedId: modelId,
  platformLink: "",
  imageInput: false
})

afterEach(() => {
  jest.restoreAllMocks()
  profile.mockReset()
})

it("resolves live aliases before defaults and never offers a shadowed choice", () => {
  const proxy = model("alias-for-a-private-model", "anthropic")
  const local = model("gpt-4o", "ollama")
  const catalogs: Parameters<typeof workspaceModels>[0] = [
    [{ id: "custom-id", name: "Custom", model_id: "private" }],
    [proxy, model("private", "openai")],
    [local],
    []
  ]
  const list = workspaceModels(catalogs)
  expect(list).toHaveLength(3)
  expect(workspaceModel("gpt-4o", catalogs)).toEqual(local)
  expect(workspaceModel("private", catalogs)).toMatchObject({
    provider: "custom",
    hostedId: "custom-id"
  })
  for (const entry of list)
    expect(workspaceModel(entry.modelId, catalogs)).toEqual(entry)
  expect(workspaceModel("removed-alias", catalogs)).toBeUndefined()
  expect(workspaceModel("gpt-4o", [[], [], [], []])?.provider).toBe("openai")
})

it("uses the selected model's parameters without changing models or losing a zero", () => {
  for (const id of ["o3", "o4-mini", "gpt-5-mini", "gpt-5.2"]) {
    expect(openAIOptions(id, 0, 256)).toEqual({ max_completion_tokens: 256 })
    expect(openAIOptions(id, 0)).toEqual({})
  }
  expect(openAIOptions("gpt-4o", 0, 256)).toEqual({
    temperature: 0,
    max_tokens: 256
  })
  expect(openAIOptions("o3custom", 0)).toEqual({ temperature: 0 })
  expect(anthropicOptions("claude-opus-4-7", 0)).toEqual({})
  expect(anthropicOptions("claude-sonnet-5", 0)).toEqual({})
  expect(anthropicOptions("claude-sonnet-4-6", 0)).toEqual({ temperature: 0 })
  expect(anthropicOptions("proxy-model", 0.2)).toEqual({ temperature: 0.2 })
})

it("hides provider responses from chat and explains rate limits", async () => {
  const request = new Request("http://localhost", {
    headers: { "accept-language": "zh-CN" }
  })
  const response = chatFailure(
    { status: 429, message: "Private service data" },
    request
  )
  expect(response.status).toBe(429)
  const message = (await response.json()).message
  expect(message).toContain("限流")
  expect(message).not.toContain("Private")
})

it("posts only to the requested local model with JSON and zero temperature", async () => {
  const fetch = jest
    .spyOn(global, "fetch")
    .mockResolvedValue(Response.json({ message: { content: "{}" } }))
  const request = input()
  await expect(generateModelText({ ...request, json: true })).resolves.toBe(
    "{}"
  )
  expect(fetch).toHaveBeenCalledTimes(1)
  const [url, init] = fetch.mock.calls[0]
  expect(String(url)).toMatch(/\/api\/chat$/)
  expect(init?.signal).toBe(request.signal)
  expect(JSON.parse(String(init?.body))).toMatchObject({
    model: "fixture",
    messages: request.messages,
    stream: false,
    options: { temperature: 0 },
    format: "json"
  })
  expect(profile).not.toHaveBeenCalled()
})

it.each([401, 429, 500, 503])(
  "preserves HTTP %i without forwarding provider text or retrying",
  async status => {
    const fetch = jest
      .spyOn(global, "fetch")
      .mockResolvedValue(new Response("SECRET", { status }))
    const request = input()
    await expect(generateModelText(request)).rejects.toMatchObject({
      status,
      message: "Ollama HTTP " + status
    })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(profile).not.toHaveBeenCalled()
  }
)

it("drops a late response after cancellation even if the provider ignores the signal", async () => {
  const cancel = new AbortController()
  const fetch = jest.spyOn(global, "fetch").mockImplementation(async () => {
    cancel.abort()
    return Response.json({ message: { content: "old archive" } })
  })
  await expect(
    generateModelText({ ...input(), signal: cancel.signal })
  ).rejects.toMatchObject({ status: 499 })
  await expect(
    generateModelText({ ...input(), signal: cancel.signal })
  ).rejects.toMatchObject({ status: 499 })
  expect(fetch).toHaveBeenCalledTimes(1)
  const timeout = AbortSignal.abort(new DOMException("PRIVATE", "TimeoutError"))
  expect(modelFailure(null, timeout)).toMatchObject({ status: 504 })
})

it.each([
  { chatSettings: { model: 100 } },
  { chatSettings: { model: "  " } },
  { chatSettings: { model: "x", temperature: "0.1" } },
  { provider: 4 },
  { provider: "unavailable" },
  { customModelId: [] },
  { messages: [{ role: "system", content: "x" }] },
  { messages: [{ role: "user", content: 1 }] }
])("rejects malformed generation envelopes locally (%#)", async extra => {
  const fetch = jest.spyOn(global, "fetch")
  const res = await POST(
    new NextRequest("http://localhost/api/copilot/generate", {
      method: "POST",
      body: JSON.stringify({ ...input(), ...extra })
    })
  )
  expect(res.status).toEqual(400)
  expect(fetch).not.toHaveBeenCalled()
  expect(profile).not.toHaveBeenCalled()
})

it("never falls back to Ollama when the chosen model is not configured", async () => {
  const fetch = jest.spyOn(global, "fetch")
  profile.mockResolvedValue({ openai_api_key: "", anthropic_api_key: "" })
  for (const provider of [
    "openai",
    "anthropic",
    "custom",
    "invalid",
    "__proto__"
  ]) {
    await expect(
      generateModelText({ ...input(), provider })
    ).rejects.toMatchObject({ status: 400 })
  }
  profile.mockResolvedValue({
    use_azure_openai: true,
    openai_api_key: "fixture"
  })
  await expect(
    generateModelText({ ...input(), provider: "openai" })
  ).rejects.toMatchObject({
    status: 400,
    message: "Azure deployment not configured."
  })
  expect(fetch).not.toHaveBeenCalled()
})

it("keeps rejected SDK messages and paths out of responses", () => {
  expect(modelFailure({ status: 429, message: "/private/key" })).toMatchObject({
    status: 429,
    message: "The selected model failed (HTTP 429)."
  })
  expect(modelFailure({ status: 301 })).toMatchObject({ status: 502 })
})
