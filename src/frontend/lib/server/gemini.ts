import { ModelRequestError, providerKey } from "./model-errors"

type GeminiMessage = { role?: string; content?: unknown; parts?: GeminiPart[] }
type GeminiPart = {
  text?: string
  inlineData?: { data: string; mimeType: string }
}

function toParts(message: GeminiMessage): GeminiPart[] {
  // Already Gemini-shaped: { role, parts }
  if (Array.isArray(message?.parts)) {
    return message.parts
  }

  const content = message?.content
  if (typeof content === "string") {
    return content ? [{ text: content }] : []
  }

  if (!Array.isArray(content)) {
    return []
  }

  return content
    .map((part: any) => {
      if (typeof part === "string") return { text: part }
      if (part?.type === "text" || part?.text) {
        return { text: part.text || "" }
      }
      if (part?.inlineData) return { inlineData: part.inlineData }
      if (
        part?.type === "image_url" &&
        typeof part?.image_url?.url === "string"
      ) {
        const url: string = part.image_url.url
        const match = url.match(/^data:([^;]+);base64,(.+)$/)
        if (match) {
          return { inlineData: { mimeType: match[1], data: match[2] } }
        }
        throw new ModelRequestError(400, "Gemini requires an inline image.")
      }
      return null
    })
    .filter(Boolean) as GeminiPart[]
}

/** Chat and research use the same turns, system instruction and cancellation
 * path. A partial assistant reply must never become the next user prompt. */
export async function requestGemini({
  apiKey,
  model,
  messages,
  temperature,
  maxTokens,
  stream,
  signal
}: {
  apiKey: string | null
  model: string
  messages: GeminiMessage[]
  temperature?: number
  maxTokens?: number
  stream: boolean
  signal: AbortSignal
}) {
  const id =
    typeof model === "string" ? model.trim().replace(/^models\//, "") : ""
  if (
    !id ||
    id.includes("/") ||
    !Array.isArray(messages) ||
    (temperature != null && !Number.isFinite(temperature))
  )
    throw new ModelRequestError(
      400,
      "Check the selected Gemini model and messages."
    )
  const contents: { role: "user" | "model"; parts: GeminiPart[] }[] = []
  const system: string[] = []
  for (const message of messages) {
    const parts = toParts(message)
    if (!parts.length) continue
    if (message.role === "system") {
      for (const part of parts) if (part.text) system.push(part.text)
      continue
    }
    const role =
      message.role === "assistant" || message.role === "model"
        ? "model"
        : "user"
    const last = contents.at(-1)
    if (!last && role === "model") continue
    if (last?.role === role) last.parts.push(...parts)
    else contents.push({ role, parts: [...parts] })
  }
  if (contents.at(-1)?.role !== "user")
    throw new ModelRequestError(400, "A user message is required for Gemini.")
  const method = stream ? "streamGenerateContent?alt=sse" : "generateContent"
  signal.throwIfAborted()
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(id)}:${method}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": providerKey(apiKey)
      },
      body: JSON.stringify({
        contents,
        systemInstruction: system.length
          ? { parts: [{ text: system.join("\n\n") }] }
          : undefined,
        generationConfig: { temperature, maxOutputTokens: maxTokens }
      }),
      signal
    }
  )
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    throw new ModelRequestError(
      response.status,
      "The selected Gemini request failed."
    )
  }
  return response
}

type GeminiResult = {
  error?: unknown
  promptFeedback?: { blockReason?: string }
  candidates?: {
    finishReason?: string
    content?: { parts?: { text?: string; thought?: boolean }[] }
  }[]
}

export function geminiPart(result: GeminiResult) {
  const candidate = result.candidates?.[0]
  const reason = candidate?.finishReason
  if (
    result.error ||
    result.promptFeedback?.blockReason ||
    (reason && reason !== "STOP")
  )
    throw new ModelRequestError(502, "Gemini did not complete its reply.")
  const text = candidate?.content?.parts
    ?.filter(part => !part.thought && typeof part.text === "string")
    .map(part => part.text)
    .join("")
  return { text, reason }
}
