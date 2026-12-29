import { TEXT_LIMITS, textPrefix } from "@/lib/research-limits"
import type {
  IdeaPaperType,
  IdeaScores,
  IdeaCard
} from "@/lib/research-contracts"
export type {
  GateResult,
  GateSeverity,
  Locale as IdeaLocale,
  ResearchQuestion,
  IdeaPaperType,
  IdeaVerdict,
  DimensionScore,
  IdeaScores,
  FatalFlaw,
  IdeaCard
} from "@/lib/research-contracts"

/** Phase A candidate — no final verdict */
export type IdeaCandidate = {
  id: string
  title: string
  oneLiner: string
  paperType: IdeaPaperType
  inspiration?: string
  /** Full proposal / imported document body for evaluation */
  notes?: string
  source?: "brainstorm" | "text" | "document" | "literature"
}

/** Build a candidate from pasted text or extracted document. */
export function buildCandidateFromText(
  text: string,
  opts?: {
    sourceName?: string
    source?: IdeaCandidate["source"]
    paperType?: IdeaPaperType
    id?: string
  }
): IdeaCandidate | null {
  const body = String(text || "").trim()
  if (!body) return null

  const lines = body
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)

  // Prefer a Markdown/heading-like first line as title
  let title = lines[0] || body.slice(0, 72)
  title = title
    .replace(/^#{1,6}\s+/, "")
    .replace(/^\*\*(.+)\*\*$/, "$1")
    .replace(/^["「『]|["」』]$/g, "")
    .trim()
  if (title.length > 96) title = `${title.slice(0, 93)}…`

  const oneLiner =
    lines.length > 1
      ? lines.slice(1, 4).join(" ").slice(0, 320)
      : body.slice(0, 320)

  return {
    id: opts?.id || `I${Date.now().toString(36)}`,
    title: title || "Imported idea",
    oneLiner: oneLiner || title,
    paperType: opts?.paperType || "other",
    inspiration: opts?.sourceName || opts?.source || "user import",
    notes: textPrefix(body, TEXT_LIMITS.proposal),
    source: opts?.source || "text"
  }
}

/** Keep original cards available for comparison when combining two or three directions. */
export function mergeIdeaCandidates(
  rows: IdeaCandidate[]
): IdeaCandidate | null {
  if (
    rows.length < 2 ||
    rows.length > 3 ||
    new Set(rows.map(c => c.id)).size !== rows.length
  ) {
    return null
  }
  return {
    id: `M${Date.now().toString(36)}`,
    title: rows.map(c => c.title.trim()).join(" + "),
    oneLiner: rows.map(c => c.oneLiner.trim()).join(" / "),
    paperType: rows.every(c => c.paperType === rows[0].paperType)
      ? rows[0].paperType
      : "other",
    inspiration: rows.map(c => c.id).join(" + "),
    notes: rows
      .map(c => [c.title, c.oneLiner, c.notes].filter(Boolean).join("\n"))
      .join("\n\n")
      .slice(0, 24000),
    source: "text"
  }
}

export type IdeaCapability = {
  hoursPerWeek?: number
  compute?: string
  deadlineWeeks?: number
  notes?: string
}

export const PAPER_TYPES: IdeaPaperType[] = [
  "novel_problem",
  "novel_method",
  "new_setting",
  "other"
]

export const SCORE_KEYS: (keyof IdeaScores)[] = [
  "higher",
  "faster",
  "stronger",
  "cheaper",
  "broader"
]

export function emptyScores(rationale = ""): IdeaScores {
  return {
    higher: { score: 3, rationale },
    faster: { score: 3, rationale },
    stronger: { score: 3, rationale },
    cheaper: { score: 3, rationale },
    broader: { score: 3, rationale }
  }
}

/** Reject empty answers and known placeholders from older archived evaluations. */
export function hasIdeaContent(value: unknown): value is string {
  if (typeof value !== "string") return false
  const text = value.trim()
  return (
    /[\p{L}\p{N}]/u.test(text) &&
    !/^(?:tbd|todo|n\/?a|null|undefined|待补充|待验证|待定|\[object Object\]|(?:H|RQ)\d+\s*[:：]?)$/i.test(
      text
    ) &&
    !/^(?:Evaluation incomplete[;,]|No mechanism rationale returned|评估未完成，分数为占位|模型未给出机制理由)/i.test(
      text
    ) &&
    !/^(?:Under a comparable setting, does the proposed approach significantly improve the primary metric|在可比设定下，相对强基线，所提方法能否显著改进核心指标|H1: Relative to a named strong baseline, the primary metric|H1：相对指定强基线，主指标将出现可复现的显著提升)/i.test(
      text
    )
  )
}

export function hasCompleteIdeaEvaluation(
  card: IdeaCard | null | undefined
): card is IdeaCard {
  return Boolean(
    card &&
    hasIdeaContent(card.title) &&
    hasIdeaContent(card.oneLiner) &&
    Array.isArray(card.researchQuestions) &&
    card.researchQuestions.length &&
    card.researchQuestions.every(q => hasIdeaContent(q?.text)) &&
    Array.isArray(card.hypotheses) &&
    card.hypotheses.length &&
    card.hypotheses.every(hasIdeaContent) &&
    SCORE_KEYS.every(key => {
      const dimension = card.scores?.[key]
      return (
        Number.isInteger(dimension?.score) &&
        dimension.score >= 1 &&
        dimension.score <= 5 &&
        hasIdeaContent(dimension.rationale)
      )
    }) &&
    Array.isArray(card.fatalFlaws) &&
    card.fatalFlaws.every(
      f =>
        (f?.severity === "FATAL" || f?.severity === "MAJOR") &&
        hasIdeaContent(f.detail)
    ) &&
    Array.isArray(card.gates) &&
    card.gates.every(g =>
      ["BLOCK", "WARN", "INFO", "CLEAR"].includes(g?.severity)
    ) &&
    ["strong_accept", "accept_with_revisions", "reject_and_pivot"].includes(
      card.verdict
    )
  )
}

export function canAdvanceToExperiment(
  card: IdeaCard | null | undefined,
  force = false
): boolean {
  if (!hasCompleteIdeaEvaluation(card)) return false
  // A proposed remedy is not evidence it was applied. A user may acknowledge
  // this specific risk, but cannot override missing data or other BLOCKs.
  const risk =
    card.fatalFlaws.some(f => f.severity === "FATAL") ||
    card.verdict === "reject_and_pivot"
  if (risk && !force) return false
  return card.gates.every(
    g =>
      g.severity !== "BLOCK" ||
      (force &&
        risk &&
        ["fatal-unmitigated", "too-many-fatals", "pivot"].includes(g.id))
  )
}

export function isIdeaConfirmed(card: IdeaCard | null | undefined): boolean {
  const handoff = card?.handoff
  return Boolean(
    handoff &&
    typeof handoff.confirmedAt === "string" &&
    Number.isFinite(Date.parse(handoff.confirmedAt)) &&
    typeof handoff.forced === "boolean" &&
    canAdvanceToExperiment(card, handoff.forced)
  )
}

/** Retain the previous evaluation for inspection without carrying its approval forward. */
export function markIdeaLiteratureStale(card: IdeaCard): IdeaCard {
  const gates = Array.isArray(card.gates) ? card.gates : []
  if (
    !card.handoff &&
    gates.some(g => g.id === "stale-literature" && g.severity === "BLOCK")
  ) {
    return card
  }
  return {
    ...card,
    handoff: undefined,
    gates: [
      ...gates.filter(
        g => g.id !== "stale-literature" && g.severity !== "CLEAR"
      ),
      {
        id: "stale-literature",
        severity: "BLOCK",
        message:
          card.locale === "zh"
            ? "文献已更新，旧评估仅供参考。请基于最新研究问题重新评估。"
            : "Literature changed. Review the updated questions and re-evaluate this candidate before handoff."
      }
    ]
  }
}

export function ideaCardToMarkdown(card: IdeaCard): string {
  const lines = [
    `# IdeaCard · ${card.title || "Untitled"}`,
    "",
    `- One-liner: ${card.oneLiner || ""}`,
    `- Paper type: ${card.paperType}`,
    `- Verdict: ${card.verdict}`,
    `- Locale: ${card.locale}`,
    `- Created: ${card.createdAt}`,
    isIdeaConfirmed(card)
      ? `- Handoff: ${card.handoff?.forced ? "override" : "confirmed"} (${card.handoff?.confirmedAt})`
      : "- Handoff: pending",
    ...(card.sourceLiteratureId
      ? [`- Source literature: ${card.sourceLiteratureId}`]
      : []),
    ""
  ]
  if (card.researchQuestions?.length) {
    lines.push("## Research questions", "")
    for (const rq of card.researchQuestions) {
      lines.push(`- [${rq.id}] ${rq.text}${rq.locked ? " _(locked)_" : ""}`)
    }
    lines.push("")
  }
  if (card.hypotheses?.length) {
    lines.push("## Hypotheses", "")
    for (const h of card.hypotheses) lines.push(`- ${h}`)
    lines.push("")
  }
  if (card.scores) {
    lines.push("## Scores (5D)", "")
    for (const [k, v] of Object.entries(card.scores)) {
      lines.push(`- **${k}**: ${v.score}/5 — ${v.rationale || ""}`)
    }
    lines.push("")
  }
  if (card.fatalFlaws?.length) {
    lines.push("## Fatal flaws", "")
    for (const f of card.fatalFlaws) {
      lines.push(
        `- **${f.severity}** [${f.id}] ${f.detail}${f.mitigation ? ` → suggested mitigation: ${f.mitigation}` : ""}`
      )
    }
    lines.push("")
  }
  if (card.capabilityFit) {
    lines.push("## Capability fit", "", card.capabilityFit, "")
  }
  if (card.venueSuggestion) {
    lines.push(`## Venue`, "", card.venueSuggestion, "")
  }
  if (card.revisionAdvice?.length) {
    lines.push("## Revision advice", "")
    for (const a of card.revisionAdvice) lines.push(`- ${a}`)
    lines.push("")
  }
  if (card.gates?.length) {
    lines.push("## Gates", "")
    for (const g of card.gates) {
      lines.push(
        `- **${g.severity}** [${g.id}] ${g.message}${g.fixHint ? ` — ${g.fixHint}` : ""}`
      )
    }
    lines.push("")
  }
  return lines.join("\n")
}

export function ideaWorkspaceToMarkdown(opts: {
  ideaCard: IdeaCard | null
  ideaCandidates: IdeaCandidate[]
}): string {
  const parts: string[] = ["# Idea workspace", ""]
  if (opts.ideaCard) {
    parts.push(ideaCardToMarkdown(opts.ideaCard), "")
  } else {
    parts.push("_No confirmed IdeaCard yet._", "")
  }
  if (opts.ideaCandidates.length) {
    parts.push("## Candidates", "")
    for (const c of opts.ideaCandidates) {
      parts.push(
        `### ${c.title || c.id}`,
        "",
        `- One-liner: ${c.oneLiner || ""}`,
        `- Type: ${c.paperType}`,
        `- Source: ${c.source || "n/a"}`,
        ""
      )
      if (c.inspiration) parts.push(`- Inspiration: ${c.inspiration}`)
      if (c.notes?.trim()) {
        parts.push("", "```", c.notes.trim().slice(0, 8000), "```", "")
      }
    }
  }
  return parts.join("\n")
}
