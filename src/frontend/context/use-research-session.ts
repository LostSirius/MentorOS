"use client"

import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type SetStateAction
} from "react"
import type { CopilotContextType } from "@/context/copilot-context"
import { markIdeaLiteratureStale } from "@/lib/idea-types"
import { createResearchInputs } from "@/lib/research-inputs"
import { normalizeFigureSession } from "@/lib/figure-types"
import { normalizeReviewSession } from "@/lib/review-types"
import { normalizeWritingSession } from "@/lib/writing-types"
import {
  emptySnapshot,
  type ResearchSessionSnapshot
} from "@/lib/research-archive"

type Fields = Pick<
  CopilotContextType,
  | "literatureReview"
  | "literatureReviewLoading"
  | "literatureReviewError"
  | "ideaCandidates"
  | "ideaCard"
  | "ideaLoading"
  | "ideaError"
  | "experimentRecord"
  | "experimentLoading"
  | "experimentError"
  | "writingSession"
  | "writingLoading"
  | "writingError"
  | "figureSession"
  | "figuresLoading"
  | "figuresError"
  | "reviewSession"
  | "reviewLoading"
  | "reviewError"
  | "overviewNotes"
>

function reconcile(fields: Fields): Fields {
  const { ideaCard, literatureReview } = fields
  const source =
    literatureReview?.createdAt || literatureReview?.evidence?.retrievedAt
  if (ideaCard?.sourceLiteratureId && ideaCard.sourceLiteratureId !== source) {
    return { ...fields, ideaCard: markIdeaLiteratureStale(ideaCard) }
  }
  return fields
}

function hydrate(snapshot: ResearchSessionSnapshot): Fields {
  return reconcile({
    literatureReview: snapshot.literatureReview ?? null,
    ideaCandidates: snapshot.ideaCandidates ?? [],
    ideaCard: snapshot.ideaCard ?? null,
    experimentRecord: snapshot.experimentRecord ?? null,
    writingSession: snapshot.writing
      ? normalizeWritingSession(snapshot.writing)
      : null,
    figureSession: snapshot.figures
      ? normalizeFigureSession(snapshot.figures)
      : null,
    reviewSession: snapshot.review
      ? normalizeReviewSession(snapshot.review)
      : null,
    overviewNotes:
      typeof snapshot.overview?.notes === "string"
        ? snapshot.overview.notes
        : "",
    literatureReviewError: null,
    ideaError: null,
    experimentError: null,
    writingError: null,
    figuresError: null,
    reviewError: null,
    literatureReviewLoading: false,
    ideaLoading: false,
    experimentLoading: false,
    writingLoading: false,
    figuresLoading: false,
    reviewLoading: false
  })
}

/**
 * Each archive replacement installs a fresh set of dispatchers. React can
 * deliver a fetch completion or an editor cleanup after that replacement.
 * Match the session again inside the update, even if a transport ignores abort.
 * Saving a new archive ID alone must keep the current inputs and requests alive.
 */
export function useResearchSession() {
  const [session, update] = useState(() => ({
    fields: hydrate(emptySnapshot()),
    inputs: createResearchInputs(),
    epoch: 0,
    controller: new AbortController()
  }))
  const active = useRef(session.controller)
  const replaceResearchSession = useCallback(
    (snapshot: ResearchSessionSnapshot) => {
      const fields = hydrate(snapshot)
      const inputs = createResearchInputs(snapshot.inputs)
      const controller = new AbortController()
      active.current.abort()
      active.current = controller
      update(prev => ({ fields, inputs, controller, epoch: prev.epoch + 1 }))
    },
    []
  )

  const { fields, epoch, controller } = session
  const actions = useMemo(() => {
    function setter<K extends keyof Fields>(key: K) {
      return (value: SetStateAction<Fields[K]>) => {
        update(prev => {
          if (prev.epoch !== epoch) return prev
          const next =
            typeof value === "function" ? value(prev.fields[key]) : value
          if (Object.is(next, prev.fields[key])) return prev
          const fields = { ...prev.fields, [key]: next }
          return {
            ...prev,
            fields:
              key === "literatureReview" || key === "ideaCard"
                ? reconcile(fields)
                : fields
          }
        })
      }
    }
    return {
      setLiteratureReview: setter("literatureReview"),
      setLiteratureReviewLoading: setter("literatureReviewLoading"),
      setLiteratureReviewError: setter("literatureReviewError"),
      setIdeaCandidates: setter("ideaCandidates"),
      setIdeaCard: setter("ideaCard"),
      setIdeaLoading: setter("ideaLoading"),
      setIdeaError: setter("ideaError"),
      setExperimentRecord: setter("experimentRecord"),
      setExperimentLoading: setter("experimentLoading"),
      setExperimentError: setter("experimentError"),
      setWritingSession: setter("writingSession"),
      setWritingLoading: setter("writingLoading"),
      setWritingError: setter("writingError"),
      setFigureSession: setter("figureSession"),
      setFiguresLoading: setter("figuresLoading"),
      setFiguresError: setter("figuresError"),
      setReviewSession: setter("reviewSession"),
      setReviewLoading: setter("reviewLoading"),
      setReviewError: setter("reviewError"),
      setOverviewNotes: setter("overviewNotes")
    }
  }, [epoch])

  return {
    ...fields,
    ...actions,
    researchEpoch: epoch,
    researchInputs: session.inputs,
    researchSignal: controller.signal,
    replaceResearchSession
  }
}
