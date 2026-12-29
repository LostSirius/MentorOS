/** Runtime Review types — aligned with docs/distill/schemas/handoff.ts */

import type { ExperimentRecord } from "@/lib/experiment-types"
import {
  citationMarkdown,
  normalizeCitationSources
} from "@/lib/research-citations"
import { literalBlock } from "@/lib/research-markdown"
import { reviewEvidence, reviewScope } from "@/lib/review-evidence"
import {
  readReviewFindings,
  reviewSeverity,
  REVIEW_DIMENSIONS
} from "@/lib/review-findings"
import type { WritingBundle } from "@/lib/writing-types"

import type {
  GateResult,
  Locale as ReviewLocale,
  ChecklistSeverity,
  ReadinessLight,
  ReviewChecklistItem,
  ReviewDimension,
  ReviewReport,
  ReviewSession
} from "@/lib/research-contracts"
export type {
  GateResult,
  GateSeverity,
  Locale as ReviewLocale,
  ChecklistSeverity,
  DecisionTendency,
  ReadinessLight,
  ReviewDimension,
  ReviewDimensionScores,
  RejectReason,
  ScientificFeedbackOutline,
  ReviewPerspective,
  ReviewChecklistItem,
  ResponseOutlineItem,
  ReviewReport,
  ReviewSession
} from "@/lib/research-contracts"
export { REVIEW_DIMENSIONS }

export const REVIEW_HISTORY_MAX = 8

export const CHECKLIST_SEVERITIES: ChecklistSeverity[] = [
  "CRITICAL",
  "MAJOR",
  "MINOR",
  "INFO"
]

export function emptyReviewSession(): ReviewSession {
  return { version: 1, current: null, history: [] }
}

export function computeReadiness(
  checklist: ReviewChecklistItem[],
  gates: GateResult[] = []
): ReadinessLight {
  const levels = checklist.map(c => reviewSeverity(c?.severity))
  if (
    !levels.length ||
    levels.includes(undefined) ||
    levels.includes("CRITICAL") ||
    gates.some(g => g.severity === "BLOCK")
  )
    return "red"
  if (levels.includes("MAJOR") || gates.some(g => g.severity === "WARN"))
    return "yellow"
  return "green"
}

type ReviewInput = Omit<ReviewReport, "gates"> & { gates?: GateResult[] }

export function buildReviewGates(report: ReviewInput): GateResult[] {
  const zh = report.locale === "zh"
  const checklist = report.checklist || []
  // Carry evidence and other external gates across edits and v1 hydration.
  // Only the author-confirmation gate may clear on editing a response.
  const gates = new Map<string, GateResult>()
  for (const g of Array.isArray(report.gates) ? report.gates : []) {
    if (
      g?.id !== "hitl-response" &&
      g?.severity !== "CLEAR" &&
      typeof g?.message === "string" &&
      (g?.severity === "BLOCK" ||
        g?.severity === "WARN" ||
        g?.severity === "INFO")
    )
      gates.set(g.id, g)
  }
  const add = (
    id: string,
    severity: GateResult["severity"],
    message: string,
    fixHint?: string
  ) => {
    if (gates.get(id)?.severity !== "BLOCK")
      gates.set(id, { id, severity, message, fixHint })
  }
  if (!report.manuscriptId)
    add(
      "review-stale",
      "BLOCK",
      zh
        ? "旧报告无法确定稿件版本，请重新审稿。"
        : "This older report has no manuscript version. Run a new review."
    )
  if (
    !checklist.length ||
    checklist.some(row => !row?.detail?.trim() || !reviewSeverity(row.severity))
  )
    add(
      "g6-empty",
      "BLOCK",
      zh
        ? "审查清单为空或无效，请重新审稿。"
        : "Empty or invalid checklist. Run the review again."
    )
  const critical = checklist.filter(
    c => reviewSeverity(c.severity) === "CRITICAL"
  )
  const major = checklist.filter(c => reviewSeverity(c.severity) === "MAJOR")
  if (critical.length)
    add(
      "g6-critical",
      "BLOCK",
      zh
        ? `有 ${critical.length} 条 CRITICAL 问题，暂不可投稿。`
        : `${critical.length} CRITICAL issue(s) block submission.`,
      zh
        ? "修订正文后重新审稿。确认返修计划不会解除阻断。"
        : "Revise and review again. Confirming an action does not resolve the issue."
    )
  if (major.length)
    add(
      "g6-major",
      "WARN",
      zh
        ? `有 ${major.length} 条 MAJOR 问题需要处理。`
        : `${major.length} MAJOR issue(s) need attention.`
    )

  const { coverage } = report
  if (
    !coverage ||
    coverage.truncated ||
    coverage.reviewed !== coverage.total ||
    !(coverage.reviewed > 0)
  )
    add(
      "g6-coverage",
      "BLOCK",
      zh
        ? "文稿可能被截断或审查范围未知，无法确认全文就绪。"
        : "Partial or unknown coverage. The full manuscript has not been reviewed.",
      zh
        ? "请核对提取的内容并另行审查遗漏部分。"
        : "Check the extracted text and review the omitted sections."
    )
  const missingQuotes = checklist.filter(c => !c.quote).map(c => c.id)
  if (missingQuotes.length)
    add(
      "g6-quote",
      "BLOCK",
      (zh
        ? "无法在送审正文中定位原文的意见 "
        : "Findings without a matching manuscript quote ") +
        missingQuotes.join(", ")
    )
  const missingFixes = critical.filter(c => !c.suggestion).map(c => c.id)
  if (missingFixes.length)
    add(
      "g6-fix",
      "WARN",
      (zh
        ? "以下严重问题缺少修改建议 "
        : "CRITICAL items without a suggested fix ") + missingFixes.join(", ")
    )
  const missingScores = REVIEW_DIMENSIONS.filter(
    dim => report.dimensionScores?.[dim] == null
  ).map(dim => dimensionName(dim, zh))
  if (missingScores.length)
    add(
      "g6-scores",
      "WARN",
      zh
        ? `${missingScores.join("、")}尚未评分，请人工核查。`
        : `Please review the unscored dimensions (${missingScores.join(", ")}).`
    )
  const reviewers = [
    ...new Set(
      (report.perspectives || []).map(p => p.name.trim().toLowerCase())
    )
  ]
  const advocates = reviewers.filter(name =>
    /devil['’]s advocate|反方|魔鬼代言人/.test(name)
  )
  if (reviewers.length - advocates.length < 2 || !advocates.length)
    add(
      "g6-perspectives",
      "WARN",
      zh
        ? "请补充至少两个不同的评审视角，并检查反方意见。"
        : "Missing two distinct perspectives or the Devil's Advocate."
    )
  if (report.overall == null || !report.decisionTendency)
    add(
      "g6-summary",
      "WARN",
      zh
        ? "总分或倾向缺失，或给分与严重问题冲突。"
        : "Overall score or tendency missing, or the score conflicts with serious findings."
    )

  const pending = (report.responseOutline || []).filter(
    r => !r.confirmed || !r.action.trim()
  )
  if (pending.length)
    add(
      "hitl-response",
      "WARN",
      zh
        ? `返修提纲尚有 ${pending.length} 条待确认。`
        : `${pending.length} response item(s) await confirmation.`,
      zh
        ? "请在返修提纲中核对行动并勾选必改项。"
        : "Check each planned action and select must-fix items."
    )
  if (!gates.size)
    add(
      "clear",
      "CLEAR",
      zh
        ? "本次文本核查未发现阻断项，投稿仍需人工确认。"
        : "Text checks passed. Submission still requires human approval."
    )
  return [...gates.values()]
}

export function refreshReview(report: ReviewInput): ReviewReport {
  const gates = buildReviewGates(report)
  return {
    ...report,
    gates,
    readiness: computeReadiness(report.checklist, gates)
  }
}

export function reviewForManuscript(
  report: ReviewReport,
  manuscript: string,
  writing?: WritingBundle | null,
  experiment?: ExperimentRecord | null,
  inputTruncated?: boolean
): ReviewReport {
  const text = manuscript.trim()
  // Fast path for typing in an already changed manuscript. A prefix match
  // alone never validates a report, even on older archives.
  const evidence =
    report.manuscriptId &&
    report.coverage?.total === text.length &&
    text.startsWith(report.manuscriptExcerpt || "") &&
    (!inputTruncated || report.coverage.truncated)
      ? reviewEvidence(text, report.locale, writing, experiment)
      : null
  if (!evidence || report.manuscriptId !== evidence.manuscriptId) {
    return refreshReview({
      ...report,
      gates: [
        ...(report.gates || []),
        {
          id: "review-stale",
          severity: "BLOCK",
          message:
            report.locale === "zh"
              ? "这份评审与当前稿件或证据不匹配，请重新审稿。"
              : "The manuscript or its evidence has changed. Review the current version."
        }
      ]
    })
  }
  const { visible, coverage } = reviewScope(text, report.coverage?.truncated)
  return refreshReview({
    ...report,
    sources: evidence.sources,
    coverage,
    checklist: report.checklist.map(row =>
      row.quote && !visible.includes(row.quote)
        ? { ...row, quote: undefined }
        : row
    ),
    gates: [
      ...(report.gates || []).filter(g => g.id !== "review-stale"),
      ...evidence.gates
    ]
  })
}

/** Accept earlier v1 archives without trusting persisted lights or inventing scores. */
export function emptyReviewReport(
  locale: ReviewLocale = "en",
  partial: Partial<ReviewReport> = {}
): ReviewReport {
  const { findings, invalid } = readReviewFindings(partial)
  const gates = Array.isArray(partial.gates) ? [...partial.gates] : []
  if (invalid)
    gates.push({
      id: "g6-invalid",
      severity: "BLOCK",
      message:
        locale === "zh"
          ? "存档中的审稿清单有误，请重新审稿。"
          : "Invalid archived checklist. Run a new review."
    })
  return refreshReview({
    ...findings,
    version: 1,
    gates,
    manuscriptExcerpt: partial.manuscriptExcerpt,
    manuscriptId: partial.manuscriptId,
    coverage: partial.coverage,
    sources: normalizeCitationSources(partial.sources),
    locale: partial.locale || locale,
    createdAt: partial.createdAt || new Date().toISOString()
  })
}

export function severityCounts(
  checklist: ReviewChecklistItem[]
): Record<ChecklistSeverity, number> {
  const counts: Record<ChecklistSeverity, number> = {
    CRITICAL: 0,
    MAJOR: 0,
    MINOR: 0,
    INFO: 0
  }
  for (const c of checklist) counts[c.severity] = (counts[c.severity] || 0) + 1
  return counts
}

const reviewDimensions: Record<ReviewDimension, [string, string]> = {
  macro_logic: ["论证逻辑", "logic"],
  writing_detail: ["写作细节", "writing details"],
  grammar: ["语法", "grammar"],
  latex_format: ["LaTeX 格式", "LaTeX formatting"],
  figure_quality: ["图表质量", "figure quality"]
}
function dimensionName(key: string, zh: boolean) {
  return Object.hasOwn(reviewDimensions, key)
    ? reviewDimensions[key as ReviewDimension][zh ? 0 : 1]
    : key
}

export function reviewToMarkdown(input: ReviewReport): string {
  const report = refreshReview(input)
  const zh = report.locale === "zh"
  const { coverage, sources, feedbackOutline, rankedWeaknesses } = report
  const unscored = zh ? "未评分" : "Unscored"
  const readiness = {
    red: "存在阻断项",
    yellow: "待核对",
    green: "检查通过，待作者确认"
  }
  const decisions = {
    accept: "建议接收",
    reject: "建议拒稿",
    borderline: "待讨论"
  }
  const tendency = report.decisionTendency
  const decision = tendency ? (zh ? decisions[tendency] : tendency) : "—"
  const lines = [
    `# ${zh ? "审稿" : "Review"} · ${decision} · ${report.overall ?? unscored}`,
    "",
    `- ${zh ? "检查结果" : "Readiness"} · ${zh && report.readiness ? readiness[report.readiness] : report.readiness}`,
    `- ${zh ? "创建时间" : "Created"} · ${report.createdAt}`,
    `- ${zh ? "稿件版本" : "Manuscript version"} · ${report.manuscriptId || "—"}`
  ]
  if (coverage)
    lines.push(
      `- ${zh ? "送审文本范围" : "Text submitted for review"} · ${coverage.reviewed} / ${coverage.total}`
    )
  lines.push("", zh ? "## 投稿核查" : "## Gates", "")
  for (const g of report.gates) {
    lines.push(`- **${g.severity}** ${g.message}`)
    if (g.fixHint) lines.push(`  - ${g.fixHint}`)
  }

  lines.push("", zh ? "## 五维评分" : "## Dimension scores", "")
  for (const dim of REVIEW_DIMENSIONS) {
    const n = report.dimensionScores?.[dim]
    lines.push(
      `- ${dimensionName(dim, zh)} · ${n == null ? unscored : n + "/10"}`
    )
  }
  lines.push("", zh ? "## 审查清单" : "## Checklist", "")
  for (const c of report.checklist) {
    lines.push(
      `- **${c.severity}** ${c.id}${c.dimension ? " " + dimensionName(c.dimension, zh) : ""} · ${c.detail}`
    )
    if (c.quote) lines.push("", literalBlock(c.quote), "")
    if (c.suggestion)
      lines.push(`  - ${zh ? "建议" : "Suggestion"} · ${c.suggestion}`)
  }

  const list = (heading: string, entries?: string[]) => {
    if (entries?.length)
      lines.push("", heading, "", ...entries.map(entry => "- " + entry))
  }
  list(zh ? "## 主要弱点" : "## Ranked weaknesses", rankedWeaknesses)
  if (feedbackOutline) {
    lines.push("", zh ? "## 科学反馈提纲" : "## Scientific feedback outline")
    list(
      zh ? "### 1. 意义与新颖性" : "### 1. Significance and novelty",
      feedbackOutline.significanceNovelty
    )
    list(
      zh ? "### 2. 支持接收的理由" : "### 2. Reasons for acceptance",
      feedbackOutline.acceptReasons
    )
    lines.push(
      "",
      zh ? "### 3. 支持拒稿的理由" : "### 3. Reasons for rejection",
      ""
    )
    for (const reason of feedbackOutline.rejectReasons) {
      lines.push(
        `- **${reason.title}**`,
        ...reason.details.map(d => "  - " + d)
      )
    }
    list(
      zh ? "### 4. 改进建议" : "### 4. Suggestions for improvement",
      feedbackOutline.suggestions
    )
  }

  lines.push("", zh ? "## 评审视角" : "## Perspectives")
  for (const p of report.perspectives) {
    lines.push("", `### ${p.name}`)
    list(zh ? "#### 优点" : "#### Strengths", p.strengths)
    list(zh ? "#### 弱点" : "#### Weaknesses", p.weaknesses)
    list(zh ? "#### 问题" : "#### Questions", p.questions)
  }
  if (report.responseOutline?.length) {
    lines.push("", zh ? "## 返修提纲" : "## Response outline", "")
    for (const r of report.responseOutline)
      lines.push(
        `- [${r.confirmed ? "x" : " "}] ${r.reviewPointId} · ${r.stance} · ${r.action}`
      )
  }
  if (sources?.length)
    lines.push(
      "",
      citationMarkdown({
        content: sources.map(p => `[${p.id}]`).join(" "),
        sources,
        locale: report.locale
      })
    )
  lines.push(
    "",
    zh ? "评审提纲方法参考 " : "Feedback outline adapted from ",
    "[Liang et al. (2023)](https://doi.org/10.48550/arXiv.2310.01783)."
  )
  return lines.join("\n")
}

export function isReviewReport(value: unknown): value is ReviewReport {
  return Boolean(
    value &&
    typeof value === "object" &&
    (value as ReviewReport).version === 1 &&
    Array.isArray((value as ReviewReport).checklist)
  )
}

export function isReviewSession(value: unknown): value is ReviewSession {
  if (!value || typeof value !== "object") return false
  const v = value as ReviewSession & { comments?: unknown; checklist?: unknown }
  // Discriminate from WritingSession (which has comments[])
  if (Array.isArray(v.comments)) return false
  if (v.version !== 1) return false
  if (v.current && isReviewReport(v.current)) return true
  if (Array.isArray(v.history) && v.history.some(isReviewReport)) return true
  return (
    "current" in v && Array.isArray(v.history) && !Array.isArray(v.comments)
  )
}

export function normalizeReviewSession(raw: unknown): ReviewSession {
  if (!raw) return emptyReviewSession()
  if (isReviewSession(raw)) {
    const current = raw.current
      ? emptyReviewReport(raw.current.locale || "en", raw.current)
      : null
    const history = Array.isArray(raw.history)
      ? raw.history
          .filter(isReviewReport)
          .map(r => emptyReviewReport(r.locale || "en", r))
          .slice(0, REVIEW_HISTORY_MAX)
      : []
    return { version: 1, current, history }
  }
  if (isReviewReport(raw)) {
    const current = emptyReviewReport(raw.locale || "en", raw)
    return { version: 1, current, history: [] }
  }
  return emptyReviewSession()
}

export function pushReviewReport(
  session: ReviewSession,
  report: ReviewReport
): ReviewSession {
  const prev = session.current
  const history = prev
    ? [prev, ...session.history].slice(0, REVIEW_HISTORY_MAX)
    : session.history
  return { version: 1, current: report, history }
}

export function filterChecklist(
  items: ReviewChecklistItem[],
  severity: ChecklistSeverity | "ALL"
): ReviewChecklistItem[] {
  if (severity === "ALL") return items
  return items.filter(i => i.severity === severity)
}
