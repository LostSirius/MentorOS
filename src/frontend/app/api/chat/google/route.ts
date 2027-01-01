import { getServerProfile } from "@/lib/server/server-chat-helpers"
import { chatStream, eventData } from "@/lib/server/chat-stream"
import { chatFailure } from "@/lib/server/model-errors"
import { geminiPart, requestGemini } from "@/lib/server/gemini"

export const runtime = "nodejs"

export async function POST(request: Request) {
  try {
    const { chatSettings, messages } =
      (await request.json().catch(() => null)) ?? {}
    const profile = await getServerProfile()
    const response = await requestGemini({
      apiKey: profile.google_gemini_api_key,
      model: chatSettings?.model,
      temperature: chatSettings?.temperature,
      messages,
      stream: true,
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(120000)])
    })
    return chatStream(request, eventData(response), data =>
      geminiPart(JSON.parse(data))
    )
  } catch (error) {
    return chatFailure(error, request)
  }
}
