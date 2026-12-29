import { ModelRequestError, modelFailure, providerKey } from "./model-errors"
export { ModelRequestError, modelFailure } from "./model-errors"

import { createLocalClient } from "@/lib/local/client"
import {
  anthropicOptions,
  openAIOptions
} from "@/lib/models/generation-options"
import { getServerProfile } from "@/lib/server/server-chat-helpers"
import { getServerBackendUrl } from "@/lib/skills-backend"
import type { ChatSettings } from "@/types"
import Anthropic from "@anthropic-ai/sdk"
import { GoogleGenerativeAI } from "@google/generative-ai"
import OpenAI from "openai"

type TextMessage = {
  role: "system" | "user" | "assistant"
  content: string
}

export type ModelTarget = {
  chatSettings: Pick<ChatSettings, "model" | "temperature">
  provider: string
  customModelId?: string
}

type Generation = ModelTarget & {
  messages: TextMessage[]
  signal: AbortSignal
  timeoutMs: number
  json?: boolean
  maxTokens?: number
}

function systemText(messages: TextMessage[]) {
  return messages
    .filter(m => m.role === "system")
    .map(m => m.content)
    .join("\n\n")
}

async function ollama(input: Generation) {
  const base = (
    process.env.NEXT_PUBLIC_OLLAMA_URL || "http://localhost:11434"
  ).replace(/\/+$/, "")
  const response = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: input.chatSettings.model,
      messages: input.messages,
      stream: false,
      ...(input.json ? { format: "json" } : {}),
      options: { temperature: input.chatSettings.temperature }
    }),
    signal: input.signal
  })
  if (!response.ok) {
    throw new ModelRequestError(
      response.status,
      `Ollama HTTP ${response.status}`
    )
  }
  const data = await response.json()
  return typeof data?.message?.content === "string" ? data.message.content : ""
}

async function complete(input: Generation): Promise<string> {
  const { messages, chatSettings, signal, timeoutMs, customModelId } = input
  const { model, temperature } = chatSettings
  const maxTokens = input.maxTokens ?? 4096
  if (input.provider === "ollama") return ollama(input)

  const profile = await getServerProfile()
  signal.throwIfAborted()
  // Follow the same workspace selection as the chat transport.
  const provider =
    input.provider === "openai" && profile.use_azure_openai
      ? "azure"
      : input.provider
  const transport = { maxRetries: 0, timeout: timeoutMs }

  if (provider === "anthropic") {
    const client = new Anthropic({
      apiKey: providerKey(profile.anthropic_api_key),
      baseURL: process.env.ANTHROPIC_BASE_URL || undefined,
      ...transport
    })
    const response = await client.messages.create(
      {
        model,
        messages: messages.flatMap(({ role, content }) =>
          role === "system" ? [] : [{ role, content }]
        ),
        system: systemText(messages),
        ...anthropicOptions(model, temperature),
        max_tokens: maxTokens
      },
      { signal }
    )
    if (response.stop_reason === "max_tokens") {
      throw new ModelRequestError(
        502,
        "The selected model truncated its reply."
      )
    }
    return response.content
      .map(block => (block.type === "text" ? block.text : ""))
      .join("")
  }

  if (provider === "google") {
    const client = new GoogleGenerativeAI(
      providerKey(profile.google_gemini_api_key)
    )
    const system = systemText(messages)
    const gm = client.getGenerativeModel(
      {
        model,
        ...(system ? { systemInstruction: system } : {}),
        generationConfig: { temperature, maxOutputTokens: maxTokens }
      },
      { timeout: timeoutMs }
    )
    const contents: { role: "user" | "model"; parts: { text: string }[] }[] = []
    for (const msg of messages) {
      if (msg.role === "system") continue
      const role = msg.role === "assistant" ? "model" : "user"
      if (!contents.length && role === "model") continue
      const last = contents.at(-1)
      if (last?.role === role) last.parts.push({ text: msg.content })
      else contents.push({ role, parts: [{ text: msg.content }] })
    }
    // This SDK version supports a timeout but has no per-call AbortSignal.
    const result = await gm.generateContent({ contents })
    signal.throwIfAborted()
    return result.response.text()
  }

  const hosted: Record<string, [string | null, string | undefined]> = {
    openai: [profile.openai_api_key, process.env.OPENAI_API_BASE || undefined],
    mistral: [profile.mistral_api_key, "https://api.mistral.ai/v1"],
    groq: [profile.groq_api_key, "https://api.groq.com/openai/v1"],
    openrouter: [profile.openrouter_api_key, "https://openrouter.ai/api/v1"],
    perplexity: [profile.perplexity_api_key, "https://api.perplexity.ai/"]
  }
  let client: OpenAI
  let requestedModel: string = model

  if (Object.hasOwn(hosted, provider)) {
    const [secret, baseURL] = hosted[provider]
    client = new OpenAI({
      apiKey: providerKey(secret),
      baseURL,
      ...transport,
      ...(provider === "openai"
        ? { organization: profile.openai_organization_id }
        : {})
    })
  } else if (provider === "azure") {
    const endpoint = profile.azure_openai_endpoint?.replace(/\/+$/, "")
    const deployment =
      model === "gpt-3.5-turbo"
        ? profile.azure_openai_35_turbo_id
        : model === "gpt-4-turbo-preview"
          ? profile.azure_openai_45_turbo_id
          : null
    if (!endpoint || !deployment)
      throw new ModelRequestError(400, "Azure deployment not configured.")
    const apiKey = providerKey(profile.azure_openai_api_key)
    client = new OpenAI({
      apiKey,
      baseURL: `${endpoint}/openai/deployments/${deployment}`,
      defaultQuery: { "api-version": "2023-12-01-preview" },
      defaultHeaders: { "api-key": apiKey },
      ...transport
    })
    requestedModel = deployment
  } else if (provider === "custom") {
    if (!customModelId)
      throw new ModelRequestError(400, "Missing custom model ID.")
    const { data, error } = await createLocalClient()
      .from("models")
      .select("*")
      .eq("id", customModelId)
      .single()
    if (error || !data?.base_url?.trim() || data.model_id !== model) {
      throw new ModelRequestError(
        400,
        "Check the selected custom model and endpoint."
      )
    }
    client = new OpenAI({
      apiKey: data.api_key || "",
      baseURL: data.base_url,
      ...transport
    })
  } else if (provider === "supervisor-skills") {
    client = new OpenAI({
      apiKey: process.env.SUPERVISOR_SKILLS_API_KEY || "sk-demo",
      baseURL: `${getServerBackendUrl()}/v1`,
      // The caller has already selected a procedure and output contract.
      // The local gateway must not reclassify the manuscript or its references.
      defaultHeaders: { "X-MentorOS-Procedure": "supplied" },
      ...transport
    })
  } else {
    throw new ModelRequestError(400, "Unsupported model provider.")
  }

  signal.throwIfAborted()
  const response = await client.chat.completions.create(
    {
      model: requestedModel,
      messages,
      ...(provider === "openai"
        ? openAIOptions(requestedModel, temperature, maxTokens)
        : { temperature, max_tokens: maxTokens }),
      stream: false
    },
    { signal }
  )
  if (response.choices[0]?.finish_reason === "length") {
    throw new ModelRequestError(502, "The selected model truncated its reply.")
  }
  return response.choices[0]?.message?.content || ""
}

/** One explicitly selected destination. Never replay an unpublished draft
 * to another provider if the selected one times out or is unavailable. */
export async function generateModelText(input: Generation): Promise<string> {
  try {
    input.signal.throwIfAborted()
    if (
      typeof input.chatSettings?.model !== "string" ||
      !input.chatSettings.model.trim() ||
      typeof input.provider !== "string" ||
      !input.provider.trim() ||
      (input.chatSettings.temperature != null &&
        !Number.isFinite(input.chatSettings.temperature)) ||
      (input.customModelId != null &&
        typeof input.customModelId !== "string") ||
      !Array.isArray(input.messages) ||
      !input.messages.some(m => m?.role === "user") ||
      input.messages.some(
        m =>
          !["user", "assistant", "system"].includes(m?.role) ||
          typeof m?.content !== "string"
      )
    ) {
      throw new ModelRequestError(
        400,
        "A model, provider and text messages are required."
      )
    }
    if (input.provider === "unavailable") {
      throw new ModelRequestError(400, "Select an available model in Settings.")
    }
    const text = await complete(input)
    input.signal.throwIfAborted()
    return text
  } catch (error) {
    throw modelFailure(error, input.signal)
  }
}
