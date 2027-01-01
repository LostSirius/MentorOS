import type { Tables } from "@/supabase/types"
import type { LLM, OpenRouterLLM } from "@/types"
import { azureModels } from "./azure"
import { LLM_LIST_MAP } from "./llm/llm-list"
import { buildAnthropicProxyModel } from "./llm/anthropic-llm-list"

type Profile = Tables<"profiles">
export type ModelConfig = {
  isUsingEnvKeyMap: Record<string, boolean>
  configured?: {
    anthropicModel?: string | null
    anthropicProxy?: boolean
    openaiProxy?: boolean
  }
}

const providers = {
  google: "google_gemini_api_key",
  anthropic: "anthropic_api_key",
  mistral: "mistral_api_key",
  groq: "groq_api_key",
  perplexity: "perplexity_api_key"
} as const

// Derive the same catalog at startup and after every settings change. Do
// not mutate a previous list by reference: Azure and OpenAI share some IDs.
export function hostedModels(
  profile: Profile,
  config: ModelConfig,
  proxy: LLM[] = []
): LLM[] {
  const { isUsingEnvKeyMap: env, configured } = config
  const models: LLM[] = []
  for (const [provider, key] of Object.entries(providers)) {
    if (!profile[key]?.trim() && !env[provider]) continue
    if (
      provider === "anthropic" &&
      configured?.anthropicProxy &&
      configured.anthropicModel?.trim()
    ) {
      models.push(buildAnthropicProxyModel(configured.anthropicModel.trim()))
    }
    models.push(...LLM_LIST_MAP[provider])
  }
  if (profile.use_azure_openai) {
    models.push(...azureModels(profile, env))
  } else if (profile.openai_api_key?.trim() || env.openai) {
    if (configured?.openaiProxy) models.push(...proxy)
    models.push(...LLM_LIST_MAP.openai)
  }
  const seen = new Set<string>()
  return models.filter(model => {
    if (seen.has(model.modelId)) return false
    seen.add(model.modelId)
    return true
  })
}

async function catalog(url: string) {
  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout?.(8000)
  })
  if (!response.ok) throw new Error("Model catalog unavailable")
  return response.json()
}

export async function fetchModelConfig(): Promise<ModelConfig> {
  const config = await catalog("/api/keys")
  if (!config?.isUsingEnvKeyMap) throw new Error("Model settings unavailable")
  return config
}

export async function fetchOpenAIProxyModels(): Promise<LLM[]> {
  const { models, error } = await catalog("/api/models/proxy")
  if (error || !Array.isArray(models))
    throw new Error("Proxy catalog unavailable")
  return models
    .filter(m => typeof m?.id === "string" && m.id.trim())
    .map(
      (m: { id: string; name?: string }): LLM => ({
        modelId: m.id,
        modelName: m.name || m.id,
        provider: "openai",
        hostedId: m.id,
        platformLink: "https://platform.openai.com/docs/models",
        imageInput:
          LLM_LIST_MAP.openai.find(model => model.modelId === m.id)
            ?.imageInput ?? true
      })
    )
}

export const ollamaUrl = process.env.NEXT_PUBLIC_OLLAMA_URL?.trim().replace(
  /\/+$/,
  ""
)

export async function fetchOllamaModels(): Promise<LLM[]> {
  if (!ollamaUrl) return []
  const { models } = await catalog(ollamaUrl + "/api/tags")
  if (!Array.isArray(models)) throw new Error("Ollama catalog unavailable")
  return models
    .filter(m => typeof m?.name === "string" && m.name.trim())
    .map(
      (model: { name: string }): LLM => ({
        modelId: model.name,
        modelName: model.name,
        provider: "ollama",
        hostedId: model.name,
        platformLink: "https://ollama.com/library",
        imageInput: false
      })
    )
}

export async function fetchOpenRouterModels(): Promise<OpenRouterLLM[]> {
  const { data } = await catalog("https://openrouter.ai/api/v1/models")
  if (!Array.isArray(data)) throw new Error("OpenRouter catalog unavailable")
  return data
    .filter(m => typeof m?.id === "string" && m.id.trim())
    .map(
      (model: {
        id: string
        name: string
        context_length: number
        architecture?: { input_modalities?: string[] }
      }): OpenRouterLLM => ({
        modelId: model.id,
        modelName: model.name?.trim() || model.id,
        provider: "openrouter",
        hostedId: model.id,
        platformLink: "https://openrouter.ai",
        imageInput:
          model.architecture?.input_modalities?.includes("image") === true,
        maxContext: model.context_length
      })
    )
}
