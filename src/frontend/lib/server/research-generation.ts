import { NextResponse } from "next/server"
import { z } from "zod"
import type { ResearchTask } from "@/lib/research-workflow"
import { RESEARCH_TASKS } from "@/lib/research-workflow"
import {
  generateModelText,
  ModelRequestError,
  type ModelTarget
} from "./model-client"
import { researchSystemPrompt } from "./research-procedures"

// Each route validates its own payload after this common envelope. Preserve
// extension fields and numeric zero (a common choice for reproducible runs).
const target = z
  .object({
    provider: z.string().trim().min(1),
    chatSettings: z
      .object({
        model: z.string().trim().min(1),
        temperature: z.number().finite().optional()
      })
      .passthrough(),
    customModelId: z.string().nullish(),
    locale: z.string().optional()
  })
  .passthrough()

export async function readResearchRequest<T extends ModelTarget>(
  request: Request
): Promise<T | NextResponse> {
  const data = await request.json().catch(() => null)
  const parsed = target.safeParse(data)
  if (!parsed.success) {
    const zh = typeof data?.locale === "string" && data.locale.startsWith("zh")
    return NextResponse.json(
      {
        message: zh
          ? "无法读取请求。请检查输入并选择模型。"
          : "Check the request and select a model and provider."
      },
      { status: 400 }
    )
  }
  return parsed.data as unknown as T
}

const sampling = {
  literature: [0.2, 0.3],
  idea: [0.45, 0.85],
  experiment: [0.3, 0.5],
  writing: [0.45, 0.75],
  figures: [0.4, 0.7],
  review: [0.35, 0.65],
  polish: [0.45, 0.75]
} as const

/** A single request per operation. Route-specific prompts contain the output
 * contract and input material. Procedures stay in the system message. */
export async function generateResearchContent(
  request: Request,
  input: ModelTarget & { locale?: string },
  task: ResearchTask,
  prompt: string
): Promise<string> {
  const [module] = RESEARCH_TASKS[task]
  const [defaultTemp, maxTemp] = sampling[module]
  const temperature = Math.min(
    maxTemp,
    Math.max(0, input.chatSettings.temperature ?? defaultTemp)
  )
  const timeoutMs = ["idea", "experiment", "literature"].includes(module)
    ? 120000
    : 180000
  const timeout = AbortSignal.timeout(timeoutMs)
  const signal = request.signal
    ? AbortSignal.any([request.signal, timeout])
    : timeout
  try {
    return await generateModelText({
      provider: input.provider,
      customModelId: input.customModelId,
      chatSettings: { model: input.chatSettings.model, temperature },
      messages: [
        { role: "system", content: researchSystemPrompt(task) },
        { role: "user", content: prompt }
      ],
      json: true,
      timeoutMs,
      signal
    })
  } catch (error) {
    const status = error instanceof ModelRequestError ? error.status : 502
    const zh = input.locale?.startsWith("zh")
    throw new ModelRequestError(
      status,
      zh
        ? `模型请求未完成（HTTP ${status}）。请检查所选模型与连接。`
        : `Model request incomplete (HTTP ${status}). Check the selected model and connection.`
    )
  }
}

export function researchFailure(error: unknown) {
  if (error instanceof ModelRequestError) {
    return NextResponse.json(
      { message: error.message },
      { status: error.status }
    )
  }
  return NextResponse.json(
    { message: "Unable to process this research request." },
    { status: 500 }
  )
}
