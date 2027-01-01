/** @jest-environment node */
import type { Tables } from "@/supabase/types"
import { openAIBaseURL } from "@/lib/envs"
import { azureBaseURL, azureDeployment } from "@/lib/models/azure"
import {
  fetchModelConfig,
  fetchOpenAIProxyModels,
  fetchOpenRouterModels,
  hostedModels
} from "@/lib/models/fetch-models"

const local = (values: Partial<Tables<"profiles">> = {}) =>
  values as Tables<"profiles">
const disabled = { isUsingEnvKeyMap: {} }
const config = {
  isUsingEnvKeyMap: { openai: true },
  configured: { openaiProxy: true }
}

afterEach(() => {
  jest.restoreAllMocks()
})

it("derives the catalog on each save without mutating another provider or retaining removed keys", () => {
  const profile = local({
    openai_api_key: "synthetic",
    google_gemini_api_key: " "
  })
  const initial = hostedModels(profile, disabled)
  expect(initial.some(m => m.modelId === "gpt-4o")).toBe(true)
  expect(initial.every(m => m.provider === "openai")).toBe(true)
  expect(hostedModels(local({ openai_api_key: "  " }), disabled)).toEqual([])
  expect(hostedModels(local(), config)).toEqual(initial)
  expect(hostedModels({ ...profile, use_azure_openai: true }, config)).toEqual(
    []
  )
  expect(hostedModels(profile, disabled)).toEqual(initial)
})

it("offers only configured Azure slots and keeps their deployment names out of the picker", () => {
  const selected = local({
    use_azure_openai: true,
    azure_openai_api_key: "azure-only",
    azure_openai_45_vision_id: " private-vision ",
    azure_openai_45_turbo_id: " "
  })
  expect(hostedModels(selected, disabled)).toEqual([])
  const list = hostedModels(selected, {
    isUsingEnvKeyMap: {
      azure_openai_endpoint: true,
      azure_gpt_35_turbo_name: true,
      openai: true
    }
  })
  expect(list.map(m => [m.modelId, m.imageInput])).toEqual([
    ["gpt-3.5-turbo", false],
    ["gpt-4-vision-preview", true]
  ])
  expect(JSON.stringify(list)).not.toContain("private-vision")
  expect(azureDeployment(selected, list[1].modelId)).toBe("private-vision")
  expect(azureDeployment(selected, "gpt-4o")).toBeUndefined()
  for (const suffix of ["", "/", "/openai", "/openai/v1/"]) {
    expect(azureBaseURL("https://resource.invalid" + suffix)).toBe(
      "https://resource.invalid/openai/v1"
    )
  }
})

it("respects explicit gateway prefixes and normalizes a bare origin in every transport", () => {
  expect(openAIBaseURL("  ")).toBeUndefined()
  for (const suffix of ["", "/", "/v1", "/v1///"])
    expect(openAIBaseURL(" http://127.0.0.1:8765" + suffix + " ")).toBe(
      "http://127.0.0.1:8765/v1"
    )
  expect(openAIBaseURL("https://gateway.invalid/team/compat/")).toBe(
    "https://gateway.invalid/team/compat"
  )
})

it("keeps aliases and image capabilities, deduplicates model IDs and excludes disabled gateways", async () => {
  const fixture = [
    { id: "vision-alias", name: "My vision model" },
    { id: "o3-mini" },
    { id: "o3-mini" },
    null,
    { id: " " }
  ]
  const fetch = jest
    .spyOn(global, "fetch")
    .mockResolvedValue(Response.json({ models: fixture }))
  const proxy = await fetchOpenAIProxyModels()
  expect(fetch).toHaveBeenCalledWith(
    "/api/models/proxy",
    expect.objectContaining({ cache: "no-store" })
  )
  const list = hostedModels(local(), config, proxy)
  expect(list[0]).toMatchObject({
    modelId: "vision-alias",
    modelName: "My vision model",
    imageInput: true
  })
  expect(list.filter(m => m.modelId === "o3-mini")).toEqual([
    expect.objectContaining({ imageInput: false })
  ])
  expect(new Set(list.map(m => m.modelId)).size).toBe(list.length)
  expect(hostedModels(local(), disabled, proxy)).toEqual([])
  const claude = hostedModels(local(), {
    isUsingEnvKeyMap: { anthropic: true },
    configured: { anthropicProxy: true, anthropicModel: " gateway/alias " }
  })
  expect(claude[0]).toMatchObject({
    modelId: "gateway/alias",
    provider: "anthropic"
  })
})

it("uses the readable OpenRouter name and the actual ID, and treats catalog failures as recoverable", async () => {
  jest
    .spyOn(global, "fetch")
    .mockResolvedValueOnce(
      Response.json({
        data: [
          {
            id: "org/one",
            name: "Example",
            context_length: 4096,
            architecture: { input_modalities: ["text", "image"] }
          },
          { id: "org/two" }
        ]
      })
    )
    .mockResolvedValueOnce(Response.json({ models: [], error: "fetch_failed" }))
    .mockResolvedValueOnce(new Response("no data", { status: 503 }))
    .mockResolvedValueOnce(Response.json({}))
  const router = await fetchOpenRouterModels()
  expect(router[0]).toMatchObject({
    modelId: "org/one",
    hostedId: "org/one",
    modelName: "Example",
    maxContext: 4096,
    imageInput: true
  })
  expect(router[1]).toMatchObject({ modelName: "org/two", imageInput: false })
  await expect(fetchOpenAIProxyModels()).rejects.toThrow("Proxy catalog")
  await expect(fetchModelConfig()).rejects.toThrow("catalog unavailable")
  await expect(fetchModelConfig()).rejects.toThrow("settings unavailable")
})
