import { v5 as uuidv5 } from "uuid"
import {
  experimentSources,
  hasAttachedResults,
  hasResultText,
  resultBody,
  type ExperimentRecord
} from "@/lib/experiment-types"
import {
  auditCitations,
  normalizeCitationSources
} from "@/lib/research-citations"
import type { Locale } from "@/lib/research-contracts"
import { buildWritingGates, type WritingBundle } from "@/lib/writing-types"

export const REVIEW_TEXT_LIMIT = 28000

/** Keep the model's input and the range used for quote checks identical. */
export function reviewScope(manuscript: string, fileTruncated = false) {
  const text = manuscript.trim()
  const visible = text
    .slice(0, REVIEW_TEXT_LIMIT)
    .replace(/[\uD800-\uDBFF]$/, "")
  return {
    visible,
    coverage: {
      total: text.length,
      reviewed: visible.length,
      truncated: fileTruncated || visible.length < text.length
    }
  }
}

/**
 * The caller passes experimentForHandoff's output. An unrelated upload cannot
 * inherit the open draft's [P1] or log:1. Send the model only matched excerpts.
 */
export function reviewEvidence(
  manuscript: string,
  locale: Locale,
  writing?: WritingBundle | null,
  experiment?: ExperimentRecord | null
) {
  const content = manuscript.trim()
  const draft =
    typeof writing?.content === "string" && writing.content.trim() === content
      ? writing
      : null
  const sources = normalizeCitationSources(draft?.sources)
  const section = typeof draft?.section === "string" ? draft.section : undefined
  const evidenceMap = (
    Array.isArray(draft?.evidenceMap) ? draft.evidenceMap : []
  )
    .filter(
      row =>
        typeof row?.source === "string" &&
        /^(?:log|table):\d+$/i.test(row.source)
    )
    .map(row => ({
      ...row,
      quote: typeof row.quote === "string" ? row.quote.trim() : ""
    }))
  const record =
    hasAttachedResults(experiment) &&
    (!draft?.experimentCreatedAt ||
      draft.experimentCreatedAt === experiment?.createdAt)
      ? experiment
      : null
  const attachments = record ? experimentSources(record) : []
  const excerpts = evidenceMap.flatMap(({ source, quote, level }) =>
    level === "L1" &&
    hasResultText(quote) &&
    attachments.some(
      entry => entry.source === source && resultBody(entry.text).includes(quote)
    )
      ? [{ source, quote }]
      : []
  )
  const { linked } = auditCitations({ content, sources })
  // Check the whole supplied manuscript even when the model saw only a prefix.
  const gates = buildWritingGates(
    {
      version: 1,
      mode: "draft_section",
      styleTier: "academic",
      publicationMode: "final",
      locale,
      content,
      section,
      sources,
      evidenceMap,
      experimentCreatedAt: draft?.experimentCreatedAt,
      createdAt: draft?.createdAt || ""
    },
    { experimentRecord: record }
  ).filter(gate => /^g[12]-/.test(gate.id))
  // The project can reconcile [P1] labels locally. Other citation styles may
  // be perfectly valid, but a human must still check the source and its use.
  const external = content.match(
    /\\cite[a-z]*\{[^}\r\n]{1,120}\}|\[\d+(?:\s*[-–,]\s*\d+)*\]|\([^()\r\n]{1,72}\bet al\.?,?\s*\d{4}[a-z]?\)/gi
  )
  if (external)
    gates.push({
      id: "g1-manual",
      severity: "WARN",
      message:
        (locale === "zh"
          ? "以下引用格式需人工核对书目与论断 "
          : "Check these references and claims manually ") +
        [...new Set(external)].slice(0, 5).join(" ")
    })

  // Deterministic change detector for the v1 archive, not a signature or an
  // authenticity check. No extra full manuscript or result log in the report.
  const manuscriptId = uuidv5(
    JSON.stringify([
      "MentorOS/review/v1",
      content,
      draft?.createdAt,
      section,
      linked,
      evidenceMap.map(({ source, level, quote }) => [source, level, quote]),
      draft?.experimentCreatedAt,
      record?.createdAt,
      attachments
    ]),
    uuidv5.URL
  )
  return {
    manuscriptId,
    sources: linked,
    gates,
    excerpts,
    hasResults: Boolean(record)
  }
}
