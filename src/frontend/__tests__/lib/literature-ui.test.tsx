import { useContext, useState, type ReactNode } from "react"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { ChatbotUIContext } from "@/context/context"
import {
  CopilotContext,
  type LiteratureReviewResult
} from "@/context/copilot-context"
import { LiteratureResearchPage } from "@/components/research/literature-research-page"
import { LiteratureReviewCanvas } from "@/components/copilot/literature-review-canvas"
import { citedText } from "@/components/research/literature-evidence"
import {
  literatureMarkdown,
  normalizeLiteratureResult
} from "@/lib/literature-result"
import { exportTextArtifact } from "@/lib/research-export"

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } })
}))
jest.mock("@/lib/copilot-generator", () => ({
  resolveModelProvider: () => ({ provider: "ollama" })
}))
jest.mock("@/lib/desktop-pet/events", () => ({ emitPetEvent: jest.fn() }))
jest.mock("@/lib/research-export", () => ({
  exportTextArtifact: jest.fn(async () => true),
  stampFilename: (key: string, ext: string) => key + "." + ext
}))
jest.mock("sonner", () => ({
  toast: { info: jest.fn(), error: jest.fn(), success: jest.fn() }
}))

const record = {
  id: "P1",
  title:
    "PRISMA-S: an extension to the PRISMA Statement for Reporting Literature Searches in Systematic Reviews",
  url: "https://doi.org/10.1186/s13643-020-01542-z",
  year: 2021,
  authors: ["Melissa L. Rethlefsen"],
  evidenceLevel: "L2" as const,
  summary: "A reporting checklist [P1].",
  abstract: "Fixture abstract for UI testing",
  code: null
}

const packet = normalizeLiteratureResult({
  version: 1,
  topic: "Search reporting",
  createdAt: "2025-01-01T00:00:00.000Z",
  locale: "en",
  papers: [record],
  evidence: {
    retrievedAt: "2025-01-01T00:00:00.000Z",
    source: "Crossref",
    papers: [record],
    searches: [
      {
        source: "Crossref",
        query: "literature searches",
        count: 1,
        status: "ok"
      }
    ]
  },
  gates: [{ id: "G3.Citation", severity: "INFO", message: "Check source." }],
  researchQuestions: [
    { id: "RQ1", text: "What is covered?", locked: true },
    { id: "RQ2", text: "What is missing?", locked: true }
  ],
  review: {
    abstract: "A checklist [P1].",
    sections: [{ heading: "Review", content: "Methods [P1]." }],
    gaps: [],
    futureDirections: [],
    answersToRQs: [{ questionId: "RQ1", answer: "Literature searches [P1]." }]
  },
  references: ["[P1] " + record.title + " " + record.url]
})

function Shell({
  initial,
  children
}: {
  initial: LiteratureReviewResult | null
  children: ReactNode
}) {
  const copilot = useContext(CopilotContext)
  const settings = useContext(ChatbotUIContext)
  const [literatureReview, setLiteratureReview] = useState(initial)
  const [literatureReviewError, setLiteratureReviewError] = useState<
    string | null
  >(null)
  return (
    <ChatbotUIContext.Provider
      value={{
        ...settings,
        chatSettings: { ...settings.chatSettings!, model: "test-model" }
      }}
    >
      <CopilotContext.Provider
        value={{
          ...copilot,
          literatureReview,
          setLiteratureReview,
          literatureReviewError,
          setLiteratureReviewError
        }}
      >
        {children}
        <output data-testid="packet">{JSON.stringify(literatureReview)}</output>
      </CopilotContext.Provider>
    </ChatbotUIContext.Provider>
  )
}

const savedFetch = global.fetch
const current = () =>
  JSON.parse(screen.getByTestId("packet").textContent || "null")
afterEach(() => {
  global.fetch = savedFetch
  jest.clearAllMocks()
})

it("retains the source ledger, locked questions and gates in both exports", async () => {
  render(
    <Shell initial={packet}>
      <LiteratureResearchPage />
    </Shell>
  )
  expect(
    screen
      .getByText("research.literature.tabs.review")
      .closest("button")
      ?.getAttribute("aria-pressed")
  ).toBe("true")
  expect(screen.getByText("Research questions and answers")).toBeTruthy()
  const links = screen.getAllByRole("link", { name: /\[P1\]/ })
  expect(links.length).toBeGreaterThan(1)
  expect(links.every(link => link.getAttribute("href") === record.url)).toBe(
    true
  )
  fireEvent.click(screen.getByText("research.literature.papersTabCount"))
  expect(screen.getByText("Retrieved abstract")).toBeTruthy()
  expect(screen.getByText(record.abstract)).toBeTruthy()
  fireEvent.click(screen.getByText("JSON"))
  fireEvent.click(screen.getByText("MD"))
  const calls = (exportTextArtifact as jest.Mock).mock.calls
  expect(JSON.parse(calls[0][0].content)).toEqual(packet)
  expect(calls[1][0].content).toContain("G3.Citation")
  expect(calls[1][0].content).toContain("RQ1 (locked)")
  expect(calls[1][0].content).toContain(record.url)
  expect(calls[1][0].content).toContain("Crossref · 1 · literature searches")
  expect(literatureMarkdown(packet, true)).toContain("作者尚未确认结论")
})

it("initially shows a citable thread and keeps the user-selected report tab", () => {
  const withThread = {
    ...packet,
    lineage: { narrative: "Search records [P1].", threads: [] }
  }
  render(
    <Shell initial={withThread}>
      <LiteratureResearchPage />
    </Shell>
  )
  expect(screen.getByText(/Search records/, { selector: "p" })).toBeTruthy()
  fireEvent.click(screen.getByText("research.literature.tabs.review"))
  fireEvent.click(screen.getByLabelText(/I checked the sources/))
  expect(screen.getByText("Research questions and answers")).toBeTruthy()
})

it("keeps human acceptance reversible and resets it on a new retrieval", async () => {
  const request = jest
    .fn()
    .mockResolvedValue({ ok: true, json: async () => packet })
  global.fetch = request
  render(
    <Shell initial={packet}>
      <LiteratureResearchPage />
    </Shell>
  )
  const checkbox = screen.getByLabelText(/I checked the sources/)
  fireEvent.click(checkbox)
  expect(current().acceptedAt).toMatch(/^\d{4}-/)
  fireEvent.click(checkbox)
  expect(current().acceptedAt).toBeUndefined()
  fireEvent.click(checkbox)
  fireEvent.click(screen.getByText("research.literature.run"))
  await waitFor(() => expect(current().acceptedAt).toBeUndefined())
  const [, init] = request.mock.calls[0]
  const body = JSON.parse(String(init.body))
  expect(body.acceptedAt).toBeUndefined()
  expect(
    body.researchQuestions.every((q: { locked: boolean }) => q.locked)
  ).toBe(true)
})

it("shows the failed search log separately and keeps the prior survey intact", async () => {
  const send = jest.fn().mockResolvedValue({
    ok: false,
    status: 503,
    json: async () => ({
      message: "Indexes unavailable",
      searches: [
        {
          source: "OpenAlex",
          status: "error",
          httpStatus: 429,
          count: 0,
          query: "Another query"
        }
      ]
    })
  })
  global.fetch = send
  render(
    <Shell initial={packet}>
      <LiteratureResearchPage />
    </Shell>
  )
  const bypass = screen.getByLabelText(
    /Bypass the one-hour/
  ) as HTMLInputElement
  fireEvent.click(bypass)
  fireEvent.click(screen.getByText("research.literature.run"))
  expect((await screen.findByRole("alert")).textContent).toBe(
    "Indexes unavailable"
  )
  expect(JSON.parse(send.mock.calls[0][1].body).refreshSources).toBe(true)
  expect(bypass.checked).toBe(false)
  expect(screen.getByText(/rate limited .*429/)).toBeTruthy()
  expect(screen.getByText(/still use the previous survey/)).toBeTruthy()
  expect(current()).toEqual(packet)
})

it("blocks acceptance for missing or blocking gates and unlocks questions when the topic changes", () => {
  const blocked = {
    ...packet,
    gates: [
      { id: "G3.Citation", severity: "BLOCK" as const, message: "Check again." }
    ]
  }
  render(
    <Shell initial={blocked}>
      <LiteratureResearchPage />
    </Shell>
  )
  expect(
    (screen.getByLabelText(/I checked the sources/) as HTMLInputElement)
      .disabled
  ).toBe(true)
  expect((screen.getByLabelText("RQ1") as HTMLInputElement).disabled).toBe(true)
  fireEvent.change(
    screen.getByPlaceholderText("research.literature.topicPlaceholder"),
    { target: { value: "Deduplication" } }
  )
  expect((screen.getByLabelText("RQ1") as HTMLInputElement).disabled).toBe(
    false
  )
  expect((screen.getByLabelText("RQ1") as HTMLInputElement).value).toContain(
    "Deduplication"
  )
})

it("preserves the ledger when a packet comes from the older canvas", async () => {
  const request = jest
    .fn()
    .mockResolvedValue({ ok: true, json: async () => packet })
  global.fetch = request
  render(
    <Shell initial={null}>
      <LiteratureReviewCanvas />
    </Shell>
  )
  fireEvent.change(
    screen.getByPlaceholderText("research.literature.topicPlaceholder"),
    { target: { value: packet.topic } }
  )
  fireEvent.click(screen.getByText("research.literature.run"))
  await waitFor(() => expect(current()).toEqual(packet))
  expect(screen.getByText("Research questions and answers")).toBeTruthy()
})

it("does not infer a source abstract from an old summary or turn arbitrary archived URLs into links", () => {
  const { abstract, evidenceLevel, ...legacy } = record
  const archive = normalizeLiteratureResult({
    papers: [{ ...legacy, url: "javascript:alert(1)" }]
  })
  expect(archive.papers[0].abstract).toBeUndefined()
  expect(archive.papers[0].evidenceLevel).toBeUndefined()
  render(<p>{citedText("Inspect [P1] [P2]", archive.papers)}</p>)
  expect(screen.queryByRole("link")).toBeNull()
  expect(screen.getByText("Inspect [P1] [P2]")).toBeTruthy()
})
