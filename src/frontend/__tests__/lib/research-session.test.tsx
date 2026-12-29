import { act, renderHook } from "@testing-library/react"
import { type ReactNode, useContext } from "react"
import { CopilotContext } from "@/context/copilot-context"
import { useResearchInput } from "@/context/use-research-input"
import { useResearchSession } from "@/context/use-research-session"
import { normalizeLiteratureResult } from "@/lib/literature-result"
import { emptySnapshot, hasResearchData } from "@/lib/research-archive"
import { createResearchInputs } from "@/lib/research-inputs"
import { emptyExperiment } from "@/lib/experiment-types"
import { experimentForHandoff, isExperimentStale } from "@/lib/research-handoff"

describe("session ownership", () => {
  it("discards late completions, loading flags, cleanup and errors from a previous archive", () => {
    const { result } = renderHook(useResearchSession)
    const previous = result.current
    act(() => previous.setWritingLoading(true))
    expect(result.current.setWritingSession).toBe(previous.setWritingSession)
    const newer = normalizeLiteratureResult({ topic: "A new study" })
    const delayed = jest.fn()
    act(() => {
      previous.replaceResearchSession({
        ...emptySnapshot(),
        literatureReview: newer
      })
      previous.setLiteratureReview(null)
      previous.setWritingSession(delayed)
      previous.setReviewLoading(true)
      previous.setExperimentError("An old error")
      previous.setOverviewNotes("Old notes")
    })
    expect(previous.researchSignal.aborted).toBe(true)
    expect(result.current.researchSignal.aborted).toBe(false)
    expect(result.current.literatureReview).toBe(newer)
    expect(delayed).not.toHaveBeenCalled()
    expect(result.current).toMatchObject({
      researchEpoch: 1,
      writingLoading: false,
      reviewLoading: false,
      experimentError: null,
      overviewNotes: ""
    })
    const current = result.current
    act(() => current.setOverviewNotes("New notes"))
    expect(result.current.overviewNotes).toBe("New notes")
  })

  it("updates the study decision when upstream literature changes, including on restore", () => {
    const { result } = renderHook(useResearchSession)
    const decision = {
      locale: "zh",
      sourceLiteratureId: "A",
      gates: [],
      handoff: { forced: false, confirmedAt: "2026-01-02T00:00:00Z" }
    }
    const a = normalizeLiteratureResult({ topic: "A", createdAt: "A" })
    const b = normalizeLiteratureResult({ topic: "B", createdAt: "B" })
    const snapshot = {
      ...emptySnapshot(),
      literatureReview: a,
      ideaCard: decision as never
    }
    act(() => result.current.replaceResearchSession(snapshot))
    expect(result.current.ideaCard?.handoff).toEqual(decision.handoff)
    act(() => result.current.setLiteratureReview(b))
    expect(result.current.ideaCard?.handoff).toBeUndefined()
    expect(result.current.ideaCard?.gates).toMatchObject([
      { id: "stale-literature", severity: "BLOCK" }
    ])
    act(() =>
      result.current.replaceResearchSession({
        ...snapshot,
        literatureReview: b
      })
    )
    expect(result.current.ideaCard?.handoff).toBeUndefined()
    expect(decision.handoff).toBeDefined()
  })

  it("keeps drafts scoped and makes a synchronous snapshot before a debounce fires", () => {
    const { result: session } = renderHook(useResearchSession)
    const store = session.current.researchInputs
    const observer = jest.fn()
    const unsubscribe = store.subscribe(observer)
    function Wrapper({ children }: { children: ReactNode }) {
      const defaults = useContext(CopilotContext)
      return (
        <CopilotContext.Provider value={{ ...defaults, researchInputs: store }}>
          {children}
        </CopilotContext.Provider>
      )
    }
    const { result, unmount } = renderHook(
      () => useResearchInput("ideaSeed", ""),
      { wrapper: Wrapper }
    )
    act(() => {
      result.current[1]("first")
      result.current[1](prev => prev + " idea")
    })
    const saved = { ...emptySnapshot(), inputs: store.snapshot() }
    expect(hasResearchData(saved)).toBe(true)
    expect(saved.inputs).toEqual({ ideaSeed: "first idea" })
    unsubscribe()
    unmount()
    act(() => session.current.replaceResearchSession(emptySnapshot()))
    expect(session.current.researchInputs.snapshot()).toEqual({})
    store.set("ideaSeed", "stale")
    expect(observer).toHaveBeenCalledTimes(2)
    act(() => session.current.replaceResearchSession(saved))
    expect(session.current.researchInputs.snapshot().ideaSeed).toBe(
      "first idea"
    )
  })

  it("refuses unknown input fields without replacing or cancelling the active session", () => {
    const { result } = renderHook(useResearchSession)
    const first = result.current
    expect(() =>
      first.replaceResearchSession({
        ...emptySnapshot(),
        inputs: { providerSecret: "private" } as never
      })
    ).toThrow()
    expect(first.researchSignal.aborted).toBe(false)
    expect(() =>
      createResearchInputs({ literatureQuestions: [true] } as never)
    ).toThrow()
  })

  it("retains pending results locally and excludes stale attachments downstream", () => {
    const record = {
      ...emptyExperiment(),
      status: "recipe_locked" as const,
      runLogs: ["private draft"],
      resultTables: ["pending"],
      interpretation: {
        hypothesisOutcomes: [],
        claimChecks: [],
        summary: "superseded"
      }
    }
    expect(JSON.stringify(experimentForHandoff(record))).not.toMatch(
      /private|pending|superseded/
    )
    expect(record.runLogs).toHaveLength(1)
    const attached = { ...record, status: "results_attached" as const }
    expect(experimentForHandoff(attached)?.runLogs).toEqual(record.runLogs)
    expect(experimentForHandoff(attached)?.interpretation).toBeUndefined()
    const original = { ...attached, ideaConfirmedAt: "approval-A" }
    expect(isExperimentStale(original, null)).toBe(true)
    expect(experimentForHandoff(original, null)).toBeNull()
  })
})
