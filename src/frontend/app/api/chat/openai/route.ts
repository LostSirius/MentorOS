import { openAIOptions } from "@/lib/models/generation-options"
import { chatFailure, providerKey } from "@/lib/server/model-errors"
import { getServerProfile } from "@/lib/server/server-chat-helpers"
import { ChatSettings } from "@/types"
import { OpenAIStream, StreamingTextResponse } from "ai"
import { ServerRuntime } from "next"
import OpenAI from "openai"
import { ChatCompletionCreateParamsBase } from "openai/resources/chat/completions.mjs"

export const runtime = "nodejs"

export async function POST(request: Request) {
  const json = await request.json()
  const { chatSettings, messages } = json as {
    chatSettings: ChatSettings
    messages: any[]
  }

  try {
    const profile = await getServerProfile()

    const openai = new OpenAI({
      apiKey: providerKey(profile.openai_api_key),
      organization: profile.openai_organization_id,
      baseURL: process.env.OPENAI_API_BASE || undefined
    })

    const response = await openai.chat.completions.create(
      {
        model: chatSettings.model as ChatCompletionCreateParamsBase["model"],
        messages: messages as ChatCompletionCreateParamsBase["messages"],
        ...openAIOptions(
          chatSettings.model,
          chatSettings.temperature,
          chatSettings.model === "gpt-4o" ? 4096 : undefined
        ),
        stream: true
      },
      { signal: request.signal }
    )

    const stream = OpenAIStream(response as any)

    return new StreamingTextResponse(stream)
  } catch (error) {
    return chatFailure(error, request)
  }
}
