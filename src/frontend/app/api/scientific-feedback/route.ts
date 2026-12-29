import { generateModelText, modelFailure } from "@/lib/server/model-client"
import { scientificFeedbackProcedure } from "@/lib/server/research-procedures"
import {
  buildScientificFeedbackUserPrompt,
  SCIENTIFIC_FEEDBACK_SYSTEM,
  ScientificPaperInput
} from "@/lib/scientific-feedback"
import { ChatSettings } from "@/types"
import { NextRequest, NextResponse } from "next/server"

export const runtime = "nodejs"
export const maxDuration = 120

type FeedbackBody = {
  chatSettings: ChatSettings
  provider?: string
  customModelId?: string
  paper: ScientificPaperInput
}

/**
 * Text-based scientific feedback pipeline adapted from
 * Weixin-Liang/LLM-scientific-feedback (no ScienceBeam PDF dependency).
 */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as FeedbackBody | null
  if (!body)
    return NextResponse.json({ message: "Invalid request." }, { status: 400 })
  const timeoutMs = 120000
  const signal = AbortSignal.any([
    request.signal,
    AbortSignal.timeout(timeoutMs)
  ])
  try {
    const { chatSettings, paper, provider: rawProvider } = body
    if (!paper || (!paper.abstract && !paper.mainContent && !paper.title)) {
      return NextResponse.json(
        { message: "Provide at least title, abstract, or main content." },
        { status: 400 }
      )
    }

    const review = await generateModelText({
      provider: rawProvider || "openai",
      customModelId: body.customModelId,
      chatSettings: { ...chatSettings, temperature: 0.4 },
      messages: [
        {
          role: "system",
          content:
            scientificFeedbackProcedure() + "\n\n" + SCIENTIFIC_FEEDBACK_SYSTEM
        },
        { role: "user", content: buildScientificFeedbackUserPrompt(paper) }
      ],
      timeoutMs,
      signal,
      maxTokens: 8192
    })

    return NextResponse.json({
      review,
      source: "LLM-scientific-feedback+Supervisor-Skills"
    })
  } catch (error) {
    const { message, status } = modelFailure(error, signal)
    return NextResponse.json({ message }, { status })
  }
}
