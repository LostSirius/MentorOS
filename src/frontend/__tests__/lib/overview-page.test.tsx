import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react"
import { useContext, useState } from "react"
import { toast } from "sonner"
import { OverviewResearchPage } from "@/components/research/overview-research-page"
import {
  CopilotContext,
  type CopilotContextType
} from "@/context/copilot-context"
import { exportTextArtifact } from "@/lib/research-export"
import { createResearchInputs } from "@/lib/research-inputs"
import { emptyWritingBundle, emptyWritingSession } from "@/lib/writing-types"
import { reviewEvidence, reviewScope } from "@/lib/review-evidence"

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "en" }, t: (key: string) => key })
}))
jest.mock("@/lib/research-export", () => ({
  stampFilename: (stem: string, ext: string) => stem + "." + ext,
  exportTextArtifact: jest.fn().mockResolvedValue(true)
}))
jest.mock("sonner", () => ({
  toast: { error: jest.fn(), success: jest.fn(), warning: jest.fn() }
}))

const navigate = jest.fn()
const content = "Private manuscript."
const current = emptyWritingBundle("en", {
  content,
  mode: "draft_section",
  publicationMode: "final"
})
const { manuscriptId } = reviewEvidence(content, "en", current)
const initial: Partial<CopilotContextType> = {
  writingSession: { ...emptyWritingSession(), current },
  reviewSession: {
    version: 1,
    history: [],
    current: {
      version: 1,
      createdAt: "",
      gates: [],
      locale: "en",
      manuscriptId,
      overall: 7,
      coverage: reviewScope(content).coverage,
      checklist: [
        { id: "C1", detail: "Check", severity: "INFO", quote: "Private" }
      ],
      perspectives: []
    }
  }
}

function Harness(props: Partial<CopilotContextType>) {
  const base = useContext(CopilotContext)
  const [notes, setNotes] = useState("First note")
  return (
    <CopilotContext.Provider value={{ ...base, ...props }}>
      <OverviewResearchPage
        notes={notes}
        onNotesChange={setNotes}
        onNavigate={navigate}
      />
    </CopilotContext.Provider>
  )
}

const originalFetch = global.fetch
const fetchMock = jest.fn()
beforeEach(() => {
  jest.clearAllMocks()
  global.fetch = fetchMock.mockReset()
})
afterEach(() => {
  global.fetch = originalFetch
})

test("subscribes to the active inputs and links the leading blocker to the correct module", () => {
  const store = createResearchInputs()
  const { rerender } = render(<Harness {...initial} researchInputs={store} />)
  expect(screen.getByText("7/10")).toBeTruthy()
  expect(screen.getByText("research.overview.unknownDate")).toBeTruthy()
  act(() => {
    store.set("reviewManuscript", "Different manuscript.")
    store.set("reviewManual", true)
  })
  expect(screen.queryByText("7/10")).toBeNull()
  expect(screen.getByRole("status").textContent).toBe(
    "research.overview.readiness.red"
  )
  const next = screen.getByRole("region", {
    name: "research.overview.nextTitle"
  })
  const first = within(next).getAllByRole("button")[0]
  expect(first.textContent).toMatch(/manual review text differs/i)
  fireEvent.click(first)
  expect(navigate).toHaveBeenCalledWith("review")
  const replacement = createResearchInputs()
  rerender(<Harness {...initial} researchInputs={replacement} />)
  expect(screen.getByText("7/10")).toBeTruthy()
  act(() => store.set("reviewTruncated", true))
  expect(screen.getByText("7/10")).toBeTruthy()
  act(() => replacement.set("reviewTruncated", true))
  expect(screen.queryByText("7/10")).toBeNull()
  expect(fetchMock).not.toHaveBeenCalled()
})

test("a v1 passport appends to the latest notes without replacing live gates or exporting raw inputs", async () => {
  const { container } = render(<Harness />)
  expect(screen.getByText("research.overview.emptyPassport")).toBeTruthy()
  const notes = screen.getByRole("textbox") as HTMLTextAreaElement
  const file = {
    name: "old.json",
    text: async () =>
      JSON.stringify({
        version: 1,
        readiness: "green",
        notes: "Archive note",
        nextActions: ["Archived action"],
        passport: [
          { kind: "WritingBundle", title: "Old title", gateSummary: "CLEAR" }
        ],
        content: "Unexpected content"
      })
  }
  fireEvent.change(container.querySelector("input")!, {
    target: { files: [file] }
  })
  fireEvent.change(notes, { target: { value: "Edited before import" } })
  await waitFor(() => expect(notes.value).toContain("Old title"))
  expect(notes.value).toContain("Edited before import")
  expect(notes.value).toContain("Archive note")
  expect(notes.value).not.toContain("Unexpected content")
  expect(screen.getByRole("status").textContent).toBe(
    "research.overview.readiness.yellow"
  )
  fireEvent.click(
    screen.getByRole("button", { name: "research.nav.exportJson" })
  )
  expect(
    JSON.parse(jest.mocked(exportTextArtifact).mock.calls[0][0].content)
  ).toMatchObject({
    version: 1,
    passport: [],
    notes: notes.value,
    readiness: "yellow"
  })
  expect(fetchMock).not.toHaveBeenCalled()
})

test("extracts PDFs via the existing text route, warns about partial text and ignores abandoned sessions", async () => {
  const controller = new AbortController()
  const { container } = render(<Harness researchSignal={controller.signal} />)
  const upload = () =>
    fireEvent.change(container.querySelector("input")!, {
      target: {
        files: [new File(["binary"], "note.pdf", { type: "application/pdf" })]
      }
    })
  fetchMock.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ text: "Extracted", truncated: true })
  })
  upload()
  const notes = screen.getByRole("textbox") as HTMLTextAreaElement
  await waitFor(() => expect(notes.value).toContain("Extracted"))
  expect(notes.value).not.toContain("binary")
  expect(toast.warning).toHaveBeenCalledWith(
    "research.overview.importTruncated"
  )
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/extract-text",
    expect.objectContaining({ signal: controller.signal })
  )
  fetchMock.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ text: "Late text" })
  })
  await act(async () => {
    upload()
    controller.abort()
  })
  expect(notes.value).not.toContain("Late text")
})
