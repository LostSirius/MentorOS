import {
  generateModelText,
  modelFailure,
  type ModelTarget
} from "@/lib/server/model-client"
import { NextRequest, NextResponse } from "next/server"

export const runtime = "nodejs"

type Payload = ModelTarget & {
  messages: { role: "user" | "assistant" | "system"; content: string }[]
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Payload | null
  if (!body) {
    return NextResponse.json({ message: "Invalid request." }, { status: 400 })
  }
  const timeoutMs = 180000
  const signal = AbortSignal.any([
    request.signal,
    AbortSignal.timeout(timeoutMs)
  ])
  try {
    const content = await generateModelText({
      provider: body.provider,
      customModelId: body.customModelId,
      chatSettings: body.chatSettings,
      messages: body.messages,
      timeoutMs,
      signal
    })
    return NextResponse.json({ content })
  } catch (error) {
    const { message, status } = modelFailure(error, signal)
    return NextResponse.json({ message }, { status })
  }
}
