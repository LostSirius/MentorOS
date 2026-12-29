import { NextRequest, NextResponse } from "next/server"
import type { ExperimentRecord } from "@/lib/experiment-types"
import type { IdeaCard } from "@/lib/idea-types"
import { parseModelObject } from "@/lib/model-json"
import { experimentForHandoff } from "@/lib/research-handoff"
import { reviewEvidence, reviewScope } from "@/lib/review-evidence"
import { readReviewFindings } from "@/lib/review-findings"
import { refreshReview } from "@/lib/review-types"
import { buildReviewPrompt } from "@/lib/scientific-feedback"
import type { ModelTarget } from "@/lib/server/model-client"
import {
  generateResearchContent,
  readResearchRequest,
  researchFailure
} from "@/lib/server/research-generation"
import type { WritingBundle } from "@/lib/writing-types"

export const runtime = "nodejs"

type ReviewRequest = ModelTarget & {
  manuscript: string
  manuscriptTruncated?: boolean
  userNotes?: string
  ideaCard?: IdeaCard | null
  experimentRecord?: ExperimentRecord | null
  writingSession?: { current: WritingBundle | null } | null
  locale?: string
}

export async function POST(request: NextRequest) {
  try {
    const input = await readResearchRequest<ReviewRequest>(request)
    if (input instanceof NextResponse) return input
    const zh = input.locale?.toLowerCase().startsWith("zh")
    const locale = zh ? "zh" : "en"
    const manuscript =
      typeof input.manuscript === "string" ? input.manuscript.trim() : ""
    if (manuscript.length < 80 || !/[\p{L}\p{N}]/u.test(manuscript)) {
      return NextResponse.json(
        {
          message: zh
            ? "请提供至少 80 个字符的稿件正文。"
            : "Provide at least 80 characters of manuscript text."
        },
        { status: 400 }
      )
    }
    if (
      (input.manuscriptTruncated != null &&
        typeof input.manuscriptTruncated !== "boolean") ||
      (input.userNotes != null &&
        (typeof input.userNotes !== "string" || input.userNotes.length > 4000))
    ) {
      return NextResponse.json(
        {
          message: zh
            ? "请核对文稿输入，备注最多 4000 个字符。"
            : "Check manuscript input. Notes are limited to 4,000 characters."
        },
        { status: 400 }
      )
    }
    const record = experimentForHandoff(input.experimentRecord, input.ideaCard)
    const { visible, coverage } = reviewScope(
      manuscript,
      input.manuscriptTruncated
    )
    const evidence = reviewEvidence(
      manuscript,
      locale,
      input.writingSession?.current,
      record
    )
    const prompt = buildReviewPrompt({
      locale,
      manuscript: visible,
      coverage,
      notes: input.userNotes,
      sources: evidence.sources,
      excerpts: evidence.excerpts,
      hasResults: evidence.hasResults
    })
    const raw = await generateResearchContent(request, input, "review", prompt)
    let result
    try {
      result = readReviewFindings(parseModelObject(raw), visible)
    } catch {
      // Do not echo provider text or store a placeholder report.
    }
    if (!result || result.invalid || !result.findings.checklist.length) {
      return NextResponse.json(
        {
          message: zh
            ? "模型未返回可用的审稿清单，请重试。原有报告已保留。"
            : "The model returned no valid review checklist. Retry to replace the previous report."
        },
        { status: 502 }
      )
    }
    const report = refreshReview({
      ...result.findings,
      version: 1,
      locale,
      coverage,
      manuscriptId: evidence.manuscriptId,
      manuscriptExcerpt: visible.slice(0, 500),
      sources: evidence.sources,
      gates: evidence.gates,
      createdAt: new Date().toISOString()
    })
    return NextResponse.json({ report })
  } catch (error) {
    return researchFailure(error)
  }
}
