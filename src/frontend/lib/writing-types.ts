/** Runtime Writing Coach types — aligned with docs/distill/schemas/handoff.ts */
import { citationGates, citationMarkdown } from "@/lib/research-citations"
import { literalBlock } from "@/lib/research-markdown"
import {
  writingEvidenceGates,
  type WritingEvidenceOptions
} from "@/lib/writing-evidence"

import type {
  GateResult,
  Locale as WritingLocale,
  WritingMode,
  ReviewCommentItem,
  WritingBundle,
  WritingVersion,
  WritingSession
} from "@/lib/research-contracts"
export type {
  GateResult,
  GateSeverity,
  EvidenceLevel,
  Locale as WritingLocale,
  WritingMode,
  PublicationMode,
  StyleTier,
  EvidenceMapItem,
  SemanticDiff,
  ReviewCommentItem,
  WritingBundle,
  WritingVersion,
  WritingSession
} from "@/lib/research-contracts"

export type ScopedReviseOptions = {
  /** Exact span to rewrite; empty = whole draft */
  targetText?: string
  /** The author's selection in the source textarea, if captured. */
  targetStart?: number
  /** Free-form instruction, e.g. "shorten and clarify contribution 2" */
  instruction?: string
  /** Do not change scientific claims / numbers / contribution statements */
  preserveClaims?: boolean
}

export const WRITING_MODES: WritingMode[] = [
  "outline",
  "draft_section",
  "intro",
  "polish",
  "nature_style",
  "revise_feedback",
  "revise_scoped"
]

/** From-scratch drafting (Write module) */
export const DRAFT_WRITING_MODES: WritingMode[] = [
  "outline",
  "draft_section",
  "intro",
  "nature_style"
]

/** Existing-draft polish / revise (Polish module) */
export const POLISH_WRITING_MODES: WritingMode[] = [
  "polish",
  "revise_feedback",
  "revise_scoped"
]

export const WRITING_HISTORY_MAX = 12

/** Common venue-ish caps; 0 = unlimited */
export const WORD_LIMIT_PRESETS = [
  0, 150, 250, 500, 1000, 2000, 4000, 8000
] as const

export type ProseCountUnit = "words" | "chars"

export function resolveProseCountUnit(
  locale: WritingLocale,
  forceEnglish?: boolean
): ProseCountUnit {
  if (forceEnglish || locale === "en") return "words"
  return "chars"
}

/** EN: words (+ each CJK char as one unit). ZH: non-whitespace characters. */
export function countProseUnits(text: string, unit: ProseCountUnit): number {
  const raw = String(text || "")
  if (!raw.trim()) return 0
  if (unit === "chars") {
    return Array.from(raw.replace(/\s+/gu, "")).length
  }
  let glyphs = 0
  const withoutCjk = raw.replace(/[\p{Script=Han}\u3040-\u30ff]/gu, () => {
    glyphs++
    return " "
  })
  const words = withoutCjk.match(
    /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:['’-][\p{L}\p{N}\p{M}]+)*/gu
  )
  return (words?.length || 0) + glyphs
}

export function normalizeWordLimit(raw: unknown): number | null {
  if (typeof raw !== "number" && typeof raw !== "string") return null
  const n = Math.floor(Number(raw))
  if (!Number.isFinite(n) || n <= 0) return null
  return Math.min(n, 200000)
}

export function nearWordLimit(count: number, limit?: number | null): boolean {
  return Boolean(limit && count <= limit && count * 10 >= limit * 9)
}

export const WRITING_SECTIONS = [
  "abstract",
  "introduction",
  "related_work",
  "method",
  "experiments",
  "results",
  "discussion",
  "conclusion"
] as const

export type WritingSectionId = (typeof WRITING_SECTIONS)[number]

const PLACEHOLDER_RE =
  /\[\s*(?:citation needed|TODO|FIXME|TBD|unconfirmed|insert\b)[^\]\r\n]*\]|待补充|待验证|作者补充|占位大纲|placeholder outline/i

const FAKE_CITATION_RE =
  /\b(?:example\.(?:com|org|net)|doi\.org\/10\.0000|John Doe|Jane Doe|et al\.\s*\(20XX\)|Author\s+et\s+al\.)/i

const AI_TONE_RE =
  /\b(delve into|tapestry|landscape of|it is worth noting|in today's world|leverage|utilize|robust framework|groundbreaking|revolutionary|embark on|shed light on)\b|值得注意的是|在当今时代|深入探讨|赋能|赋能于/gi

export function emptyWritingBundle(
  locale: WritingLocale = "en",
  partial?: Partial<WritingBundle>
): WritingBundle {
  const base: Omit<WritingBundle, "gates"> = {
    ...partial,
    version: 1,
    mode: partial?.mode || "outline",
    content: partial?.content || "",
    evidenceMap: partial?.evidenceMap || [],
    pendingSemanticDiffs: partial?.pendingSemanticDiffs || [],
    reviewResponses: partial?.reviewResponses || [],
    publicationMode: partial?.publicationMode || "draft",
    styleTier: partial?.styleTier || "academic",
    locale,
    wordLimit: normalizeWordLimit(partial?.wordLimit),
    createdAt: partial?.createdAt || new Date().toISOString()
  }
  return {
    ...base,
    gates: buildWritingGates(base)
  }
}

export function buildWritingGates(
  bundle: Omit<WritingBundle, "gates"> & { gates?: GateResult[] },
  opts?: WritingEvidenceOptions
): GateResult[] {
  const gates: GateResult[] = [
    ...citationGates(bundle),
    ...writingEvidenceGates(bundle, opts)
  ]
  const content = bundle.content || ""

  if (PLACEHOLDER_RE.test(content)) {
    gates.push({
      id: "g1-placeholder",
      severity: "BLOCK",
      message:
        bundle.locale === "zh"
          ? "正文含占位括号/待补充标记（G1）"
          : "Prose contains placeholder brackets (G1)",
      fixHint:
        bundle.locale === "zh"
          ? "删除占位符或补齐可核验引用后再导出"
          : "Remove placeholders or add verifiable citations before export"
    })
  }

  if (FAKE_CITATION_RE.test(content)) {
    gates.push({
      id: "g1-fake-citation",
      severity: "BLOCK",
      message:
        bundle.locale === "zh"
          ? "检测到疑似伪造/占位引用（G1）"
          : "Likely fake/placeholder citations detected (G1)",
      fixHint:
        bundle.locale === "zh"
          ? "仅使用文献模块 paper id / DOI / 用户材料中的出处"
          : "Use only LiteraturePacket paper ids, DOIs, or user-provided sources"
    })
  }

  const aiHits = content.match(AI_TONE_RE)
  if (aiHits && aiHits.length >= 3) {
    gates.push({
      id: "g7-ai-tone",
      severity: "WARN",
      message:
        bundle.locale === "zh"
          ? `AI 腔套话偏多（约 ${aiHits.length} 处，G7）`
          : `AI-tone stock phrases dense (~${aiHits.length} hits, G7)`,
      fixHint:
        bundle.locale === "zh"
          ? "运行润色模式并确认语义 diff"
          : "Run polish mode and confirm semantic diffs"
    })
  }

  if (
    (bundle.mode === "polish" ||
      bundle.mode === "revise_feedback" ||
      bundle.mode === "revise_scoped") &&
    (bundle.pendingSemanticDiffs || []).some(d => d.accepted == null)
  ) {
    gates.push({
      id: "g7-pending-diff",
      severity: bundle.publicationMode === "final" ? "BLOCK" : "WARN",
      message:
        bundle.locale === "zh"
          ? "存在未确认的语义改动（G7）"
          : "Unresolved semantic diffs pending confirmation (G7)",
      fixHint:
        bundle.locale === "zh"
          ? "逐条接受或拒绝后再定稿"
          : "Accept or reject each diff before finalizing"
    })
  }

  if (
    bundle.mode === "revise_feedback" &&
    (bundle.reviewResponses || []).some(r => r.status === "pending")
  ) {
    gates.push({
      id: "feedback-pending",
      severity: "WARN",
      message:
        bundle.locale === "zh"
          ? "仍有未处理的审稿意见条目"
          : "Some review comments are still pending"
    })
  }

  if (!content.trim()) {
    gates.push({
      id: "empty",
      severity: bundle.publicationMode === "final" ? "BLOCK" : "INFO",
      message: bundle.locale === "zh" ? "尚无正文" : "No prose generated yet"
    })
  }

  const limit = normalizeWordLimit(bundle.wordLimit)
  if (limit && content.trim()) {
    const unit = resolveProseCountUnit(bundle.locale)
    const count = countProseUnits(content, unit)
    const unitLabel =
      bundle.locale === "zh"
        ? unit === "chars"
          ? "字"
          : "词"
        : unit === "chars"
          ? "chars"
          : "words"
    if (count > limit) {
      gates.push({
        id: "g-length-over",
        severity: bundle.publicationMode === "final" ? "BLOCK" : "WARN",
        message:
          bundle.locale === "zh"
            ? `正文超出字数上限（${count} / ${limit} ${unitLabel}）`
            : `Prose exceeds length cap (${count} / ${limit} ${unitLabel})`,
        fixHint:
          bundle.locale === "zh"
            ? "缩短正文，或提高上限；Final 模式下超限将阻断定稿"
            : "Shorten the prose or raise the limit; Final mode blocks when over"
      })
    } else if (nearWordLimit(count, limit)) {
      gates.push({
        id: "g-length-near",
        severity: "WARN",
        message:
          bundle.locale === "zh"
            ? `接近字数上限（${count} / ${limit} ${unitLabel}）`
            : `Near length cap (${count} / ${limit} ${unitLabel})`,
        fixHint:
          bundle.locale === "zh"
            ? "生成时请要求模型控制篇幅"
            : "Ask the model to keep within the remaining budget"
      })
    }
  }

  if (gates.length === 0) {
    gates.push({
      id: "clear",
      severity: "CLEAR",
      message:
        bundle.locale === "zh"
          ? "本次检查未发现阻断项。"
          : "No blocking issues found in these checks."
    })
  }

  return gates
}

export function writingToMarkdown(bundle: WritingBundle): string {
  const zh = bundle.locale === "zh"
  const modes: Record<WritingMode, string> = {
    outline: "大纲",
    draft_section: "分节起草",
    intro: "引言",
    polish: "润色",
    nature_style: "Nature 风格",
    revise_feedback: "按意见改稿",
    revise_scoped: "局部改稿"
  }
  const sections: Record<WritingSectionId, string> = {
    abstract: "摘要",
    introduction: "引言",
    related_work: "相关工作",
    method: "方法",
    experiments: "实验",
    results: "结果",
    discussion: "讨论",
    conclusion: "结论"
  }
  const style = {
    academic: "学术",
    ml_conference: "机器学习会议",
    nature_like: "Nature 风格"
  }
  const section =
    bundle.section && zh && Object.hasOwn(sections, bundle.section)
      ? sections[bundle.section as WritingSectionId]
      : bundle.section
  const blocked =
    !bundle.gates?.length || bundle.gates.some(g => g.severity === "BLOCK")
  const lines = [
    [
      zh ? "# 论文稿件" : "# Writing",
      zh ? modes[bundle.mode] : bundle.mode,
      section
    ]
      .filter(Boolean)
      .join(" · "),
    "",
    blocked
      ? zh
        ? "> 工作草稿 · 完整性检查尚未通过，不能作为终稿提交。"
        : "> Working draft · Resolve the blocking checks before submission."
      : zh
        ? "- 稿件模式 · " +
          (bundle.publicationMode === "final" ? "终稿" : "草稿")
        : "- Publication · " + bundle.publicationMode,
    zh
      ? "- 风格 · " + (style[bundle.styleTier] || "未指定")
      : "- Style · " + bundle.styleTier,
    zh ? "- 写作语言设置 · 中文" : "- Requested language · English",
    bundle.wordLimit
      ? zh
        ? `- 篇幅上限 · ${bundle.wordLimit} 个非空白字符`
        : `- Length cap · ${bundle.wordLimit} words`
      : null,
    (zh ? "- 创建时间 · " : "- Created · ") + bundle.createdAt,
    "",
    zh ? "## 正文" : "## Content",
    "",
    bundle.content || (zh ? "（空）" : "(empty)"),
    ""
  ].filter((line): line is string => line !== null)
  if (bundle.evidenceMap?.length) {
    lines.push(zh ? "## 证据对照" : "## Evidence map", "")
    for (const e of bundle.evidenceMap) {
      lines.push(
        `- **${e.id}** [${e.level}] ${e.source}`,
        (zh ? "  - 支持 · " : "  - Supports · ") + e.supports,
        (zh ? "  - 不支持 · " : "  - Cannot support · ") + e.cannotSupport
      )
      if (e.quote) lines.push("", literalBlock(e.quote), "")
    }
    lines.push("")
  }
  if (bundle.pendingSemanticDiffs?.length) {
    lines.push(zh ? "## 修改记录" : "## Suggested edits", "")
    for (const d of bundle.pendingSemanticDiffs) {
      const status =
        d.accepted === true
          ? zh
            ? "已接受"
            : "accepted"
          : d.accepted === false
            ? zh
              ? "已拒绝"
              : "rejected"
            : zh
              ? "待决定"
              : "pending"
      lines.push(
        `- [${status}]${d.commentId ? ` (${d.commentId})` : ""} ${d.reason}`,
        (zh ? "  - 原文 · " : "  - Before · ") + d.before,
        (zh ? "  - 建议 · " : "  - After · ") + d.after
      )
    }
    lines.push("")
  }
  if (bundle.reviewResponses?.length) {
    lines.push(zh ? "## 审稿回复" : "## Review responses", "")
    const statuses = { pending: "待处理", applied: "已应用", skipped: "已跳过" }
    const stances = { agree: "同意", partial: "部分同意", disagree: "不同意" }
    for (const r of bundle.reviewResponses) {
      const status = r.status || "pending"
      const stance = r.stance && zh ? stances[r.stance] : r.stance
      lines.push(
        `- **${r.id}** [${zh ? statuses[status] : status}] ${stance || "—"}`,
        (zh ? "  - 意见 · " : "  - Comment · ") + r.text,
        (zh ? "  - 处理 · " : "  - Action · ") + (r.action || "—")
      )
    }
    lines.push("")
  }
  if (bundle.gates?.length) {
    lines.push(zh ? "## 完整性检查" : "## Checks", "")
    for (const g of bundle.gates) {
      lines.push(
        g.id === "clear" && g.severity === "CLEAR"
          ? "- " + g.message
          : `- **${g.severity}** ${g.id} · ${g.message}`
      )
      if (g.fixHint) lines.push("  - " + g.fixHint)
    }
  }
  const bibliography = citationMarkdown(bundle)
  if (bibliography) lines.push("", bibliography)
  return lines.join("\n")
}

export { applyAcceptedDiffs, applyScopedRewrite } from "@/lib/polish-edits"

export function emptyWritingSession(): WritingSession {
  return { version: 1, current: null, history: [], comments: [] }
}

export function isWritingBundle(value: unknown): value is WritingBundle {
  return Boolean(
    value &&
    typeof value === "object" &&
    (value as WritingBundle).version === 1 &&
    typeof (value as WritingBundle).content === "string" &&
    typeof (value as WritingBundle).mode === "string" &&
    !Array.isArray((value as { history?: unknown }).history)
  )
}

export function isWritingSession(value: unknown): value is WritingSession {
  if (!value || typeof value !== "object") return false
  const v = value as WritingSession & { comments?: unknown }
  return (
    v.version === 1 &&
    Array.isArray(v.history) &&
    Array.isArray(v.comments) &&
    !(
      "checklist" in v &&
      Array.isArray((v as { checklist?: unknown }).checklist)
    )
  )
}

/** Accept legacy WritingBundle or WritingSession from archives. */
export function normalizeWritingSession(raw: unknown): WritingSession {
  if (!raw) return emptyWritingSession()
  if (isWritingSession(raw)) {
    return {
      version: 1,
      current: raw.current || null,
      history: Array.isArray(raw.history)
        ? raw.history.slice(0, WRITING_HISTORY_MAX)
        : [],
      comments: Array.isArray(raw.comments) ? raw.comments : []
    }
  }
  if (isWritingBundle(raw)) {
    return {
      version: 1,
      current: raw,
      history: [],
      comments: []
    }
  }
  return emptyWritingSession()
}

export function pushWritingSnapshot(
  session: WritingSession,
  bundle: WritingBundle,
  label?: string
): WritingSession {
  const snap: WritingVersion = {
    id: `wv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    label: label?.trim() || defaultVersionLabel(bundle),
    createdAt: new Date().toISOString(),
    bundle: { ...bundle }
  }
  return {
    ...session,
    current: bundle,
    history: [snap, ...session.history].slice(0, WRITING_HISTORY_MAX)
  }
}

function defaultVersionLabel(bundle: WritingBundle): string {
  const stamp = new Date().toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  })
  return `${bundle.mode} · ${stamp}`
}

/** Parse pasted review comments (numbered / bulleted / blank-line separated). */
export function parseReviewComments(raw: string): ReviewCommentItem[] {
  const text = String(raw || "").trim()
  if (!text) return []
  const chunks = text
    .split(/\n(?=\s*(?:\d+[\.\)]\s+|[-*•]\s+|R\d+[:\.]?\s+))/g)
    .map(s => s.trim())
    .filter(Boolean)
  const items = (chunks.length > 1 ? chunks : text.split(/\n\s*\n/)).map(
    (chunk, i) => {
      const cleaned = chunk
        .replace(/^\s*(?:\d+[\.\)]\s+|[-*•]\s+|R\d+[:\.]?\s+)/i, "")
        .trim()
      return {
        id: `R${i + 1}`,
        text: cleaned || chunk.trim(),
        status: "pending" as const
      }
    }
  )
  return items.filter(c => c.text).slice(0, 30)
}
