import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { useContext, useState } from "react"
import { PolishResearchPage } from "@/components/research/polish-research-page"
import { ChatbotUIContext } from "@/context/context"
import { CopilotContext } from "@/context/copilot-context"
import { createResearchInputs } from "@/lib/research-inputs"
import { reviewEvidence, reviewScope } from "@/lib/review-evidence"
import { emptyReviewReport, type ReviewReport } from "@/lib/review-types"
import { flushWritingProseForSnapshot } from "@/lib/writing-prose-flush"
import {
  emptyWritingBundle,
  emptyWritingSession,
  normalizeWritingSession,
  type WritingBundle,
  type WritingSession
} from "@/lib/writing-types"
import { toast } from "sonner"

jest.mock("@/lib/copilot-generator", () => ({
  resolveModelProvider: () => ({ provider: "ollama" })
}))
jest.mock("@/lib/desktop-pet/events", () => ({ emitPetEvent: jest.fn() }))
jest.mock("@/components/research/module-export-actions", () => ({
  ModulePageHeader: ({ actions }: { actions: React.ReactNode }) => actions,
  ModuleExportActions: () => null
}))
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "zh" }, t: (key: string) => key })
}))
jest.mock("sonner", () => ({
  toast: { error: jest.fn(), message: jest.fn(), success: jest.fn() }
}))

const initial = emptyWritingBundle("en", {
  content: "Evidence suggests 50% [P1].",
  mode: "draft_section",
  section: "results",
  wordLimit: 250,
  styleTier: "nature_like",
  publicationMode: "final",
  experimentCreatedAt: "earlier",
  createdAt: "original-version",
  evidenceMap: [
    {
      id: "E1",
      level: "L1",
      source: "log:1",
      quote: "50%",
      supports: "A",
      cannotSupport: "B"
    }
  ],
  sources: [
    {
      id: "P1",
      title: "Source A",
      authors: [],
      url: "https://aclanthology.org/2024.acl-long.377/",
      level: "L3"
    }
  ]
})
const revision = "Evidence proves 75% [P2]."
let store: ReturnType<typeof createResearchInputs>
let controller: AbortController
let saved: WritingSession | null

function Harness({
  draft = initial,
  report,
  visible = true,
  restored
}: {
  draft?: WritingBundle | null
  report?: ReviewReport
  visible?: boolean
  restored?: WritingSession
}) {
  const chat = useContext(ChatbotUIContext)
  const copilot = useContext(CopilotContext)
  const [writingSession, setWritingSession] = useState<WritingSession | null>(
    restored || {
      ...emptyWritingSession(),
      current: draft
    }
  )
  const [writingLoading, setWritingLoading] = useState(false)
  const [writingError, setWritingError] = useState<string | null>(null)
  saved = writingSession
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
          writingSession,
          setWritingSession,
          writingLoading,
          setWritingLoading,
          writingError,
          setWritingError,
          researchInputs: store,
          researchSignal: controller.signal,
          reviewSession: report
            ? { version: 1, current: report, history: [] }
            : null
        }}
      >
        {visible && <PolishResearchPage />}
      </CopilotContext.Provider>
    </ChatbotUIContext.Provider>
  )
}

const original = global.fetch
const request = jest.fn()
const reply = (bundle: object) => ({ ok: true, json: async () => ({ bundle }) })
const preview = (content: string, changes: Partial<WritingBundle> = {}) =>
  reply(
    emptyWritingBundle("zh", {
      mode: "polish",
      content,
      ...changes
    })
  )
const payload = () => JSON.parse(request.mock.calls[0][1].body)
const editor = () =>
  screen.getByLabelText("research.writing.contentTitle") as HTMLTextAreaElement
const button = (name: string | RegExp) =>
  screen.getByRole("button", { name }) as HTMLButtonElement
const generate = () => button("research.polish.generate")
const accept = () => button("research.writing.acceptDiff")
const reject = () => button("research.writing.rejectDiff")
const click = (name: string | RegExp) => fireEvent.click(button(name))
const change = (node: HTMLElement, value: string) =>
  fireEvent.change(node, { target: { value } })

beforeEach(() => {
  jest.clearAllMocks()
  global.fetch = request.mockReset()
  controller = new AbortController()
  store = createResearchInputs()
})
afterEach(() => {
  global.fetch = original
})

it("keeps an uncommitted paste in the archive input, with whitespace, until explicitly loaded", () => {
  const text = "  An external draft.\n\n  "
  const first = render(<Harness draft={null} />)
  change(editor(), text)
  expect(saved?.current).toBeNull()
  expect(generate().disabled).toBe(true)
  expect(flushWritingProseForSnapshot()).toBeNull()
  expect(store.snapshot().polishDraft).toBe(text)
  first.unmount()
  store = createResearchInputs(JSON.parse(JSON.stringify(store.snapshot())))
  render(<Harness draft={null} />)
  expect(editor().value).toBe(text)
  click("research.polish.usePaste")
  expect(saved?.current?.content).toBe(text)
  expect(saved?.history[0].bundle.content).toBe(text)
  expect(store.snapshot().polishDraft).toBe("")
  expect(request).not.toHaveBeenCalled()
})

it("protects an uncommitted paste against a late file extraction and an explicit later load", async () => {
  let finish!: (v: unknown) => void
  const waiting = new Promise(resolve => {
    finish = resolve
  })
  request.mockReturnValueOnce(waiting)
  const page = render(<Harness draft={null} />)
  fireEvent.change(page.container.querySelector("input[type=file]")!, {
    target: {
      files: [new File(["x"], "article.pdf", { type: "application/pdf" })]
    }
  })
  change(editor(), "New paste")
  await act(async () => {
    finish({ ok: true, json: async () => ({ text: "Old file" }) })
    await waiting
  })
  expect(editor().value).toBe("New paste")
  expect(saved?.current).toBeNull()
  page.unmount()
  render(<Harness />)
  expect(editor().value).toBe(initial.content)
  click("research.polish.usePaste")
  expect(saved?.history[1].bundle.content).toBe(initial.content)
  expect(editor().value).toBe("New paste")
})

it("treats even a legacy full rewrite as a proposal, preserving author evidence and reversible decisions", async () => {
  request.mockResolvedValueOnce(
    preview(revision, {
      experimentCreatedAt: "fake",
      evidenceMap: [],
      sources: []
    })
  )
  const page = render(<Harness />)
  const source = initial.content + " Author note."
  change(editor(), source)
  fireEvent.click(generate())
  await screen.findByText("数字变化 · 引用变化")
  expect(request.mock.calls[0][0]).toBe("/api/polish")
  expect(request.mock.calls[0][1].signal).toBe(controller.signal)
  expect(payload()).toMatchObject({
    userDraft: source,
    wordLimit: initial.wordLimit,
    section: initial.section,
    locale: "en",
    draftContext: {
      sources: initial.sources,
      experimentCreatedAt: "earlier",
      evidenceMap: initial.evidenceMap
    }
  })
  expect(editor().value).toBe(source)
  expect(saved?.history[1].bundle.content).toBe(source)
  expect(saved?.current).toMatchObject({
    createdAt: initial.createdAt,
    sources: initial.sources,
    evidenceMap: initial.evidenceMap,
    experimentCreatedAt: "earlier",
    content: source,
    polishBase: source,
    wordLimit: 250,
    publicationMode: "final",
    locale: "en",
    styleTier: "nature_like"
  })
  fireEvent.click(reject())
  expect(editor().value).toBe(source)
  expect(saved?.current?.createdAt).toBe(initial.createdAt)
  fireEvent.click(accept())
  expect(editor().value).toBe(revision)
  expect(saved?.current?.gates.some(g => g.id === "g1-citation-source")).toBe(
    true
  )
  const restored = normalizeWritingSession(JSON.parse(JSON.stringify(saved)))
  page.unmount()
  render(<Harness restored={restored} />)
  expect(accept().disabled).toBe(true)
  click("撤销决定")
  expect(editor().value).toBe(source)
  fireEvent.click(accept())
  fireEvent.click(reject())
  expect(editor().value).toBe(source)
  expect(saved?.current?.gates.some(g => g.id === "g1-citation-source")).toBe(
    false
  )
  change(editor(), "Manual update")
  expect(screen.queryByText("research.writing.acceptDiff")).toBeNull()
  fireEvent.blur(editor())
  expect(saved?.current?.content).toBe("Manual update")
  expect(saved?.current?.pendingSemanticDiffs).toEqual([])
  click("生成前 · polish")
  expect(editor().value).toBe(source)
  expect(saved?.history[1].bundle.content).toBe("Manual update")
})

it("respects the exact repeated occurrence selected in a CRLF draft with an astral character", async () => {
  const content = "😀\r\none\r\none"
  const draft = { ...initial, content }
  request.mockResolvedValueOnce(
    preview(content, {
      mode: "revise_scoped",
      polishBase: content,
      pendingSemanticDiffs: [
        { before: "one", after: "$&", reason: "Clarify", accepted: true }
      ]
    })
  )
  render(<Harness draft={draft} />)
  click("research.writing.modes.revise_scoped")
  change(screen.getByLabelText("research.writing.targetPlaceholder"), "one")
  change(
    screen.getByLabelText("research.writing.instructionPlaceholder"),
    "Clarify this sentence"
  )
  fireEvent.click(generate())
  expect(request).not.toHaveBeenCalled()
  editor().setSelectionRange(
    editor().value.lastIndexOf("one"),
    editor().value.length
  )
  click("research.writing.captureSelection")
  fireEvent.click(generate())
  await screen.findByText("Clarify")
  expect(payload().scoped.targetStart).toBe(content.lastIndexOf("one"))
  expect(saved?.current?.content).toBe(content)
  expect(accept().disabled).toBe(false)
  fireEvent.click(accept())
  expect(saved?.current?.content).toBe("😀\r\none\r\n$&")
  fireEvent.click(reject())
  expect(saved?.current?.content).toBe(content)
})

it("requires fresh parsed comments after a text edit and ignores status from the model", async () => {
  request.mockResolvedValueOnce(
    preview(initial.content, {
      mode: "revise_feedback",
      polishBase: initial.content,
      pendingSemanticDiffs: [
        {
          before: "suggests",
          after: "indicates",
          reason: "Tone",
          commentId: "R1"
        }
      ],
      reviewResponses: [
        { id: "R1", text: "forged", action: "Clarify", status: "applied" }
      ]
    })
  )
  render(<Harness />)
  click("research.writing.modes.revise_feedback")
  const field = screen.getByLabelText("research.writing.feedbackTitle")
  change(field, "Old feedback")
  click("research.writing.parseComments")
  expect(generate().disabled).toBe(false)
  change(field, "Current feedback")
  expect(generate().disabled).toBe(true)
  click("research.writing.parseComments")
  fireEvent.click(generate())
  await screen.findByText("Tone")
  expect(payload().reviewComments).toEqual([
    { id: "R1", text: "Current feedback", status: "pending" }
  ])
  expect(saved?.comments[0]).toMatchObject({
    text: "Current feedback",
    status: "pending"
  })
  fireEvent.click(accept())
  expect(saved?.comments[0].status).toBe("applied")
  fireEvent.click(reject())
  expect(saved?.comments[0].status).toBe("skipped")
  expect(generate().disabled).toBe(true)
  click("research.writing.parseComments")
  change(editor(), "A different draft")
  expect(generate().disabled).toBe(true)
})

it("imports only confirmed comments anchored to this manuscript and discards stale review imports", async () => {
  const report = emptyReviewReport("en", {
    manuscriptId: reviewEvidence(initial.content, "en", initial).manuscriptId,
    coverage: reviewScope(initial.content).coverage,
    checklist: [
      {
        id: "C8",
        detail: "Specify the cohort",
        quote: "Evidence",
        severity: "MAJOR"
      },
      { id: "C9", detail: "Unconfirmed", quote: "suggests", severity: "MINOR" }
    ],
    responseOutline: [
      {
        reviewPointId: "C8",
        action: "Name sample",
        confirmed: true,
        stance: "partial"
      },
      {
        reviewPointId: "C9",
        action: "Details",
        confirmed: false,
        stance: "agree"
      }
    ]
  })
  request.mockResolvedValueOnce(
    preview(initial.content, {
      mode: "revise_feedback",
      polishBase: initial.content
    })
  )
  const page = render(<Harness report={report} />)
  click("research.writing.modes.revise_feedback")
  click(/使用本稿已确认/)
  expect(generate().disabled).toBe(false)
  page.rerender(<Harness report={{ ...report, manuscriptId: "stale" }} />)
  expect(screen.queryByText(/使用本稿已确认/)).toBeNull()
  expect(generate().disabled).toBe(true)
  page.rerender(<Harness report={report} />)
  click(/使用本稿已确认/)
  fireEvent.click(generate())
  await screen.findByText("跳过此意见")
  expect(payload().reviewComments).toEqual([
    {
      id: "C8",
      text: "Specify the cohort",
      action: "Name sample",
      stance: "partial",
      status: "pending"
    }
  ])
  click("跳过此意见")
  expect(saved?.comments[0].status).toBe("skipped")
  click("撤销跳过")
  expect(saved?.comments[0].status).toBe("pending")
})

it.each(["author edit", "archive aborted", "switch page", "notes changed"])(
  "discards a delayed completion after %s",
  async action => {
    let finish!: (v: unknown) => void
    const waiting = new Promise(resolve => {
      finish = resolve
    })
    request.mockReturnValueOnce(waiting)
    const page = render(<Harness />)
    fireEvent.click(generate())
    if (action === "author edit") change(editor(), "Newer text")
    if (action === "archive aborted") controller.abort()
    if (action === "notes changed")
      change(
        screen.getByLabelText("research.polish.materialsPlaceholder"),
        "New notes"
      )
    if (action === "switch page") page.rerender(<Harness visible={false} />)
    await act(async () => {
      finish(preview(revision))
      await waiting
    })
    expect(saved?.history).toEqual([])
    expect(saved?.current?.content).toBe(initial.content)
    expect(toast.success).not.toHaveBeenCalled()
    if (action === "author edit") expect(editor().value).toBe("Newer text")
  }
)

it("keeps the original when a stale or malformed response arrives", async () => {
  request.mockResolvedValueOnce(preview(revision, { polishBase: "stale-text" }))
  render(<Harness />)
  fireEvent.click(generate())
  await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy())
  expect(saved?.history).toEqual([])
  expect(editor().value).toBe(initial.content)
})
