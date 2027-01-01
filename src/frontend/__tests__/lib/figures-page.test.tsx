import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { useState } from "react"
import { toast } from "sonner"
import { FiguresResearchPage } from "@/components/research/figures-research-page"
import { ChatbotUIContext } from "@/context/context"
import { CopilotContext } from "@/context/copilot-context"
import { emitPetEvent } from "@/lib/desktop-pet/events"
import { emptyExperiment, type ExperimentRecord } from "@/lib/experiment-types"
import {
  emptyFigureSpec,
  normalizeChartSpec,
  type FigureSession,
  type FigureSpec
} from "@/lib/figure-types"
import { createResearchInputs } from "@/lib/research-inputs"
import { persistSessionFigureImage } from "@/lib/research-archive"
import en from "@/public/locales/en/translation.json"
import zh from "@/public/locales/zh/translation.json"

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
jest.mock("@/lib/research-archive", () => ({
  persistSessionFigureImage: jest.fn()
}))
jest.mock("@/lib/use-figure-image-url", () => ({
  useFigureImageUrl: () => ({})
}))
jest.mock("@/lib/image-gen-settings", () => ({
  ...jest.requireActual("@/lib/image-gen-settings"),
  loadImageGenSettings: () => ({
    baseUrl: "https://example.invalid/v1",
    apiKey: "fixture",
    model: "demo",
    size: "1024x1024"
  }),
  isImageGenConfigured: () => true
}))
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }))
jest.mock("@/components/research/module-page-shell", () => ({
  ModulePageShell: ({ children }: React.PropsWithChildren) => children
}))
jest.mock("@/components/research/module-export-actions", () => ({
  ModulePageHeader: ({ actions }: { actions: React.ReactNode }) => actions,
  ModuleExportActions: () => null
}))
jest.mock("@/components/research/figure-chart-preview", () => ({
  FigureChartPreview: ({ spec }: { spec: FigureSpec["chartSpec"] }) => (
    <output>{JSON.stringify(spec?.rows)}</output>
  )
}))
let mockLocale = "en"
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: mockLocale },
    t: (key: string) =>
      key
        .split(".")
        .reduce<unknown>(
          (o, k) =>
            o && typeof o === "object"
              ? (o as Record<string, unknown>)[k]
              : undefined,
          mockLocale === "zh" ? zh : en
        ) || key
  })
}))

const fetchMock = jest.fn()
const originalFetch = global.fetch
const labels = en.research.figures
const csv = "method,score\nA,1\nB,2"
const attached: ExperimentRecord = {
  ...emptyExperiment(),
  status: "results_attached",
  resultTables: ["--- trial.csv ---\n" + csv]
}
const figure = emptyFigureSpec("en", {
  type: "experimental_results",
  claim: "Compare methods",
  layoutNotes: "An initial draft",
  deliverable: "render",
  dataPayload: csv,
  chartSpec: normalizeChartSpec(
    { chartType: "bar", xKey: "method", series: ["score"] },
    csv
  ),
  qcSuggestions: { vectorExport: true }
})

function Harness({
  initial,
  record,
  signal,
  researchInputs
}: {
  initial?: FigureSpec
  record?: ExperimentRecord
  signal?: AbortSignal
  researchInputs?: ReturnType<typeof createResearchInputs>
}) {
  const [figureSession, setFigureSession] = useState<FigureSession | null>(
    initial ? { version: 1, figures: [initial], activeId: initial.id } : null
  )
  const [figuresLoading, setFiguresLoading] = useState(false)
  const [figuresError, setFiguresError] = useState<string | null>(null)
  return (
    <ChatbotUIContext.Provider
      value={{ chatSettings: { model: "fixture" } } as never}
    >
      <CopilotContext.Provider
        value={
          {
            figureSession,
            setFigureSession,
            figuresLoading,
            setFiguresLoading,
            figuresError,
            setFiguresError,
            researchInputs,
            researchSignal: signal,
            experimentRecord: record
          } as never
        }
      >
        <FiguresResearchPage />
      </CopilotContext.Provider>
    </ChatbotUIContext.Provider>
  )
}

const button = (name: string) =>
  screen.getByRole("button", { name }) as HTMLButtonElement
const typeIn = (el: HTMLElement, value: string) =>
  fireEvent.change(el, { target: { value } })
const sent = () => JSON.parse(fetchMock.mock.calls[0][1].body)
const resolve = (data: unknown) => ({ ok: true, json: async () => data })

beforeEach(() => {
  jest.clearAllMocks()
  global.fetch = fetchMock.mockReset()
  mockLocale = "en"
})
afterEach(() => {
  global.fetch = originalFetch
})

it("keeps model suggestions separate and clears verification and chart on changing data", () => {
  render(<Harness initial={figure} />)
  expect(screen.getByText(labels.qcSuggested)).toBeTruthy()
  const checks = screen.getAllByRole("checkbox") as HTMLInputElement[]
  expect(checks.every(input => !input.checked)).toBe(true)
  expect(screen.getByText(labels.previewTitle)).toBeTruthy()
  checks.forEach(input => fireEvent.click(input))
  expect(emitPetEvent).toHaveBeenCalledTimes(1)
  expect(screen.getByText("CLEAR")).toBeTruthy()
  typeIn(screen.getByLabelText(labels.dataLabel), "")
  expect(screen.queryByText(labels.previewTitle)).toBeNull()
  expect(screen.queryByText("CLEAR")).toBeNull()
  expect(screen.getByText("BLOCK")).toBeTruthy()
  expect(checks.every(input => !input.checked)).toBe(true)
  fireEvent.click(button(labels.generate))
  expect(fetchMock).not.toHaveBeenCalled()
})

it("restores a pending hand-authored draft and requests exactly the selected table", async () => {
  const researchInputs = createResearchInputs()
  const record = {
    ...attached,
    resultTables: ["k,v\n1,55", ...attached.resultTables!]
  }
  const props = { record, researchInputs }
  const initial = render(<Harness {...props} />)
  typeIn(screen.getByLabelText(labels.claimLabel), figure.claim)
  fireEvent.click(button(labels.deliverables.render))
  expect(button(labels.importExpData).disabled).toBe(true)
  typeIn(screen.getByLabelText(labels.chooseTable), "2")
  fireEvent.click(button(labels.importExpData))
  expect(
    (screen.getByLabelText(labels.dataLabel) as HTMLTextAreaElement).value
  ).toBe(csv)
  initial.unmount()
  render(<Harness {...props} />)
  expect(screen.getByDisplayValue(figure.claim)).toBeTruthy()
  expect(
    (screen.getByLabelText(labels.dataLabel) as HTMLTextAreaElement).value
  ).toBe(csv)
  expect(
    (screen.getByLabelText(labels.chooseTable) as HTMLSelectElement).value
  ).toBe("2")
  expect(button(labels.deliverables.render).getAttribute("aria-pressed")).toBe(
    "true"
  )
  fetchMock.mockResolvedValueOnce(resolve({ figure }))
  fireEvent.click(button(labels.generate))
  await screen.findByText(labels.previewTitle)
  expect(sent().experimentTable).toEqual({
    createdAt: record.createdAt,
    index: 2
  })
  expect(sent().dataPayload).toBe(csv)
})

it("blocks a changed experiment table even when the record id is unchanged", () => {
  const linked = {
    ...figure,
    experimentTable: { createdAt: attached.createdAt, index: 1 }
  }
  const { rerender } = render(<Harness initial={linked} record={attached} />)
  expect(screen.getByText(labels.previewTitle)).toBeTruthy()
  rerender(
    <Harness
      initial={linked}
      record={{ ...attached, resultTables: ["method,score\nA,5"] }}
    />
  )
  expect(screen.queryByText(labels.previewTitle)).toBeNull()
  expect(screen.getByText("BLOCK")).toBeTruthy()
  fireEvent.click(button(labels.generate))
  expect(fetchMock).not.toHaveBeenCalled()
})

it.each(["draft", "recipe_locked", "stale"])(
  "excludes %s observations at the handoff boundary",
  async state => {
    const record =
      state === "stale"
        ? { ...attached, ideaConfirmedAt: "stale" }
        : { ...attached, status: state as ExperimentRecord["status"] }
    render(<Harness record={record} />)
    fireEvent.click(button(labels.deliverables.render))
    expect(button(labels.importExpData).disabled).toBe(true)
    fireEvent.click(button(labels.deliverables.design))
    typeIn(screen.getByLabelText(labels.claimLabel), "A workflow")
    fetchMock.mockResolvedValueOnce(
      resolve({ figure: emptyFigureSpec("en", { claim: "A workflow" }) })
    )
    fireEvent.click(button(labels.generate))
    await waitFor(() => expect(toast.success).toHaveBeenCalled())
    expect(sent().experimentRecord?.resultTables).toBeUndefined()
    if (state === "stale") expect(sent().experimentRecord).toBeUndefined()
  }
)

it.each(["design", "ai_image", "polish"])(
  "ignores a late %s response after changing archives",
  async kind => {
    const controller = new AbortController()
    render(<Harness signal={controller.signal} />)
    typeIn(screen.getByLabelText(labels.claimLabel), "The author-owned claim")
    if (kind !== "design") fireEvent.click(button(labels.deliverables.ai_image))
    let finish!: (v: unknown) => void
    fetchMock.mockReturnValueOnce(
      new Promise(r => {
        finish = r
      })
    )
    fireEvent.click(
      button(
        kind === "design"
          ? labels.generate
          : kind === "polish"
            ? labels.polishPrompt
            : labels.generateImage
      )
    )
    expect(fetchMock.mock.calls[0][1].signal).toBe(controller.signal)
    controller.abort()
    await act(async () =>
      finish(
        resolve({ figure, imageUrl: "https://example.invalid/figure.png" })
      )
    )
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
    expect(persistSessionFigureImage).not.toHaveBeenCalled()
    expect(screen.queryByText(labels.previewTitle)).toBeNull()
  }
)

it("labels author-editable text and advisory QC in Chinese", () => {
  mockLocale = "zh"
  const copy = zh.research.figures
  render(
    <Harness
      initial={{ ...figure, auditNotes: "核对字号", captionDraft: "表格概述" }}
    />
  )
  expect(screen.getByLabelText(copy.layoutTitle)).toBeTruthy()
  expect(screen.getByLabelText(copy.captionTitle)).toBeTruthy()
  expect(screen.getByLabelText(copy.qc.vectorExport)).toBeTruthy()
  expect(screen.getByText(copy.auditNotes)).toBeTruthy()
  expect(screen.getByText(copy.qcAuthorHint)).toBeTruthy()
})
