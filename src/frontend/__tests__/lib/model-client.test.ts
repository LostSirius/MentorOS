/** @jest-environment node */
import { NextRequest } from "next/server"
import { POST } from "@/app/api/copilot/generate/route"
import { POST as googleChat } from "@/app/api/chat/google/route"
import { createLocalClient } from "@/lib/local/client"
import { compatibleModel } from "@/lib/server/compatible-model"
import type { Tables } from "@/supabase/types"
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
  jest.mocked(createLocalClient).mockReset()
  profile.mockReset()
})

it.each([
  ["groq", "https://api.groq.com/openai/v1"],
  ["mistral", "https://api.mistral.ai/v1"],
  ["perplexity", "https://api.perplexity.ai/"],
  ["openrouter", "https://openrouter.ai/api/v1"]
])(
  "uses only the %s account and requires its own key",
  async (provider, baseURL) => {
    jest.replaceProperty(process, "env", {
      ...process.env,
      OPENAI_ORG_ID: "unrelated-org",
      OPENAI_PROJECT_ID: "unrelated-project"
    })
    const account = { openai_api_key: "wrong-account" } as Tables<"profiles">
    await expect(
      compatibleModel(account, provider, "model", undefined, 5000)
    ).rejects.toMatchObject({ status: 400 })
    const { client } = await compatibleModel(
      { ...account, [provider + "_api_key"]: " provider-only " },
      provider,
      "model",
      undefined,
      5000
    )
    expect(client).toMatchObject({
      apiKey: "provider-only",
      baseURL,
      timeout: 5000,
      maxRetries: 0,
      organization: null,
      project: null
    })
  }
)

it("requires a matching local model record before opening a custom connection", async () => {
  const row = {
    base_url: " http://localhost:9123/v1 ",
    model_id: "private",
    api_key: "custom-key"
  }
  const single = jest.fn().mockResolvedValue({ data: row, error: null })
  const eq = jest.fn(() => ({ single }))
  const from = jest.fn(() => ({ select: () => ({ eq }) }))
  jest
    .mocked(createLocalClient)
    .mockReturnValue({ from } as unknown as ReturnType<
      typeof createLocalClient
    >)
  const account = {} as Tables<"profiles">
  await expect(
    compatibleModel(account, "custom", "different", "id-1", 5000)
  ).rejects.toMatchObject({ status: 400 })
  const { client, requestedModel } = await compatibleModel(
    account,
    "custom",
    "private",
    "id-1",
    5000
  )
  expect(from).toHaveBeenCalledWith("models")
  expect(eq).toHaveBeenCalledWith("id", "id-1")
  expect(requestedModel).toBe("private")
  expect(client).toMatchObject({
    baseURL: "http://localhost:9123/v1",
    apiKey: "custom-key",
    organization: null,
    project: null
  })
})

it.each(["STOP", "MAX_TOKENS"])(
  "sends Gemini system, text and image parts and handles %s",
  async finishReason => {
    profile.mockResolvedValue({ google_gemini_api_key: "fixture" })
    const candidate = {
      index: 0,
      content: { role: "model", parts: [{ text: "中文" }] },
      finishReason
    }
    const fetch = jest.spyOn(global, "fetch").mockResolvedValue(
      new Response(
        "data: " + JSON.stringify({ candidates: [candidate] }) + "\n\n",
        {
          headers: { "content-type": "text/event-stream" }
        }
      )
    )
    const response = await googleChat(
      new Request("http://localhost/api/chat/google", {
        method: "POST",
        headers: { accept: "application/x-ndjson" },
        body: JSON.stringify({
          chatSettings: { model: "fixture", temperature: 0 },
          messages: [
            { role: "system", content: "Rule" },
            {
              role: "user",
              content: [
                { type: "text", text: "Describe" },
                {
                  type: "image_url",
                  image_url: { url: "data:image/png;base64,AA==" }
                }
              ]
            }
          ]
        })
      })
    )
    expect(response.status).toBe(200)
    const frames = (await response.text())
      .trim()
      .split("\n")
      .map(line => JSON.parse(line))
    expect(frames).toEqual(
      finishReason === "STOP"
        ? [{ message: { content: "中文" }, done: false }, { done: true }]
        : [{ error: "incomplete" }]
    )
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, init] = fetch.mock.calls[0]
    expect(String(url)).toContain("/models/fixture:streamGenerateContent")
    expect(JSON.parse(String(init?.body))).toMatchObject({
      systemInstruction: { parts: [{ text: "Rule" }] },
      contents: [
        {
          role: "user",
          parts: [
            { text: "Describe" },
            { inlineData: { mimeType: "image/png", data: "AA==" } }
          ]
        }
      ],
      generationConfig: { temperature: 0 }
    })
  }
)

it("uses Gemini's non-streaming REST endpoint and keeps only visible response parts", async () => {
  profile.mockResolvedValue({ google_gemini_api_key: "test-key" })
  const fetch = jest.spyOn(global, "fetch").mockResolvedValue(
    Response.json({
      candidates: [
        {
          finishReason: "STOP",
          content: {
            parts: [
              { thought: true, text: "hidden" },
              { text: "结果" },
              { text: "一" }
            ]
          }
        }
      ]
    })
  )
  await expect(
    generateModelText({ ...input(), provider: "google", maxTokens: 100 })
  ).resolves.toBe("结果一")
  const [url, init] = fetch.mock.calls[0]
  expect(String(url)).toBe(
    "https://generativelanguage.googleapis.com/v1beta/models/fixture:generateContent"
  )
  expect(init?.headers).toMatchObject({ "x-goog-api-key": "test-key" })
  expect(JSON.parse(String(init?.body))).toMatchObject({
    generationConfig: { temperature: 0, maxOutputTokens: 100 }
  })
})

it("aborts an active Gemini fetch and does not retry it", async () => {
  profile.mockResolvedValue({ google_gemini_api_key: "test-key" })
  const cancel = new AbortController()
  const fetch = jest
    .spyOn(global, "fetch")
    .mockImplementation(async (_, init) => {
      cancel.abort()
      init?.signal?.throwIfAborted()
      throw new Error("Expected abort")
    })
  await expect(
    generateModelText({ ...input(), provider: "google", signal: cancel.signal })
  ).rejects.toMatchObject({ status: 499 })
  expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true)
  expect(fetch).toHaveBeenCalledTimes(1)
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

it.each([
  { done: false },
  { done: true, done_reason: "length" },
  { error: "PRIVATE" }
])(
  "rejects incomplete Ollama generations even if there is text (%#)",
  async end => {
    jest
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(
        Response.json({ message: { content: "partial" }, ...end })
      )
    await expect(generateModelText(input())).rejects.toMatchObject({
      status: 502,
      message: "The selected model did not complete its reply."
    })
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
