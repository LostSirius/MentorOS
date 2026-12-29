import { parseModelObject } from "@/lib/model-json"
import {
  generateResearchContent,
  readResearchRequest,
  researchFailure
} from "@/lib/server/research-generation"
import type { ChatSettings } from "@/types"
import {
  experimentSources,
  hasAttachedResults,
  resultBody,
  type ExperimentRecord
} from "@/lib/experiment-types"
import {
  normalizeCitationSources,
  type WritingLiteratureHints
} from "@/lib/research-citations"
import { experimentForHandoff } from "@/lib/research-handoff"
import { polishProposal, polishRange } from "@/lib/polish-edits"
import { z } from "zod"
import type { IdeaCard } from "@/lib/idea-types"
import {
  buildWritingGates,
  normalizeWordLimit,
  type EvidenceMapItem,
  type PublicationMode,
  type ReviewCommentItem,
  type ScopedReviseOptions,
  type StyleTier,
  type WritingBundle,
  type WritingMode,
  DRAFT_WRITING_MODES,
  POLISH_WRITING_MODES,
  WRITING_SECTIONS
} from "@/lib/writing-types"
import {
  resolveWritingLocale,
  writingLanguageInstruction,
  type WritingLocale
} from "@/lib/server/writing-locale"
import { NextRequest, NextResponse } from "next/server"

export type WritingCoachFamily = "writing" | "polish"

interface WritingRequest {
  mode: WritingMode
  section?: string
  publicationMode?: PublicationMode
  styleTier?: StyleTier
  forceEnglish?: boolean
  /** Max prose length; 0/omit = unlimited. Unit: words (EN) or chars (ZH). */
  wordLimit?: number | null
  userDraft?: string
  /** Author-owned metadata only, never a previous proposal or session history. */
  draftContext?: Pick<
    WritingBundle,
    "sources" | "evidenceMap" | "experimentCreatedAt"
  >
  userMaterials?: string
  /** Point-by-point review comments for revise_feedback */
  reviewComments?: ReviewCommentItem[]
  /** Fine-grained revise controls for revise_scoped / polish */
  scoped?: ScopedReviseOptions
  literatureHints?: WritingLiteratureHints
  ideaCard?: IdeaCard | null
  experimentRecord?: ExperimentRecord | null
  chatSettings: ChatSettings
  provider: string
  customModelId?: string
  locale?: string
}

function asArray<T>(value: T[] | undefined | null): T[] {
  return Array.isArray(value) ? value : []
}

const inputFields = z.object({
  mode: z
    .string()
    .refine(value =>
      [...DRAFT_WRITING_MODES, ...POLISH_WRITING_MODES].some(
        mode => mode === value
      )
    ),
  section: z.string().optional(),
  publicationMode: z.enum(["draft", "final"]).optional(),
  styleTier: z.enum(["academic", "ml_conference", "nature_like"]).optional(),
  forceEnglish: z.boolean().optional(),
  userDraft: z.string().optional(),
  draftContext: z
    .object({
      sources: z.array(z.unknown()).optional(),
      evidenceMap: z
        .array(
          z.object({
            id: z.string(),
            source: z.string(),
            supports: z.string(),
            level: z.enum(["L0", "L1", "L2", "L3"]),
            cannotSupport: z.string(),
            quote: z.string().optional()
          })
        )
        .optional(),
      experimentCreatedAt: z.string().optional()
    })
    .optional(),
  userMaterials: z.string().optional(),
  wordLimit: z.number().finite().nonnegative().nullish(),
  scoped: z
    .object({
      targetText: z.string().optional(),
      targetStart: z.number().int().nonnegative().optional(),
      instruction: z.string().optional(),
      preserveClaims: z.boolean().optional()
    })
    .optional(),
  reviewComments: z
    .array(
      z.object({
        text: z.string().trim().min(1),
        id: z
          .string()
          .regex(/^[\p{L}\p{N}_.-]{1,64}$/u)
          .optional(),
        stance: z.enum(["agree", "partial", "disagree"]).optional(),
        action: z.string().optional()
      })
    )
    .max(30)
    .optional(),
  literatureHints: z
    .object({
      topic: z.string().optional(),
      paperIds: z.array(z.string()).optional(),
      gaps: z.array(z.string()).optional(),
      abstracts: z.array(z.string()).optional(),
      acceptedAt: z.string().optional()
    })
    .nullish(),
  ideaCard: z.object({ title: z.string() }).nullish(),
  experimentRecord: z
    .object({
      status: z.enum([
        "draft",
        "recipe_locked",
        "results_attached",
        "interpreted"
      ]),
      runLogs: z.array(z.string()).optional(),
      resultTables: z.array(z.string()).optional()
    })
    .nullish()
})

function normalizeSection(raw: unknown): string | undefined {
  const v = String(raw || "").trim()
  if (!v) return undefined
  return (WRITING_SECTIONS as readonly string[]).includes(v)
    ? v
    : v.slice(0, 48)
}

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "")

function normalizeEvidenceMap(
  raw: unknown,
  req: WritingRequest
): EvidenceMapItem[] {
  const sources = normalizeCitationSources(req.literatureHints?.sources)
  const rows: EvidenceMapItem[] = []
  for (const row of Array.isArray(raw) ? raw : []) {
    const source = text(row?.source)
    const supports = text(row?.supports)
    const level = row?.level
    if (!source || !supports || !["L0", "L1", "L2", "L3"].includes(level))
      continue
    const paperId = source.match(/^\[?(P\d+)\]?(?:\s|$)/i)?.[1].toUpperCase()
    const paper = sources.find(
      p => p.id === paperId && p.title && p.url && !p.conflict
    )
    if (paperId && !paper) continue
    const experiment = /^(?:log|table):\d+$/i.test(source)
    // A model cannot promote metadata to an abstract, or an abstract to full text.
    if (!paper && !experiment && level !== "L0" && !req.userMaterials?.trim())
      continue
    rows.push({
      id: text(row.id).slice(0, 12) || "E" + (rows.length + 1),
      source: paper?.id || source,
      level: paper ? (level === "L3" ? "L3" : paper.level) : level,
      supports,
      cannotSupport: text(row.cannotSupport ?? row.cannot_support),
      quote: experiment ? text(row.quote) || undefined : undefined
    })
    if (rows.length === 24) break
  }
  return rows
}

function normalizeBundle(
  parsed: Record<string, unknown>,
  req: WritingRequest,
  locale: WritingLocale
): WritingBundle | null {
  const polish = POLISH_WRITING_MODES.includes(req.mode)
  const content = polish
    ? req.userDraft || ""
    : text(parsed.content) ||
      text(parsed.prose) ||
      (req.mode === "outline" ? text(parsed.outline) : "")
  const revision = polish
    ? polishProposal(content, parsed, {
        locale,
        scoped: req.mode === "revise_scoped" ? req.scoped : undefined,
        comments:
          req.mode === "revise_feedback" ? req.reviewComments : undefined
      })
    : { pendingSemanticDiffs: [], reviewResponses: [] }
  if (!revision) return null

  const base: Omit<WritingBundle, "gates"> = {
    version: 1,
    mode: req.mode,
    section:
      req.mode === "intro" ? "introduction" : normalizeSection(req.section),
    content,
    sources: normalizeCitationSources(
      polish && req.draftContext
        ? req.draftContext.sources
        : req.literatureHints?.sources
    ),
    experimentCreatedAt: polish
      ? req.draftContext?.experimentCreatedAt
      : hasAttachedResults(req.experimentRecord)
        ? req.experimentRecord?.createdAt
        : undefined,
    evidenceMap: polish
      ? req.draftContext?.evidenceMap || []
      : normalizeEvidenceMap(parsed.evidenceMap || parsed.evidence_map, req),
    ...revision,
    publicationMode: req.publicationMode ?? "draft",
    styleTier: req.styleTier ?? "academic",
    wordLimit: normalizeWordLimit(req.wordLimit),
    locale: req.forceEnglish ? "en" : locale,
    createdAt: new Date().toISOString()
  }
  return {
    ...base,
    gates: buildWritingGates(base, { experimentRecord: req.experimentRecord })
  }
}

function buildPrompt(
  req: WritingRequest,
  locale: WritingLocale,
  family: WritingCoachFamily
): string {
  const mode = req.mode
  const pub = req.publicationMode === "final" ? "final" : "draft"
  const style = req.styleTier || "academic"
  const wordLimit = normalizeWordLimit(req.wordLimit)
  const hasResults = hasAttachedResults(req.experimentRecord)

  const lit = req.literatureHints || {}
  const idea = req.ideaCard
  const exp = req.experimentRecord

  const ideaBlock = idea
    ? JSON.stringify(
        {
          title: idea.title,
          oneLiner: idea.oneLiner,
          paperType: idea.paperType,
          researchQuestions: idea.researchQuestions,
          hypotheses: idea.hypotheses,
          verdict: idea.verdict,
          confirmedAt: idea.handoff?.confirmedAt || null
        },
        null,
        2
      )
    : "(none)"

  const expBlock = exp
    ? JSON.stringify(
        {
          status: exp.status,
          hypotheses: exp.hypotheses,
          baselines: exp.baselines,
          datasets: exp.datasets,
          metrics: exp.metrics,
          observations: experimentSources(exp).map(({ source, text }) => ({
            source,
            text: resultBody(text)
          })),
          interpretation: exp.interpretation || null
        },
        null,
        2
      )
    : "(none)"

  const modeInstructions: Record<WritingMode, string> = {
    outline:
      "Produce a paper outline only: section titles + per-section evidence needs. Do NOT write full prose paragraphs.",
    draft_section: `Draft the single section "${req.section || "method"}" with evidence-gated citations to paper ids when available.`,
    intro:
      "Draft six paragraphs covering motivation, prior limitations, goal, challenges, proposed solution and bounded contributions. Omit unsupported results.",
    polish:
      "Suggest corrections to grammar and tone. List every proposed edit in pendingSemanticDiffs. Preserve scientific claims.",
    nature_style:
      "Write Nature-like concise Abstract / Intro / Discussion tone for the requested section (or abstract if unspecified). Short sentences, high information density, no hype.",
    revise_feedback:
      "Address each supplied review ID with a stance and a concrete action. Respect the author's stance and action when supplied. Link a proposed edit using commentId only when it addresses that comment. Leave unsupported requests for the author. Never invent new claims.",
    revise_scoped:
      "Revise only the exact TARGET SPAN, or the whole draft when none is supplied. For a selection return rewrittenSpan alone plus pendingSemanticDiffs, omitting content. Without a selection return full content. Preserve surrounding text and spacing."
  }

  const comments = asArray(req.reviewComments)
  const scoped = mode === "revise_scoped" ? req.scoped || {} : {}

  return `MODE: ${mode}
${modeInstructions[mode]}

PUBLICATION MODE: ${pub}
${
  pub === "final"
    ? "Final: report results only from attached observations. Omit unmeasured outcomes."
    : "Draft: may discuss planned/expected measurements with explicit 'if/then' framing."
}
STYLE TIER: ${style}
HAS EXPERIMENT RESULTS: ${hasResults ? "yes" : "no"}
PRESERVE CLAIMS: ${scoped.preserveClaims ? "YES — do not alter scientific claims/numbers" : "no"}
${
  wordLimit
    ? `LENGTH CAP: ${wordLimit} ${
        req.forceEnglish || locale === "en"
          ? "words"
          : "characters (non-whitespace)"
      }. Stay within this cap. Prefer cutting fluff over dropping claims; if polish/revise would exceed, shorten.`
    : "LENGTH CAP: none"
}

${writingLanguageInstruction(locale, req.forceEnglish)}
UI locale: ${locale}

LITERATURE STATUS: ${lit.acceptedAt ? "user-reviewed synthesis" : "unconfirmed literature draft"} (acceptedAt: ${lit.acceptedAt || "absent"}). Gaps are leads, never primary evidence.
LITERATURE TOPIC: ${lit.topic || "(none)"}
GAPS:
${asArray(lit.gaps).length ? lit.gaps!.map((g, i) => `${i + 1}. ${g}`).join("\n") : "(none)"}
PAPER IDS: ${asArray(lit.paperIds).join(", ") || "(none)"}
ABSTRACT SNIPPETS:
${asArray(lit.abstracts).slice(0, 8).join("\n---\n") || "(none)"}

IDEA CARD (a proposal only, even when confirmed):
${ideaBlock}

EXPERIMENT RECORD (observations are primary, interpretation is a hypothesis):
${expBlock}

USER MATERIALS:
${req.userMaterials || "(none)"}

USER DRAFT (prior context only, never evidence for measurements):
${req.userDraft || "(none)"}

TARGET SPAN (revise_scoped; empty = whole draft):
${scoped.targetText ? JSON.stringify(scoped.targetText) : "(none — revise whole draft)"}

USER INSTRUCTION (revise_scoped):
${scoped.instruction || "(none)"}

REVIEW COMMENTS (revise_feedback):
${mode === "revise_feedback" ? JSON.stringify(comments) : "(none)"}

Rules:
1. For literature use exactly [P1] with the supplied identifier. Cite only PAPER IDS with supplied text. Do not expand, renumber or invent references.
2. ${family === "polish" ? "Preserve the author's existing evidence. Do not add or change sources." : "Build evidenceMap using one source per row."} Use L3 for topics from metadata, L2 for directional findings in abstracts. Neither supports exact results, causal claims or method details.
3. For our own measured results use L1 and exact observation labels (log:1 or table:1). Attach a verbatim quote containing each value, including its sign and units. Never infer measurements from the draft, plan, interpretation or notes.
4. No placeholder brackets. Preserve the limits on what each source supports.
${family === "polish" ? "5. Copy exact, unique, non-overlapping before spans, including punctuation and whitespace. Together the edits must reproduce the full proposal. Only the author can accept or reject a change." : ""}

Return ONLY one valid JSON object. Omit irrelevant fields. Use strings for content and excerpts.
{
  "section": ${JSON.stringify(req.section || "")},
  ${scoped.targetText ? '"rewrittenSpan": "only the selected text, revised"' : '"content": "complete markdown text"'},
  ${
    family === "writing"
      ? `"evidenceMap": [
    {
      "id": "E1",
      "source": "single paper ID, observation label or user material",
      "level": "L1|L2|L3|L0",
      "supports": "bounded claim",
      "cannotSupport": "limit",
      "quote": "verbatim excerpt for observations only"
    }
  ]`
      : `"pendingSemanticDiffs": [
    { "before": "...", "after": "...", "reason": "...", "commentId": "R1" }
  ],
  "reviewResponses": [
    {
      "id": "R1",
      "text": "original comment",
      "stance": "agree|partial|disagree",
      "action": "proposed change"
    }
  ]`
  }
}`
}

/** Shared handler for /api/writing (draft) and /api/polish (revise). */
export async function handleWritingCoachRequest(
  request: NextRequest,
  family: WritingCoachFamily
): Promise<NextResponse> {
  try {
    const json = await readResearchRequest<WritingRequest>(request)
    if (json instanceof NextResponse) return json
    const locale = resolveWritingLocale(json.locale)
    const zh = locale === "zh"
    if (!inputFields.safeParse(json).success) {
      return NextResponse.json(
        {
          message: zh
            ? "请检查写作模式与输入材料。"
            : "Check the writing mode and input fields."
        },
        { status: 400 }
      )
    }
    const mode = json.mode
    json.experimentRecord = experimentForHandoff(
      json.experimentRecord,
      json.ideaCard
    )

    const allowed =
      family === "polish" ? POLISH_WRITING_MODES : DRAFT_WRITING_MODES
    if (!allowed.includes(mode)) {
      return NextResponse.json(
        {
          message:
            locale === "zh"
              ? family === "polish"
                ? "该模式属于撰写模块，请使用 /api/writing"
                : "该模式属于润色模块，请使用 /api/polish"
              : family === "polish"
                ? "That mode belongs to drafting — use /api/writing"
                : "That mode belongs to polish — use /api/polish"
        },
        { status: 400 }
      )
    }

    if (family === "polish" && !String(json.userDraft || "").trim()) {
      return NextResponse.json(
        {
          message:
            locale === "zh"
              ? "改稿/润色需要先有草稿正文"
              : "Revise/polish requires an existing draft"
        },
        { status: 400 }
      )
    }

    if (mode === "revise_feedback") {
      json.reviewComments = asArray(json.reviewComments).map((c, i) => ({
        id: c.id || "R" + (i + 1),
        text: c.text,
        stance: c.stance,
        action: c.action
      }))
      const ids = new Set(json.reviewComments.map(c => c.id))
      if (!ids.size || ids.size !== json.reviewComments.length) {
        return NextResponse.json(
          {
            message: zh
              ? "请提供有唯一编号的审稿意见。"
              : "Provide review comments with unique IDs."
          },
          { status: 400 }
        )
      }
    }

    if (
      mode === "revise_scoped" &&
      !polishRange(
        json.userDraft!,
        json.scoped?.targetText,
        json.scoped?.targetStart
      )
    ) {
      return NextResponse.json(
        {
          message: zh
            ? "未能唯一定位片段，请重新选择原文。"
            : "Select the exact passage again. The target is missing or ambiguous."
        },
        { status: 400 }
      )
    }
    if (
      mode === "revise_scoped" &&
      !String(json.scoped?.instruction || "").trim()
    ) {
      return NextResponse.json(
        {
          message:
            locale === "zh"
              ? "细粒度改稿需要填写修改指令"
              : "Scoped revise requires an instruction"
        },
        { status: 400 }
      )
    }

    if (
      family === "writing" &&
      mode !== "outline" &&
      mode !== "intro" &&
      json.section?.trim() === "results" &&
      json.publicationMode === "final" &&
      !hasAttachedResults(json.experimentRecord)
    ) {
      return NextResponse.json(
        {
          message: zh
            ? "撰写结果终稿前，请在实验模块确认日志或结果表。"
            : "Attach logs or result tables in Experiment before drafting final Results."
        },
        { status: 400 }
      )
    }

    const hasContext =
      String(json.userMaterials || "").trim() ||
      String(json.userDraft || "").trim() ||
      json.ideaCard ||
      json.experimentRecord ||
      json.literatureHints?.topic ||
      asArray(json.literatureHints?.gaps).length ||
      asArray(json.literatureHints?.paperIds).length

    if (!hasContext) {
      return NextResponse.json(
        {
          message:
            locale === "zh"
              ? family === "polish"
                ? "请先载入或粘贴初稿"
                : "请先导入文献/Idea/实验，或粘贴写作材料"
              : family === "polish"
                ? "Load or paste a draft first"
                : "Import Literature/Idea/Experiment context, or paste writing materials first"
        },
        { status: 400 }
      )
    }

    const prompt = buildPrompt(json, locale, family)
    const content = await generateResearchContent(request, json, mode, prompt)
    const unusable = () =>
      NextResponse.json(
        {
          message: zh
            ? "模型未返回完整可用的正文，原稿已保留。请重试。"
            : "The model returned no usable manuscript. Your draft was preserved. Please retry."
        },
        { status: 502 }
      )

    let parsed: Record<string, unknown>
    try {
      parsed = parseModelObject(content)
    } catch {
      return unusable()
    }
    const bundle = normalizeBundle(parsed, json, locale)
    if (!bundle && mode === "revise_scoped") {
      return NextResponse.json(
        {
          message: zh
            ? "建议未能准确对应选区或违反保护要求，原稿已保留。请重新选取片段并重试。"
            : "The proposal did not match the selection or its constraints. Your draft is unchanged. Select the passage and try again."
        },
        { status: 502 }
      )
    }
    if (
      !bundle ||
      !bundle.content.trim() ||
      /^(?:\(Placeholder outline\)|（占位大纲）)/i.test(bundle.content)
    ) {
      return unusable()
    }
    return NextResponse.json({ bundle })
  } catch (error) {
    return researchFailure(error)
  }
}
