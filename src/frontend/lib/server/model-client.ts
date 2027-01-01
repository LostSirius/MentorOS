import { ModelRequestError, modelFailure, providerKey } from "./model-errors"
export { ModelRequestError, modelFailure } from "./model-errors"

import { compatibleModel } from "./compatible-model"
import { checkFinishReason } from "./chat-stream"
import {
  anthropicOptions,
  openAIOptions
} from "@/lib/models/generation-options"
import { getServerProfile } from "@/lib/server/server-chat-helpers"
import type { ChatSettings } from "@/types"
import Anthropic from "@anthropic-ai/sdk"
import { geminiPart, requestGemini } from "./gemini"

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
      options: {
        temperature: input.chatSettings.temperature,
        num_predict: input.maxTokens ?? 4096
      }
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
  if (data?.done === false || data?.done_reason === "length" || data?.error) {
    throw new ModelRequestError(
      502,
      "The selected model did not complete its reply."
    )
  }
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
    checkFinishReason(response.stop_reason)
    return response.content
      .map(block => (block.type === "text" ? block.text : ""))
      .join("")
  }

  if (provider === "google") {
    const response = await requestGemini({
      apiKey: profile.google_gemini_api_key,
      model,
      temperature,
      maxTokens,
      messages,
      stream: false,
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
    })
    const { text, reason } = geminiPart(await response.json())
    if (!reason || !text)
      throw new ModelRequestError(502, "Incomplete Gemini reply.")
    return text
  }

  const { client, requestedModel } = await compatibleModel(
    profile,
    provider,
    model,
    customModelId,
    timeoutMs
  )
  signal.throwIfAborted()
  const response = await client.chat.completions.create(
    {
      model: requestedModel,
      messages,
      ...(provider === "openai" || provider === "azure"
        ? openAIOptions(requestedModel, temperature, maxTokens)
        : { temperature, max_tokens: maxTokens }),
      stream: false
    },
    { signal }
  )
  checkFinishReason(response.choices[0]?.finish_reason)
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
