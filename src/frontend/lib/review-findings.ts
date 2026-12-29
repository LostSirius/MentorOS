import type {
  ChecklistSeverity,
  DecisionTendency,
  ResponseOutlineItem,
  ReviewChecklistItem,
  ReviewDimensionScores,
  ReviewPerspective,
  ScientificFeedbackOutline,
  ReviewDimension
} from "@/lib/research-contracts"

export const REVIEW_DIMENSIONS = [
  "macro_logic",
  "writing_detail",
  "grammar",
  "latex_format",
  "figure_quality"
] as const satisfies readonly ReviewDimension[]

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "")
const array = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
const meaningful = (value: string) =>
  /[\p{L}\p{N}]/u.test(value) &&
  !/^(?:n\/?a|undefined|null|tbd|待定)$/i.test(value)
const strings = (value: unknown) => array(value).map(text).filter(meaningful)

function score(value: unknown): number | undefined {
  const n =
    typeof value === "number"
      ? value
      : /^(?:10|[1-9])$/.test(text(value))
        ? Number(value)
        : NaN
  return Number.isInteger(n) && n >= 1 && n <= 10 ? n : undefined
}

export function reviewSeverity(value: unknown): ChecklistSeverity | undefined {
  switch (text(value).toUpperCase()) {
    case "BLOCK":
    case "CRITICAL":
      return "CRITICAL"
    case "WARN":
    case "MAJOR":
      return "MAJOR"
    case "MINOR":
      return "MINOR"
    case "INFO":
    case "CLEAR":
      return "INFO"
  }
}

function outline(value: unknown): ScientificFeedbackOutline | undefined {
  const source = object(value)
  const significanceNovelty = strings(source.significanceNovelty)
  const acceptReasons = strings(source.acceptReasons)
  const suggestions = strings(source.suggestions)
  const rejectReasons = array(source.rejectReasons).flatMap(raw => {
    const reason = object(raw)
    const title = text(raw) || text(reason.title) || text(reason.reason)
    return meaningful(title)
      ? [{ title, details: strings(reason.details) }]
      : []
  })
  if (
    significanceNovelty.length ||
    acceptReasons.length ||
    rejectReasons.length ||
    suggestions.length
  )
    return { significanceNovelty, acceptReasons, rejectReasons, suggestions }
}

/** Model output is never allowed to set author confirmations, source IDs,
 * gates or readiness. Archives keep existing confirmations and editable rows. */
export function readReviewFindings(
  data: Record<string, unknown>,
  visibleManuscript?: string
) {
  const generated = visibleManuscript !== undefined
  const checklist: ReviewChecklistItem[] = []
  const ids = new Set<string>()
  let invalid = false
  for (const [i, raw] of array(data.checklist).entries()) {
    const row = object(raw)
    const detail = text(row.detail) || text(row.message)
    const severity = reviewSeverity(row.severity)
    const original = text(row.id)
    let id = /^[\p{L}\p{N}_.-]{1,64}$/u.test(original)
      ? original
      : "C" + (i + 1)
    if (ids.has(id)) {
      invalid = true
      while (ids.has(id)) id += "-"
    }
    if (!severity || !meaningful(detail)) {
      invalid = true
      if (!severity || !detail) continue
    }
    ids.add(id)
    const quote = text(row.quote)
    const dimension = REVIEW_DIMENSIONS.find(dim => dim === text(row.dimension))
    checklist.push({
      id,
      severity,
      detail,
      dimension,
      quote:
        meaningful(quote) && (!generated || visibleManuscript.includes(quote))
          ? quote
          : undefined,
      suggestion: text(row.suggestion) || undefined
    })
  }

  const perspectives: ReviewPerspective[] = []
  for (const raw of array(data.perspectives)) {
    const row = object(raw)
    const name = text(row.name)
    const strengths = strings(row.strengths)
    const weaknesses = strings(row.weaknesses)
    const questions = strings(row.questions)
    if (
      meaningful(name) &&
      (strengths.length || weaknesses.length || questions.length)
    )
      perspectives.push({ name, strengths, weaknesses, questions })
  }

  const responses = new Map<string, ResponseOutlineItem>()
  for (const raw of array(data.responseOutline)) {
    const row = object(raw)
    const reviewPointId = text(row.reviewPointId) || text(row.id)
    const stance = row.stance
    const action = text(row.action)
    if (!reviewPointId || responses.has(reviewPointId)) continue
    if (
      generated &&
      (!ids.has(reviewPointId) ||
        !meaningful(action) ||
        (stance !== "agree" && stance !== "partial" && stance !== "disagree"))
    )
      continue
    responses.set(reviewPointId, {
      reviewPointId,
      action,
      stance: stance === "agree" || stance === "disagree" ? stance : "partial",
      confirmed: !generated && row.confirmed === true && Boolean(action)
    })
  }
  // Offer a traceable, unconfirmed row for an omitted serious issue. Do not
  // invent a response or assume that the author agrees.
  for (const { id, severity, suggestion } of checklist) {
    if ((severity === "CRITICAL" || severity === "MAJOR") && !responses.has(id))
      responses.set(id, {
        reviewPointId: id,
        stance: "partial",
        action: suggestion || "",
        confirmed: false
      })
  }

  const dimensionScores: ReviewDimensionScores = {}
  const scores = object(data.dimensionScores)
  for (const dim of REVIEW_DIMENSIONS) {
    const n = score(scores[dim])
    if (n !== undefined) dimensionScores[dim] = n
  }
  const tendency = text(data.decisionTendency).toLowerCase()
  const decisionTendency: DecisionTendency | undefined =
    tendency === "accept" || tendency === "reject" || tendency === "borderline"
      ? tendency
      : undefined
  const overall = score(data.overall)
  const inconsistent =
    generated &&
    overall !== undefined &&
    overall >= 9 &&
    (checklist.some(row => row.severity === "CRITICAL") ||
      checklist.filter(row => row.severity === "MAJOR").length > 2)
  return {
    invalid,
    findings: {
      checklist,
      perspectives,
      dimensionScores,
      decisionTendency,
      overall: inconsistent ? undefined : overall,
      responseOutline: [...responses.values()],
      rankedWeaknesses: strings(data.rankedWeaknesses),
      feedbackOutline: outline(data.feedbackOutline)
    }
  }
}
