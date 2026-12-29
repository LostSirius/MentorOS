import { getChatSettingLimits } from "@/lib/chat-setting-limits"
import { anthropicOptions } from "@/lib/models/generation-options"
import { chatFailure, providerKey } from "@/lib/server/model-errors"
import { getServerProfile } from "@/lib/server/server-chat-helpers"
import { getBase64FromDataURL, getMediaTypeFromDataURL } from "@/lib/utils"
import { ChatSettings } from "@/types"
import Anthropic from "@anthropic-ai/sdk"
import { AnthropicStream, StreamingTextResponse } from "ai"
import { NextRequest } from "next/server"

export const runtime = "nodejs"

export async function POST(request: NextRequest) {
  const json = await request.json()
  const { chatSettings, messages } = json as {
    chatSettings: ChatSettings
    messages: any[]
  }

  try {
    const profile = await getServerProfile()

    const system = messages
      .filter(message => message.role === "system")
      .map(message => message.content)
      .join("\n\n")
    const conversation = messages
      .filter(message => message.role !== "system")
      .map(message => {
        const messageContent =
          typeof message?.content === "string"
            ? [message.content]
            : message?.content

        return {
          ...message,
          content: messageContent.map((content: any) => {
            if (typeof content === "string") {
              return { type: "text", text: content }
            } else if (
              content?.type === "image_url" &&
              content?.image_url?.url?.length
            ) {
              return {
                type: "image",
                source: {
                  type: "base64",
                  media_type: getMediaTypeFromDataURL(content.image_url.url),
                  data: getBase64FromDataURL(content.image_url.url)
                }
              }
            } else {
              return content
            }
          })
        }
      })

    const anthropic = new Anthropic({
      apiKey: providerKey(profile.anthropic_api_key),
      ...(process.env.ANTHROPIC_BASE_URL
        ? { baseURL: process.env.ANTHROPIC_BASE_URL }
        : {})
    })

    // Prefer the user's selected model so the catalog is meaningful.
    // Fall back to ANTHROPIC_MODEL only when nothing is selected.
    const model = chatSettings.model || process.env.ANTHROPIC_MODEL || ""

    const limits = getChatSettingLimits(model)
    const response = await anthropic.messages.create(
      {
        model,
        messages: conversation,
        ...anthropicOptions(model, chatSettings.temperature),
        ...(system ? { system } : {}),
        max_tokens: limits.MAX_TOKEN_OUTPUT_LENGTH,
        stream: true
      },
      { signal: request.signal }
    )

    return new StreamingTextResponse(AnthropicStream(response))
  } catch (error) {
    return chatFailure(error, request)
  }
}
