import { measurementTokens } from "@/lib/experiment-types"
import type {
  ReviewCommentItem,
  ScopedReviseOptions,
  SemanticDiff,
  WritingBundle,
  WritingLocale
} from "@/lib/writing-types"

type Span = { start: number; text: string }
type Revision = Pick<
  WritingBundle,
  "polishBase" | "pendingSemanticDiffs" | "reviewResponses"
>

/** A manual target must be unique, including overlapping occurrences.
 * An explicit browser selection can disambiguate two identical sentences. */
export function polishRange(
  source: string,
  target?: string,
  start?: number
): Span | null {
  if (!target) return start === undefined ? { start: 0, text: source } : null
  if (!target.trim()) return null
  const offset = start ?? source.indexOf(target)
  if (
    (start !== undefined && !Number.isSafeInteger(start)) ||
    offset < 0 ||
    /^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/.test(target) ||
    !source.startsWith(target, offset) ||
    (start === undefined && source.indexOf(target, offset + 1) !== -1)
  )
    return null
  return { start: offset, text: target }
}

export function applyScopedRewrite(
  content: string,
  targetText: string | undefined,
  rewritten: string,
  start?: number
): string {
  const range = polishRange(content, targetText, start)
  if (!range) return content
  return (
    content.slice(0, range.start) +
    rewritten +
    content.slice(range.start + range.text.length)
  )
}

/** Every offset refers to the same immutable string. Never run replacement
 * patterns, re-search inserted text, or partially apply an invalid edit set. */
function render(source: string, diffs: SemanticDiff[]): string | null {
  const edits: (SemanticDiff & { start: number })[] = []
  for (const edit of diffs) {
    if (
      !edit?.before ||
      typeof edit.before !== "string" ||
      typeof edit.after !== "string"
    )
      return null
    const span = polishRange(source, edit.before, edit.start)
    if (!span) return null
    edits.push({ ...edit, start: span.start })
  }
  edits.sort((a, b) => a.start - b.start)
  let cursor = 0
  const parts: string[] = []
  for (const { start, before, after, accepted } of edits) {
    if (start < cursor) return null
    parts.push(source.slice(cursor, start), accepted === true ? after : before)
    cursor = start + before.length
  }
  return parts.join("") + source.slice(cursor)
}

export function applyAcceptedDiffs(
  content: string,
  diffs: SemanticDiff[]
): string {
  return render(content, diffs) ?? content
}

const text = (value: unknown): string =>
  typeof value === "string" ? value : ""

export function polishRisks(
  { before, after, start }: Pick<SemanticDiff, "before" | "after" | "start">,
  source?: string
) {
  // A suggestion can change just the sign of a measurement, the percent
  // symbol, or a few characters inside a citation. Inspect its neighbors.
  const left =
    source && start !== undefined
      ? source.slice(Math.max(0, start - 160), start)
      : ""
  const end = (start ?? 0) + before.length
  const right =
    source && start !== undefined ? source.slice(end, end + 160) : ""
  const original = left + before + right
  const proposed = left + after + right
  const references = (s: string) =>
    s.match(
      /\[[^\][\n]{0,100}(?:\d|@)[^\][\n]{0,100}\]|\\(?:[pt]?cite\w*|ref)\{[^}\n]+\}|https?:\/\/[^\s<>]+|\b10\.\d{4,9}\/\S+|\([^()\n]{1,70}\b(?:19|20)\d\d[a-z]?\)/gi
    ) || []
  return {
    numbers:
      measurementTokens(original).join("|") !==
      measurementTokens(proposed).join("|"),
    citations:
      references(original).join("\n") !== references(proposed).join("\n")
  }
}

function responses(
  seed: ReviewCommentItem[],
  raw: unknown
): ReviewCommentItem[] {
  const rows = Array.isArray(raw) ? raw : []
  return seed.map(({ id, text: original, stance, action }) => {
    const matches = rows.filter(r => r?.id === id)
    const row = matches.length === 1 ? matches[0] : null
    const proposed = row?.stance
    return {
      id,
      text: original,
      status: "pending",
      stance:
        stance ??
        (proposed === "agree" ||
        proposed === "partial" ||
        proposed === "disagree"
          ? proposed
          : undefined),
      action: action || text(row?.action).trim() || undefined
    }
  })
}

type Options = {
  scoped?: ScopedReviseOptions
  comments?: ReviewCommentItem[]
  locale: WritingLocale
}

/**
 * Both the model response and the API boundary are untrusted. A list of edits
 * is usable only when it reproduces the entire proposed change. Otherwise the
 * author sees the complete span as one decision, including unreported changes.
 */
export function polishProposal(
  source: string,
  raw: Record<string, unknown>,
  { scoped, comments = [], locale }: Options
): Revision | null {
  const range = polishRange(source, scoped?.targetText, scoped?.targetStart)
  if (!range || !source.trim()) return null
  const before = range.text
  const full = text(raw.content) || text(raw.prose)
  const rewritten = scoped && (text(raw.rewrittenSpan) || text(raw.rewritten))
  let after = rewritten || full
  if (scoped?.targetText) {
    const left = source.slice(0, range.start)
    const right = source.slice(range.start + before.length)
    if (rewritten) {
      // A whole document returned in the span field must never be inserted
      // into itself. Reject inconsistent full/span pairs too.
      if (
        (full && full !== left + rewritten + right) ||
        ((left || right) &&
          rewritten.startsWith(left) &&
          rewritten.endsWith(right) &&
          rewritten.length >= left.length + right.length)
      )
        return null
    } else if (full) {
      if (
        !full.startsWith(left) ||
        !full.endsWith(right) ||
        full.length < left.length + right.length
      )
        return null
      after = full.slice(left.length, full.length - right.length)
    }
  }
  if (
    after &&
    (!after.trim() ||
      /^(?:\(Placeholder outline\)|（占位大纲）)/i.test(after.trim()))
  )
    return null

  const rows = raw.pendingSemanticDiffs ?? raw.semanticDiffs ?? raw.diffs
  const diffs: SemanticDiff[] = []
  if (Array.isArray(rows) && rows.length <= 30) {
    for (const row of rows) {
      const from = text(row?.before)
      if (!from || typeof row.after !== "string" || from === row.after) continue
      const located = polishRange(before, from)
      if (!located) continue
      diffs.push({
        start: range.start + located.start,
        before: from,
        after: row.after,
        reason:
          text(row.reason).trim() ||
          (locale === "zh" ? "请核对原意。" : "Check the intended meaning."),
        commentId: comments.find(c => c.id === row.commentId)?.id
      })
    }
  }
  const complete =
    Array.isArray(rows) && rows.length === diffs.length
      ? render(
          source,
          diffs.map(d => ({ ...d, accepted: true }))
        )
      : null
  const candidate = after
    ? applyScopedRewrite(source, before, after, range.start)
    : null
  if (!candidate && !complete?.trim()) return null
  if (!candidate && !diffs.length) return null

  let pendingSemanticDiffs = diffs
  if (candidate === source) pendingSemanticDiffs = []
  else if (candidate && complete !== candidate) {
    pendingSemanticDiffs = [
      {
        start: range.start,
        before,
        after,
        reason:
          locale === "zh"
            ? "模型未准确列出每处修改，请核对完整建议。"
            : "The change list was incomplete. Compare the entire proposal."
      }
    ]
  }
  if (
    scoped?.preserveClaims &&
    pendingSemanticDiffs.some(diff => {
      const risk = polishRisks(diff, source)
      return risk.citations || risk.numbers
    })
  )
    return null
  return {
    polishBase: source,
    pendingSemanticDiffs,
    reviewResponses: responses(comments, raw.reviewResponses ?? raw.responses)
  }
}

/** Old archives can already contain a model rewrite. If the source cannot
 * be proved, their changes remain readable but cannot be applied again. */
export function canReviewEdits(draft: WritingBundle): boolean {
  const diffs = draft.pendingSemanticDiffs
  return (
    typeof draft.polishBase === "string" &&
    Array.isArray(diffs) &&
    render(draft.polishBase, diffs) === draft.content
  )
}

/** A decision can be withdrawn (undefined) in any order, including after
 * reloading the archive. A single accepted edit cannot resolve a whole batch. */
export function decidePolishEdit(
  draft: WritingBundle,
  index: number,
  accepted: boolean | undefined
): WritingBundle | null {
  if (!canReviewEdits(draft) || !draft.pendingSemanticDiffs?.[index])
    return null
  const diffs = draft.pendingSemanticDiffs.map((d, i) =>
    i === index ? { ...d, accepted } : d
  )
  const content = render(draft.polishBase!, diffs)
  if (!content?.trim()) return null
  const reviewResponses = draft.reviewResponses?.map(
    (response): ReviewCommentItem => {
      const linked = diffs.filter(d => d.commentId === response.id)
      if (!linked.length) return response
      const status = linked.every(d => d.accepted === true)
        ? "applied"
        : linked.every(d => d.accepted === false)
          ? "skipped"
          : "pending"
      return { ...response, status }
    }
  )
  return { ...draft, content, pendingSemanticDiffs: diffs, reviewResponses }
}

/** A direct author edit supersedes the previous proposal. History still
 * contains the original and the proposal, available for explicit restore. */
export function editDraft(
  draft: WritingBundle,
  content: string
): WritingBundle {
  if (content === draft.content) return draft
  return {
    ...draft,
    content,
    polishBase: undefined,
    pendingSemanticDiffs: [],
    reviewResponses: []
  }
}
