import { chatFailure } from "@/lib/server/model-errors"
import { getServerBackendUrl } from "@/lib/skills-backend"
import { ChatSettings } from "@/types"
import { compatibleStream } from "@/lib/server/chat-stream"
import { ServerRuntime } from "next"
import OpenAI from "openai"
import { ChatCompletionCreateParamsBase } from "openai/resources/chat/completions.mjs"

export const runtime: ServerRuntime = "nodejs"

export async function POST(request: Request) {
  try {
    const json = await request.json()
    const {
      chatSettings,
      messages,
      apiKey: userApiKey
    } = json as {
      chatSettings: ChatSettings
      messages: any[]
      apiKey?: string
    }

    const envApiKey = process.env.SUPERVISOR_SKILLS_API_KEY || "sk-demo"
    const backendUrl = getServerBackendUrl()

    const supervisorSkills = new OpenAI({
      apiKey: envApiKey,
      organization: null,
      project: null,
      timeout: 120000,
      maxRetries: 0,
      baseURL: `${backendUrl}/v1`
    })

    const response = await supervisorSkills.chat.completions
      .create(
        {
          model: chatSettings.model as ChatCompletionCreateParamsBase["model"],
          messages: messages as ChatCompletionCreateParamsBase["messages"],
          temperature: chatSettings.temperature,
          stream: true
        },
        {
          signal: AbortSignal.any([
            request.signal,
            AbortSignal.timeout(120000)
          ]),
          headers: userApiKey ? { "X-API-Key": userApiKey } : undefined
        }
      )
      .asResponse()

    return compatibleStream(request, response)
  } catch (error) {
    return chatFailure(error, request)
  }
}
