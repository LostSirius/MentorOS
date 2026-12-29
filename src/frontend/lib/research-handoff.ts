import { canReviewEdits } from "@/lib/polish-edits"
import { isIdeaConfirmed, type IdeaCard } from "@/lib/idea-types"
import {
  hasAttachedResults,
  type ExperimentRecord
} from "@/lib/experiment-types"
import type { WritingBundle } from "@/lib/writing-types"

/** A pasted draft, a history item or a pending suggestion is not an accepted revision. */
export function hasConfirmedPolish(bundle?: WritingBundle | null): boolean {
  const diffs = bundle?.pendingSemanticDiffs
  return Boolean(
    bundle &&
    typeof bundle.polishBase === "string" &&
    bundle.content?.trim() &&
    ["polish", "revise_feedback", "revise_scoped"].includes(bundle.mode) &&
    Array.isArray(diffs) &&
    diffs.some(d => d?.accepted === true) &&
    diffs.every(d => typeof d?.accepted === "boolean") &&
    canReviewEdits(bundle)
  )
}

/** A retained experiment may still be useful to its author. Never borrow its
 * results for a changed study. Old v1 plans and manual plans omit the link. */
export function isExperimentStale(
  record?: ExperimentRecord | null,
  idea?: IdeaCard | null
): boolean {
  return Boolean(
    record?.ideaConfirmedAt &&
    (!isIdeaConfirmed(idea) ||
      record.ideaConfirmedAt !== idea?.handoff?.confirmedAt ||
      (record.ideaId && record.ideaId !== (idea?.candidateId || idea?.id)))
  )
}

/** Use at module boundaries before sending any part of a plan to a model.
 * Keep the user's full original untouched for display, editing and backup. */
export function experimentForHandoff(
  record?: ExperimentRecord | null,
  idea?: IdeaCard | null
): ExperimentRecord | null {
  if (!record || isExperimentStale(record, idea)) return null
  if (hasAttachedResults(record) && record.status === "interpreted")
    return record
  const { interpretation, runLogs, resultTables, ...plan } = record
  if (hasAttachedResults(record)) return { ...plan, runLogs, resultTables }
  return {
    ...plan,
    status: record.status === "draft" ? "draft" : "recipe_locked"
  }
}
