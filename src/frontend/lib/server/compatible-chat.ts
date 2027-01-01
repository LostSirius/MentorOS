import { openAIOptions } from "@/lib/models/generation-options"
import { compatibleStream } from "./chat-stream"
import { compatibleModel } from "./compatible-model"
import { chatFailure, ModelRequestError } from "./model-errors"
import { getServerProfile } from "./server-chat-helpers"

type Provider =
  | "openai"
  | "azure"
  | "mistral"
  | "groq"
  | "openrouter"
  | "perplexity"
  | "custom"

export async function streamCompatibleChat(
  request: Request,
  provider: Provider
) {
  try {
    const body = await request.json().catch(() => null)
    const { model, temperature } = body?.chatSettings ?? {}
    if (
      typeof model !== "string" ||
      !model.trim() ||
      !Array.isArray(body?.messages) ||
      !body.messages.length ||
      (temperature != null && !Number.isFinite(temperature))
    ) {
      throw new ModelRequestError(400, "Check the selected model and messages.")
    }
    request.signal.throwIfAborted()
    const profile = await getServerProfile()
    const { client, requestedModel } = await compatibleModel(
      profile,
      provider,
      model,
      body.customModelId,
      120000
    )
    request.signal.throwIfAborted()
    const response = await client.chat.completions
      .create(
        {
          model: requestedModel,
          messages: body.messages,
          ...(provider === "openai" || provider === "azure"
            ? openAIOptions(
                requestedModel,
                temperature,
                requestedModel === "gpt-4o" ? 4096 : undefined
              )
            : { temperature }),
          stream: true
        },
        {
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(120000)])
        }
      )
      .asResponse()
    return compatibleStream(request, response)
  } catch (error) {
    return chatFailure(error, request)
  }
}
