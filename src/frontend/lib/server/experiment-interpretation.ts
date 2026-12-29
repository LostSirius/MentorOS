import {
  experimentSources,
  hasResultText,
  measurementTokens,
  resultBody,
  type ExperimentEvidence,
  type ExperimentInterpretation,
  type ExperimentRecord
} from "@/lib/experiment-types"
import { z } from "zod"

const text = z.string().trim().min(1)
const evidence = z.array(z.object({ source: text, quote: text })).optional()
const responseSchema = z.object({
  hypothesisOutcomes: z
    .array(
      z.object({
        hypothesis: text,
        outcome: z.enum(["support", "reject", "inconclusive"]),
        note: text,
        evidence
      })
    )
    .nonempty(),
  claimChecks: z.array(
    z.object({
      claim: text,
      verdict: z.enum([
        "ALIGNED",
        "OVERSTATED",
        "NOT_SUPPORTED",
        "PROVENANCE_INSUFFICIENT"
      ]),
      evidence
    })
  ),
  risks: z.array(text).optional(),
  summary: z.string().trim().optional()
})

/** Validate the model response against this request, never an earlier run.
 * Exact quotations support human review. They cannot prove an inference. */
export function parseExperimentInterpretation(
  parsed: Record<string, unknown>,
  record: ExperimentRecord
): ExperimentInterpretation | null {
  const sources = new Map(
    experimentSources(record).map(({ source, text }) => {
      const body = resultBody(text)
      return [
        source,
        { body, numbers: new Set(measurementTokens(body)) }
      ] as const
    })
  )
  if (!sources.size) return null
  const result = responseSchema.safeParse({
    ...parsed,
    hypothesisOutcomes: parsed?.hypothesisOutcomes ?? parsed?.outcomes
  })
  if (!result.success) return null
  const { hypothesisOutcomes, claimChecks } = result.data
  if (hypothesisOutcomes.length !== record.hypotheses.length) return null

  const cited = new Set<string>()
  function grounded(
    statement: string,
    items: ExperimentEvidence[] = [],
    required: boolean
  ) {
    if (required && !items.length) return false
    const numbers = new Set<string>()
    for (const { source, quote } of items) {
      const entry = sources.get(source)
      if (!entry || !hasResultText(quote) || !entry.body.includes(quote))
        return false
      for (const number of measurementTokens(quote)) {
        if (!entry.numbers.has(number)) return false
        numbers.add(number)
        cited.add(number)
      }
    }
    return measurementTokens(statement).every(number => numbers.has(number))
  }

  for (const [index, item] of hypothesisOutcomes.entries()) {
    if (item.hypothesis !== record.hypotheses[index].trim()) return null
    if (!grounded(item.note, item.evidence, item.outcome !== "inconclusive"))
      return null
    if (item.outcome !== "inconclusive" && !claimChecks.length) return null
  }
  for (const item of claimChecks) {
    // An unsupported claim may itself be the failing numeric assertion.
    const aligned = item.verdict === "ALIGNED"
    if (!grounded(aligned ? item.claim : "", item.evidence, aligned))
      return null
  }
  if (measurementTokens(result.data.summary || "").some(n => !cited.has(n)))
    return null
  return result.data
}
