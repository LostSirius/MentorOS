import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { useContext, useState } from "react"
import { IdeaResearchPage } from "@/components/research/idea-research-page"
import { ChatbotUIContext } from "@/context/context"
import {
  CopilotContext,
  type LiteratureReviewResult
} from "@/context/copilot-context"
import {
  emptyScores,
  isIdeaConfirmed,
  markIdeaLiteratureStale,
  type IdeaCandidate,
  type IdeaCard
} from "@/lib/idea-types"
import { emitPetEvent } from "@/lib/desktop-pet/events"
import { toast } from "sonner"

jest.mock("@/lib/copilot-generator", () => ({
  resolveModelProvider: () => ({ provider: "mock" })
}))
jest.mock("@/lib/desktop-pet/events", () => ({ emitPetEvent: jest.fn() }))
jest.mock("@/components/research/module-export-actions", () => ({
  ModulePageHeader: () => null,
  ModuleExportActions: () => null
}))
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "en" }, t: (key: string) => key })
}))
jest.mock("sonner", () => ({
  toast: { error: jest.fn(), success: jest.fn(), message: jest.fn() }
}))

const candidates = [
  {
    id: "C1",
    title: "Cache entries",
    oneLiner: "Cache reusable entries.",
    paperType: "novel_method" as const
  },
  {
    id: "C2",
    title: "Shard search",
    oneLiner: "Partition by load.",
    paperType: "new_setting" as const
  }
]
const draft: IdeaCard = {
  version: 1,
  candidateId: "C1",
  title: "Evaluate cache reuse",
  oneLiner: candidates[0].oneLiner,
  paperType: "novel_method",
  researchQuestions: [{ id: "RQ1", text: "Does cache reuse lower latency?" }],
  hypotheses: ["Repeated access should be faster with the cache."],
  scores: emptyScores("Review the memory cost."),
  fatalFlaws: [],
  verdict: "accept_with_revisions",
  locale: "en",
  gates: [],
  createdAt: "2026-12-24T00:00:00Z"
}
const literature = {
  topic: "Search",
  createdAt: "2026-12-23T00:00:00Z",
  researchQuestions: [{ id: "RQ1", text: "Which keys recur?" }],
  review: { gaps: ["Long-tail latency"] }
} as LiteratureReviewResult
const blocked: IdeaCard = {
  ...draft,
  fatalFlaws: [
    {
      id: "F7",
      severity: "FATAL",
      detail: "Missing logs",
      mitigation: "Find public logs"
    }
  ]
}

let saved: IdeaCard | null
function Harness({
  initial = draft,
  review = literature
}: {
  initial?: IdeaCard | null
  review?: LiteratureReviewResult
}) {
  const chat = useContext(ChatbotUIContext)
  const copilot = useContext(CopilotContext)
  const [ideaCandidates, setIdeaCandidates] =
    useState<IdeaCandidate[]>(candidates)
  const [ideaCard, setIdeaCard] = useState(initial)
  const [ideaLoading, setIdeaLoading] = useState(false)
  const [ideaError, setIdeaError] = useState<string | null>(null)
  saved = ideaCard
  return (
    <ChatbotUIContext.Provider
      value={{
        ...chat,
        chatSettings: {
          ...chat.chatSettings,
          model: "test"
        } as typeof chat.chatSettings
      }}
    >
      <CopilotContext.Provider
        value={{
          ...copilot,
          literatureReview: review,
          ideaCandidates,
          setIdeaCandidates,
          ideaCard,
          setIdeaCard,
          ideaLoading,
          setIdeaLoading,
          ideaError,
          setIdeaError
        }}
      >
        <IdeaResearchPage />
      </CopilotContext.Provider>
    </ChatbotUIContext.Provider>
  )
}

const originalFetch = global.fetch
const request = jest.fn()
const button = (key: string) =>
  screen.getByRole("button", {
    name: `research.idea.${key}`
  }) as HTMLButtonElement
beforeEach(() => {
  jest.clearAllMocks()
  global.fetch = request.mockReset()
})
afterEach(() => {
  global.fetch = originalFetch
})

test("confirmation is saved only on click, disappears after editing, and cannot be repeated", () => {
  render(<Harness />)
  expect(screen.getByText("research.idea.pending")).toBeTruthy()
  expect(isIdeaConfirmed(saved)).toBe(false)
  fireEvent.click(button("sendExperiment"))
  expect(isIdeaConfirmed(saved)).toBe(true)
  expect(saved?.handoff?.forced).toBe(false)
  expect(button("sendExperiment").disabled).toBe(true)
  expect(emitPetEvent).toHaveBeenCalledTimes(1)
  fireEvent.change(screen.getByDisplayValue(candidates[0].oneLiner), {
    target: { value: "Use a different policy." }
  })
  expect(saved).toBeNull()
  expect(screen.queryByText("research.idea.handoffReady")).toBeNull()
})

test("override applies only to the displayed evaluation, even when candidates are revisited", () => {
  render(<Harness initial={blocked} />)
  expect(button("sendExperiment").disabled).toBe(true)
  fireEvent.click(screen.getByRole("checkbox"))
  expect(button("sendExperiment").disabled).toBe(false)
  fireEvent.focus(screen.getByDisplayValue(candidates[1].title))
  expect(screen.queryByText(draft.title)).toBeNull()
  fireEvent.focus(screen.getByDisplayValue(candidates[0].title))
  expect(button("sendExperiment").disabled).toBe(true)
  fireEvent.click(screen.getByRole("checkbox"))
  fireEvent.click(button("sendExperiment"))
  expect(saved?.handoff?.forced).toBe(true)
  expect(isIdeaConfirmed(saved)).toBe(true)
})

test("a changed literature packet cannot be force-confirmed", () => {
  render(<Harness initial={markIdeaLiteratureStale(blocked)} />)
  expect(screen.getByText(/Literature changed/)).toBeTruthy()
  expect(screen.queryByRole("checkbox")).toBeNull()
  expect(button("sendExperiment").disabled).toBe(true)
})

test("a failed rerun clears the prior handoff and transmits real literature questions without assumed resources", async () => {
  const initial = {
    ...draft,
    handoff: { confirmedAt: draft.createdAt, forced: false }
  }
  request.mockResolvedValueOnce({
    ok: false,
    json: async () => ({ message: "No evaluation available" })
  })
  render(<Harness initial={initial} />)
  fireEvent.click(button("evaluate"))
  expect(await screen.findByRole("alert")).toBeTruthy()
  const body = JSON.parse(request.mock.calls[0][1].body)
  expect(body.researchQuestions).toEqual(["Which keys recur?"])
  expect(body.sourceLiteratureId).toBe(literature.createdAt)
  expect(body.literatureAccepted).toBe(false)
  expect(body.capability).toEqual({})
  expect(saved).toBeNull()
  expect(screen.queryByText(draft.title)).toBeNull()
  expect(toast.success).not.toHaveBeenCalled()
})

test.each(["editing", "literature update"])(
  "drops a delayed response after %s",
  async change => {
    let release!: (response: unknown) => void
    const pending = new Promise(resolve => {
      release = resolve
    })
    request.mockReturnValueOnce(pending)
    const { rerender } = render(<Harness />)
    fireEvent.click(button("evaluate"))
    if (change === "editing") {
      fireEvent.change(screen.getByDisplayValue(candidates[0].title), {
        target: { value: "Updated candidate" }
      })
    } else {
      rerender(<Harness review={{ ...literature, createdAt: "next" }} />)
    }
    expect(request.mock.calls[0][1].signal.aborted).toBe(true)
    await act(async () => {
      release({
        ok: true,
        json: async () => ({ phase: "evaluate", card: draft })
      })
      await pending
    })
    expect(saved).toBeNull()
    expect(button("evaluate").disabled).toBe(false)
    expect(toast.success).not.toHaveBeenCalled()
  }
)

test("a successful re-evaluation requires a new decision, even if the payload claims approval", async () => {
  const card = {
    ...draft,
    handoff: { confirmedAt: draft.createdAt, forced: false }
  }
  request.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ phase: "evaluate", card })
  })
  render(<Harness initial={blocked} />)
  fireEvent.click(screen.getByRole("checkbox"))
  fireEvent.click(button("evaluate"))
  await screen.findByText("research.idea.pending")
  expect(saved?.handoff).toBeUndefined()
  expect(toast.success).toHaveBeenCalledWith("research.idea.toastEvaluateDone")
})

test("a failed document extraction does not create an assessable filename-only proposal", async () => {
  request.mockResolvedValueOnce({ ok: false })
  const { container } = render(<Harness initial={null} />)
  fireEvent.change(container.querySelector("input[type=file]")!, {
    target: {
      files: [new File(["test"], "scan.pdf", { type: "application/pdf" })]
    }
  })
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith("research.idea.fileFail")
  )
  expect(button("evaluateDirect").disabled).toBe(true)
  expect(button("addCandidate").disabled).toBe(true)
})

test("two compared cards can be merged without removing either original", () => {
  render(<Harness />)
  screen
    .getAllByText("research.idea.compareShort")
    .forEach(el => fireEvent.click(el))
  fireEvent.click(button("merge"))
  expect(screen.getByDisplayValue("Cache entries + Shard search")).toBeTruthy()
  expect(screen.getByDisplayValue("Cache entries")).toBeTruthy()
  expect(screen.getByDisplayValue("Shard search")).toBeTruthy()
  expect(screen.queryByText(draft.title)).toBeNull()
})
