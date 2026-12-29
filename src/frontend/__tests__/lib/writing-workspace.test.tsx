import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { useContext, useState } from "react"
import { WritingResearchPage } from "@/components/research/writing-research-page"
import { ChatbotUIContext } from "@/context/context"
import { CopilotContext } from "@/context/copilot-context"
import { emptyExperiment, type ExperimentRecord } from "@/lib/experiment-types"
import { createResearchInputs } from "@/lib/research-inputs"
import { flushWritingProseForSnapshot } from "@/lib/writing-prose-flush"
import {
  emptyWritingBundle,
  emptyWritingSession,
  type WritingBundle,
  type WritingSession
} from "@/lib/writing-types"
import { toast } from "sonner"

jest.mock("@/lib/copilot-generator", () => ({
  resolveModelProvider: () => ({ provider: "ollama" })
}))
jest.mock("@/lib/desktop-pet/events", () => ({ emitPetEvent: jest.fn() }))
jest.mock("@/components/research/module-export-actions", () => ({
  ModulePageHeader: () => null,
  ModuleExportActions: () => null
}))
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "zh" },
    t: (key: string, args?: { count: number; limit: number; unit: string }) =>
      args ? [key, args.count, args.limit, args.unit].join(" ") : key
  })
}))
jest.mock("sonner", () => ({
  toast: { error: jest.fn(), success: jest.fn(), message: jest.fn() }
}))

const initial = emptyWritingBundle("en", {
  content: "Author draft",
  mode: "outline",
  createdAt: "2025-01-01T01:00:00Z",
  wordLimit: 150,
  styleTier: "ml_conference",
  publicationMode: "draft"
})
const attached = {
  ...emptyExperiment(),
  status: "results_attached" as const,
  runLogs: ["Accuracy: 91% on the held-out data"]
}
const completion = emptyWritingBundle("en", {
  mode: "outline",
  content: "New outline"
})
let saved: WritingSession | null
let controller: AbortController
let store: ReturnType<typeof createResearchInputs>

function Harness({
  draft = initial,
  record = null,
  visible = true
}: {
  draft?: WritingBundle | null
  record?: ExperimentRecord | null
  visible?: boolean
}) {
  const chat = useContext(ChatbotUIContext)
  const copilot = useContext(CopilotContext)
  const [writingSession, setWritingSession] = useState<WritingSession | null>({
    ...emptyWritingSession(),
    current: draft
  })
  const [writingLoading, setWritingLoading] = useState(false)
  const [writingError, setWritingError] = useState<string | null>(null)
  saved = writingSession
  return (
    <ChatbotUIContext.Provider
      value={{
        ...chat,
        chatSettings: {
          ...chat.chatSettings,
          model: "local-test"
        } as typeof chat.chatSettings
      }}
    >
      <CopilotContext.Provider
        value={{
          ...copilot,
          writingSession,
          setWritingSession,
          writingLoading,
          setWritingLoading,
          writingError,
          setWritingError,
          experimentRecord: record,
          researchSignal: controller.signal,
          researchInputs: store
        }}
      >
        {visible && <WritingResearchPage />}
      </CopilotContext.Provider>
    </ChatbotUIContext.Provider>
  )
}

const originalFetch = global.fetch
const request = jest.fn()
const prose = () =>
  screen.getByRole("textbox", {
    name: "research.writing.contentTitle"
  }) as HTMLTextAreaElement
const generate = () =>
  screen.getByRole("button", {
    name: "research.writing.generate"
  }) as HTMLButtonElement
const change = (node: HTMLElement, value: string) =>
  fireEvent.change(node, { target: { value } })
const reply = (data: object, ok = true) => ({ ok, json: async () => data })
beforeEach(() => {
  jest.clearAllMocks()
  global.fetch = request.mockReset()
  controller = new AbortController()
  store = createResearchInputs()
})
afterEach(() => {
  global.fetch = originalFetch
})

it("remembers custom input across preset values and applies live length gates to saved settings", () => {
  render(<Harness />)
  expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(true)
  const selector = screen.getByRole("combobox", {
    name: "research.writing.wordLimit"
  })
  change(selector, "custom")
  const input = screen.getByRole("spinbutton")
  change(input, "500")
  expect(screen.getByRole("spinbutton")).toBe(input)
  change(input, "")
  expect(screen.getByRole("spinbutton")).toBe(input)
  change(input, "1")
  expect(saved?.current?.wordLimit).toBe(1)
  expect(saved?.current?.gates[0].severity).toBe("WARN")
  change(
    screen.getByRole("combobox", { name: "research.writing.publication" }),
    "final"
  )
  expect(saved?.current?.gates[0].severity).toBe("BLOCK")
  change(prose(), "word")
  expect(screen.getByText(/Near length cap/)).toBeTruthy()
  fireEvent.blur(prose())
  expect(saved?.current?.gates[0].id).toBe("g-length-near")
  fireEvent.click(screen.getByRole("checkbox"))
  expect(saved?.current?.locale).toBe("zh")
  expect(saved?.current?.gates[0].id).toBe("g-length-over")
  expect(screen.getByText(/4 1 research.writing.unitChars/)).toBeTruthy()
})

it("captures edits before blur and honors deliberate deletion on unmount", () => {
  const { rerender } = render(<Harness />)
  change(prose(), "Revised text [P8]")
  let snapshot: WritingBundle | null = null
  act(() => {
    snapshot = flushWritingProseForSnapshot()
  })
  expect(snapshot).toMatchObject({
    content: "Revised text [P8]",
    gates: [{ id: "g1-citation-source" }]
  })
  expect(saved?.current?.content).toBe("Revised text [P8]")
  change(prose(), "")
  rerender(<Harness visible={false} />)
  expect(saved?.current?.content).toBe("")
  expect(flushWritingProseForSnapshot()).toBeNull()
})

it("keeps notes per archive, omits stale observations and preserves original prose after failure", async () => {
  request.mockResolvedValueOnce(reply({ message: "No model response" }, false))
  render(<Harness record={{ ...attached, ideaConfirmedAt: "withdrawn" }} />)
  change(
    screen.getByRole("textbox", {
      name: "research.writing.materialsPlaceholder"
    }),
    "Notes only"
  )
  expect(store.snapshot().writingMaterials).toBe("Notes only")
  change(prose(), "Author's edits")
  fireEvent.click(generate())
  expect(await screen.findByRole("alert")).toBeTruthy()
  expect(request.mock.calls[0][1].signal).toBe(controller.signal)
  const body = JSON.parse(request.mock.calls[0][1].body)
  expect(body.experimentRecord).toBeUndefined()
  expect(body.userDraft).toBe("Author's edits")
  expect(body.forceEnglish).toBe(true)
  expect(prose().value).toBe("Author's edits")
  expect(saved?.history).toEqual([])
  expect(toast.success).not.toHaveBeenCalled()
})

it.each([
  "edit",
  "observation change",
  "archive abort",
  "switch to another editor"
])("ignores a delayed generation after %s", async reason => {
  let finish!: (value: unknown) => void
  const delayed = new Promise(resolve => {
    finish = resolve
  })
  request.mockReturnValueOnce(delayed)
  const { rerender } = render(<Harness />)
  fireEvent.click(generate())
  if (reason === "edit") change(prose(), "Changed while waiting")
  if (reason === "observation change") rerender(<Harness record={attached} />)
  if (reason === "archive abort") controller.abort()
  if (reason === "switch to another editor")
    rerender(<Harness visible={false} />)
  await act(async () => {
    finish(reply({ bundle: completion }))
    await delayed
  })
  expect(saved?.current?.content).toBe(initial.content)
  expect(saved?.history).toEqual([])
  if (reason === "edit") expect(prose().value).toBe("Changed while waiting")
  expect(toast.success).not.toHaveBeenCalled()
})

it("saves a manually edited original on successful regeneration and can undo the replacement", async () => {
  request.mockResolvedValueOnce(reply({ bundle: completion }))
  render(<Harness />)
  change(prose(), "My important edit")
  fireEvent.click(generate())
  await waitFor(() => expect(prose().value).toBe(completion.content))
  expect(saved?.history.map(v => v.bundle.content)).toEqual([
    completion.content,
    "My important edit"
  ])
  fireEvent.click(screen.getAllByText("research.writing.restore")[1])
  expect(prose().value).toBe("My important edit")
  expect(saved?.current?.wordLimit).toBe(initial.wordLimit)
})

it("lets the author supply a matching excerpt and rechecks it after detachment", () => {
  const draft = {
    ...initial,
    content: "We achieved 91% accuracy.",
    publicationMode: "final" as const
  }
  const { rerender } = render(<Harness draft={draft} record={attached} />)
  const input = screen.getByLabelText("复制上方原文，保留指标名称与单位。")
  const add = screen.getByText("添加摘录") as HTMLButtonElement
  change(input, "Accuracy: 99%")
  expect(add.disabled).toBe(true)
  change(input, "Accuracy: 91%")
  fireEvent.click(add)
  expect(saved?.current?.gates[0].severity).toBe("CLEAR")
  expect(saved?.current?.evidenceMap?.[0].quote).toBe("Accuracy: 91%")
  rerender(
    <Harness draft={draft} record={{ ...attached, status: "recipe_locked" }} />
  )
  expect(screen.getByText(/lack matching attached results/)).toBeTruthy()
  act(() => {
    flushWritingProseForSnapshot()
  })
  expect(saved?.current?.gates[0].severity).toBe("BLOCK")
})

it.each([{ text: "" }, { text: "An incomplete paper", truncated: true }])(
  "refuses empty or truncated file extraction %#",
  async result => {
    request.mockResolvedValueOnce(reply(result))
    const { container } = render(<Harness draft={null} />)
    fireEvent.change(container.querySelector("input[type=file]")!, {
      target: {
        files: [new File(["x"], "input.pdf", { type: "application/pdf" })]
      }
    })
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    fireEvent.click(generate())
    expect(request).toHaveBeenCalledTimes(1)
    expect(saved?.current).toBeNull()
  }
)

it("passes the actual document, no unconfirmed observations, and a single prompt to drafting", async () => {
  request.mockResolvedValueOnce(
    reply({ text: "The author's source", truncated: false })
  )
  request.mockResolvedValueOnce(reply({ bundle: completion }))
  const { container } = render(
    <Harness draft={null} record={{ ...attached, status: "recipe_locked" }} />
  )
  fireEvent.change(container.querySelector("input[type=file]")!, {
    target: {
      files: [new File(["x"], "input.pdf", { type: "application/pdf" })]
    }
  })
  expect(await screen.findByText("input.pdf")).toBeTruthy()
  fireEvent.click(generate())
  expect(await screen.findByDisplayValue(completion.content)).toBeTruthy()
  expect(request).toHaveBeenCalledTimes(2)
  const body = JSON.parse(request.mock.calls[1][1].body)
  expect(body.userMaterials).toContain("The author's source")
  expect(body.experimentRecord.runLogs).toBeUndefined()
})
