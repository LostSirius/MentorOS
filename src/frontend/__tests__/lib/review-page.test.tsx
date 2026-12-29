import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { useState } from "react"
import { toast } from "sonner"
import { ReviewResearchPage } from "@/components/research/review-research-page"
import { ChatbotUIContext } from "@/context/context"
import { CopilotContext } from "@/context/copilot-context"
import { emitPetEvent } from "@/lib/desktop-pet/events"
import { emptyExperiment } from "@/lib/experiment-types"
import {
  createResearchInputs,
  type ResearchInputStore
} from "@/lib/research-inputs"
import { reviewEvidence, reviewScope } from "@/lib/review-evidence"
import {
  emptyReviewReport,
  type ReviewReport,
  type ReviewSession
} from "@/lib/review-types"
import { emptyWritingBundle } from "@/lib/writing-types"

jest.mock("@/context/context", () => ({
  ChatbotUIContext: require("react").createContext({})
}))
jest.mock("@/context/copilot-context", () => ({
  CopilotContext: require("react").createContext({})
}))
jest.mock("@/lib/copilot-generator", () => ({
  resolveModelProvider: () => ({ provider: "ollama" })
}))
jest.mock("@/lib/desktop-pet/events", () => ({ emitPetEvent: jest.fn() }))
jest.mock("sonner", () => ({
  toast: { success: jest.fn(), warning: jest.fn(), error: jest.fn() }
}))
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "en" }, t: (s: string) => s })
}))
jest.mock("@/components/research/module-page-shell", () => ({
  ModulePageShell: ({ children }: React.PropsWithChildren) => children
}))
jest.mock("@/components/research/module-export-actions", () => ({
  ModulePageHeader: () => null,
  ModuleExportActions: () => null
}))

const original = global.fetch
const fetchMock = jest.fn()
beforeEach(() => {
  jest.clearAllMocks()
  global.fetch = fetchMock.mockReset()
})
afterEach(() => {
  global.fetch = original
})

const quote = "We reserve a validation split."
const manuscript =
  quote +
  " The number of observations per split should be documented in advance."
const bundle = emptyWritingBundle("en", { content: manuscript })
const pendingRecord = { ...emptyExperiment(), runLogs: ["DO_NOT_SEND"] }
const report = emptyReviewReport("en", {
  manuscriptId: reviewEvidence(manuscript, "en", bundle).manuscriptId,
  coverage: reviewScope(manuscript).coverage,
  checklist: [
    {
      id: "C1",
      severity: "CRITICAL",
      quote,
      detail: "Specify allocation.",
      suggestion: "Explain the split."
    }
  ],
  dimensionScores: { macro_logic: 4 }
})

function Harness({
  initial = null,
  signal,
  inputs,
  writing = bundle
}: {
  initial?: ReviewReport | null
  signal?: AbortSignal
  inputs?: ResearchInputStore
  writing?: typeof bundle
}) {
  const [reviewSession, setReviewSession] = useState<ReviewSession>({
    version: 1,
    current: initial,
    history: []
  })
  const [reviewLoading, setReviewLoading] = useState(false)
  const [reviewError, setReviewError] = useState<string | null>(null)
  return (
    <ChatbotUIContext.Provider
      value={{ chatSettings: { model: "test" } } as never}
    >
      <CopilotContext.Provider
        value={
          {
            researchInputs: inputs,
            researchSignal: signal,
            reviewSession,
            setReviewSession,
            reviewLoading,
            setReviewLoading,
            reviewError,
            setReviewError,
            writingSession: {
              current: writing,
              history: [{ content: "DO_NOT_SEND" }]
            },
            experimentRecord: pendingRecord,
            figureSession: { figures: [{ data: "DO_NOT_SEND" }] }
          } as never
        }
      >
        <ReviewResearchPage />
      </CopilotContext.Provider>
    </ChatbotUIContext.Provider>
  )
}
const input = () =>
  screen.getByLabelText(
    "research.review.manuscriptLabel"
  ) as HTMLTextAreaElement
const button = (name: string) => screen.getByText("research.review." + name)
const edit = (value: string) => fireEvent.change(input(), { target: { value } })
const success = { ok: true, json: async () => ({ report }) }

it("shows a matched excerpt and explicit missing scores and keeps CRITICAL blocked on confirmation", async () => {
  const controller = new AbortController()
  fetchMock.mockResolvedValueOnce(success)
  render(<Harness signal={controller.signal} />)
  fireEvent.click(button("generate"))
  await screen.findByText("Specify allocation.")
  expect(fetchMock.mock.calls[0][1].signal).toBe(controller.signal)
  expect(fetchMock.mock.calls[0][1].body).not.toContain("DO_NOT_SEND")
  expect(screen.getByText(/research\.review\.quote/).textContent).toContain(
    quote
  )
  expect(screen.getAllByText("research.review.unscored")).toHaveLength(5)
  expect(screen.getByText("4/10")).toBeTruthy()
  fireEvent.click(button("tabs.response"))
  const box = screen.getByRole("checkbox") as HTMLInputElement
  fireEvent.click(box)
  expect(box.checked).toBe(true)
  expect(button("readiness.red")).toBeTruthy()
  expect(emitPetEvent).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText("research.review.colAction C1"), {
    target: { value: "" }
  })
  expect(box.checked).toBe(false)
  expect(box.disabled).toBe(true)
  expect(input().value).toBe(manuscript)
})

it("follows Writing automatically while preserving a manual edit and blocking earlier reports", () => {
  const inputs = createResearchInputs()
  const { rerender } = render(<Harness initial={report} inputs={inputs} />)
  const changed = { ...bundle, content: manuscript + " New material." }
  rerender(<Harness initial={report} inputs={inputs} writing={changed} />)
  expect(input().value).toBe(changed.content)
  expect(button("stale")).toBeTruthy()
  fireEvent.click(button("tabs.response"))
  expect((screen.getByRole("checkbox") as HTMLInputElement).disabled).toBe(true)
  edit("Manual draft")
  rerender(<Harness initial={report} inputs={inputs} />)
  expect(input().value).toBe("Manual draft")
  expect(inputs.snapshot()).toMatchObject({
    reviewManual: true,
    reviewManuscript: "Manual draft"
  })
  fireEvent.click(button("importWriting"))
  expect(input().value).toBe(manuscript)
  expect(screen.queryByText("research.review.stale")).toBeNull()
})

it("keeps current text on failed extraction and carries truncation into the request", async () => {
  const inputs = createResearchInputs()
  const { container } = render(<Harness inputs={inputs} />)
  const picker = container.querySelector('input[type="file"]')!
  const pick = (text: string) =>
    fireEvent.change(picker, {
      target: {
        files: [
          { name: "paper.txt", type: "text/plain", text: async () => text }
        ]
      }
    })
  pick(" ")
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith("research.review.toastUploadFail")
  )
  expect(input().value).toBe(manuscript)
  pick("a".repeat(40001))
  await screen.findByText(/research\.review\.truncatedUpload/)
  expect(input().value.length).toBe(40000)
  expect(inputs.snapshot().reviewTruncated).toBe(true)
  expect(toast.warning).toHaveBeenCalledWith("research.review.truncatedUpload")
  fetchMock.mockResolvedValueOnce({
    ok: false,
    json: async () => ({ message: "No report" })
  })
  fireEvent.click(button("generate"))
  await screen.findByText("No report")
  const payload = JSON.parse(fetchMock.mock.calls[0][1].body)
  expect(payload.manuscriptTruncated).toBe(true)
  expect(payload.writingSession).toBeUndefined()
  expect(payload.experimentRecord).toBeUndefined()
  fireEvent.click(button("importWriting"))
  expect(inputs.snapshot().reviewTruncated).toBe(false)
})

it("ignores a late response after an in-flight manuscript edit", async () => {
  let resolve!: (response: typeof success) => void
  fetchMock.mockImplementationOnce(
    () =>
      new Promise(done => {
        resolve = done
      })
  )
  render(<Harness />)
  fireEvent.click(button("generate"))
  edit(manuscript + " Rewrite.")
  await act(async () => {
    resolve(success)
  })
  expect(button("changedDuringReview")).toBeTruthy()
  expect(screen.queryByText("Specify allocation.")).toBeNull()
  expect(toast.success).not.toHaveBeenCalled()
})

it("a session abort silences even a transport that resolves successfully", async () => {
  const controller = new AbortController()
  fetchMock.mockResolvedValueOnce(success)
  render(<Harness signal={controller.signal} />)
  fireEvent.click(button("generate"))
  await act(async () => {
    controller.abort()
  })
  expect(screen.queryByText("Specify allocation.")).toBeNull()
  expect(toast.success).not.toHaveBeenCalled()
  expect(toast.error).not.toHaveBeenCalled()
})

it("keeps the previous report on a generation error", async () => {
  fetchMock.mockResolvedValueOnce({
    ok: false,
    json: async () => ({ message: "Invalid model result" })
  })
  render(<Harness initial={report} />)
  fireEvent.click(button("generate"))
  await screen.findByText("Invalid model result")
  expect(screen.getByText("Specify allocation.")).toBeTruthy()
  expect(toast.success).not.toHaveBeenCalled()
})
