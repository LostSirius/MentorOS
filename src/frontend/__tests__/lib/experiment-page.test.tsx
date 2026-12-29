import { ExperimentResearchPage } from "@/components/research/experiment-research-page"
import { ChatbotUIContext } from "@/context/context"
import { CopilotContext } from "@/context/copilot-context"
import { emitPetEvent } from "@/lib/desktop-pet/events"
import { emptyExperiment, type ExperimentRecord } from "@/lib/experiment-types"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { useState } from "react"
import { toast } from "sonner"

jest.mock("@/context/context", () => ({
  ChatbotUIContext: require("react").createContext({})
}))
jest.mock("@/context/copilot-context", () => ({
  CopilotContext: require("react").createContext({})
}))
jest.mock("@/lib/copilot-generator", () => ({
  resolveModelProvider: () => ({ provider: "mock" })
}))
jest.mock("@/lib/desktop-pet/events", () => ({ emitPetEvent: jest.fn() }))
jest.mock("sonner", () => ({
  toast: { success: jest.fn(), message: jest.fn(), error: jest.fn() }
}))
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "en" },
    t: (s: string, data?: { field: string }) =>
      s === "research.experiment.removeEntry" ? "Remove " + data?.field : s
  })
}))
jest.mock("@/components/research/module-page-shell", () => ({
  ModulePageShell: ({ children }: React.PropsWithChildren) => children
}))
jest.mock("@/components/research/module-export-actions", () => ({
  ModulePageHeader: () => null,
  ModuleExportActions: () => null
}))

const originalFetch = global.fetch
const fetchMock = jest.fn()
const recipe: ExperimentRecord = {
  ...emptyExperiment(),
  hypotheses: ["A wins"],
  baselines: [{ name: "B", why: "strong" }],
  datasets: ["D"],
  metrics: ["time"],
  failureCriteria: "No gain",
  runLogs: ["original", "second"],
  status: "interpreted",
  interpretation: {
    hypothesisOutcomes: [],
    claimChecks: [],
    summary: "Old conclusion"
  }
}

function Harness({ initial = recipe }: { initial?: ExperimentRecord }) {
  const [experimentRecord, setExperimentRecord] = useState(initial)
  const [experimentLoading, setExperimentLoading] = useState(false)
  const [experimentError, setExperimentError] = useState<string | null>(null)
  return (
    <ChatbotUIContext.Provider
      value={{ chatSettings: { model: "mock" } } as never}
    >
      <CopilotContext.Provider
        value={
          {
            experimentRecord,
            setExperimentRecord,
            experimentLoading,
            setExperimentLoading,
            experimentError,
            setExperimentError,
            ideaCard: { title: "Unconfirmed idea" }
          } as never
        }
      >
        <ExperimentResearchPage />
      </CopilotContext.Provider>
    </ChatbotUIContext.Provider>
  )
}

const control = (name: string) =>
  screen.getByText("research.experiment." + name)
const input = (label: string) =>
  screen.getByLabelText(label) as HTMLTextAreaElement
const button = (name: string) =>
  control(name).closest("button") as HTMLButtonElement

beforeEach(() => {
  jest.clearAllMocks()
  global.fetch = fetchMock.mockReset()
})
afterEach(() => {
  jest.restoreAllMocks()
  global.fetch = originalFetch
})

it("clears edits literally, removes only the selected file and prevents interpreting empty inputs", () => {
  render(<Harness />)
  expect(input("log:2").value).toBe("second")
  fireEvent.click(screen.getByRole("button", { name: "Remove log:1" }))
  expect(input("log:1").value).toBe("second")
  expect(screen.queryByText("Old conclusion")).toBeNull()
  expect(control("status.recipe_locked")).toBeTruthy()
  expect(control("pendingResults")).toBeTruthy()
  fireEvent.change(input("log:1"), { target: { value: "" } })
  expect(input("log:1").value).toBe("")
  expect(button("interpret").disabled).toBe(true)
  expect(button("attachResults").disabled).toBe(true)
})

it("keeps the record when unlock is cancelled, then detaches it after confirmation", () => {
  const confirm = jest
    .spyOn(window, "confirm")
    .mockReturnValueOnce(false)
    .mockReturnValueOnce(true)
  render(<Harness />)
  fireEvent.click(button("unlock"))
  expect(screen.getByText("Old conclusion")).toBeTruthy()
  expect(input("log:1").value).toBe("original")
  fireEvent.click(button("unlock"))
  expect(control("status.draft")).toBeTruthy()
  expect(input("log:1").value).toBe("")
  fireEvent.click(button("lock"))
  expect(button("interpret").disabled).toBe(true)
  expect(emitPetEvent).not.toHaveBeenCalled()
  expect(confirm).toHaveBeenCalledTimes(2)
})

it("does not mark a failed interpretation as a success or lose user text", async () => {
  fetchMock.mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      record: {
        ...recipe,
        status: "results_attached",
        interpretation: undefined
      },
      warning: "Check the attached rows"
    })
  })
  render(<Harness />)
  fireEvent.click(button("interpret"))
  await screen.findByText("Check the attached rows")
  expect(control("status.results_attached")).toBeTruthy()
  expect(input("log:2").value).toBe("second")
  expect(emitPetEvent).not.toHaveBeenCalled()
  expect(toast.success).not.toHaveBeenCalled()
  const payload = JSON.parse(fetchMock.mock.calls[0][1].body)
  expect(payload.record.status).toBe("results_attached")
  expect(payload.record.interpretation).toBeUndefined()
  expect(payload.ideaCard).toBeUndefined()
})

it("imports only readable files, supports removal and keeps manual text independent", async () => {
  const { container } = render(
    <Harness
      initial={{
        ...recipe,
        status: "recipe_locked",
        interpretation: undefined,
        runLogs: ["manual"]
      }}
    />
  )
  const files = [
    { name: "empty.log", type: "text/plain", text: async () => " " },
    { name: "timings.csv", type: "text/csv", text: async () => "A,2\nB,3" }
  ]
  fireEvent.change(container.querySelectorAll('input[type="file"]')[1], {
    target: { files }
  })
  await waitFor(() => expect(input("table:1").value).toContain("timings.csv"))
  expect(toast.error).toHaveBeenCalledWith("research.experiment.fileFail")
  expect(screen.queryByLabelText("log:2")).toBeNull()
  fireEvent.click(button("attachResults"))
  expect(control("status.results_attached")).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: "Remove table:1" }))
  expect(input("table:1").value).toBe("")
  expect(input("log:1").value).toBe("manual")
})

it("retains the last observation of a long log and rejects partial result tables", async () => {
  const { container } = render(
    <Harness
      initial={{
        ...recipe,
        status: "recipe_locked",
        runLogs: [],
        interpretation: undefined
      }}
    />
  )
  const file = {
    name: "metrics.log",
    type: "text/plain",
    text: async () => "L".repeat(20000) + "final: 5"
  }
  fireEvent.change(container.querySelectorAll('input[type="file"]')[1], {
    target: {
      files: [
        file,
        {
          name: "large.csv",
          type: "text/csv",
          text: async () => "name,score\n" + "A,1\n".repeat(10000)
        }
      ]
    }
  })
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(
      "research.experiment.resultTooLong"
    )
  )
  expect(input("log:1").value).toContain("final: 5")
  expect(input("table:1").value).toBe("")
  fireEvent.click(button("attachResults"))
  expect(input("log:1").value).toContain("final: 5")
})

it("rejects an unconfirmed idea but lets the author draft manually and keeps the prior record on failure", async () => {
  jest.spyOn(window, "confirm").mockReturnValue(true)
  fetchMock.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ record: emptyExperiment(), warning: "Template" })
  })
  render(<Harness />)
  fireEvent.click(button("importIdea"))
  expect(toast.error).toHaveBeenCalledWith(
    "research.experiment.toastUnconfirmedIdea"
  )
  fireEvent.change(
    screen.getByPlaceholderText("research.experiment.seedPlaceholder"),
    {
      target: { value: "manual" }
    }
  )
  fireEvent.click(button("draft"))
  await waitFor(() => expect(toast.message).toHaveBeenCalledWith("Template"))
  const payload = JSON.parse(fetchMock.mock.calls[0][1].body)
  expect(payload.ideaCard).toBeUndefined()
  expect(payload.ideaText).toBe("manual")
  expect(screen.getByText("Old conclusion")).toBeTruthy()
})

it("keeps names for locked plan fields and row controls", () => {
  render(<Harness />)
  expect(
    screen.getByRole("textbox", { name: "research.experiment.hypotheses 1" })
  ).toBeTruthy()
  expect(
    screen.getByRole("combobox", {
      name: "research.experiment.evidenceLevel 1"
    })
  ).toBeTruthy()
  expect(
    screen.getByRole("button", { name: "Remove research.experiment.metrics 1" })
  ).toBeTruthy()
})
