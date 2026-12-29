import { useContext } from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import { CopilotContext } from "@/context/copilot-context"
import { CitationPanel } from "@/components/research/citation-panel"
import { normalizeLiteratureResult } from "@/lib/literature-result"
import { bindCitationSource, packetSources } from "@/lib/research-citations"
import { emptyWritingBundle } from "@/lib/writing-types"
import study from "../fixtures/research-study.json"

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "en" } })
}))

const current = normalizeLiteratureResult({
  papers: [
    {
      ...study.paper,
      authors: study.paper.authors.map(a => a.name),
      id: "P1",
      evidenceLevel: "L2",
      code: null,
      summary: "Generated summary"
    }
  ]
})
const source = packetSources(current)[0]
const previous = {
  ...source,
  title: "Enabling Large Language Models to Generate Text with Citations",
  url: "https://aclanthology.org/2023.emnlp-main.398/",
  year: 2023,
  authors: ["Tianyu Gao"]
}
const bundle = emptyWritingBundle("en", {
  content: "Background [P1].",
  sources: [previous],
  evidenceMap: study.draft.evidenceMap as NonNullable<
    ReturnType<typeof emptyWritingBundle>["evidenceMap"]
  >,
  publicationMode: "final"
})

function Panel({
  data = bundle,
  bind
}: {
  data?: typeof bundle
  bind?: (value: typeof source) => void
}) {
  const base = useContext(CopilotContext)
  return (
    <CopilotContext.Provider value={{ ...base, literatureReview: current }}>
      <CitationPanel bundle={data} onBind={bind} />
    </CopilotContext.Provider>
  )
}

afterEach(() => jest.restoreAllMocks())

it("keeps versions separate, requires confirmation and invalidates only superseded evidence", () => {
  const confirm = jest
    .spyOn(window, "confirm")
    .mockReturnValueOnce(false)
    .mockReturnValueOnce(true)
  const bind = jest.fn()
  render(<Panel bind={bind} />)
  fireEvent.click(screen.getByText(/^Citations/))
  expect(screen.getByText(previous.title).getAttribute("href")).toEqual(
    previous.url
  )
  expect(screen.getByText(source.title).getAttribute("href")).toEqual(
    source.url
  )
  expect(screen.queryByText(study.paper.abstract)).toBeNull()
  const action = screen.getByRole("button", { name: "Review and link [P1]" })
  fireEvent.click(action)
  expect(bind).not.toHaveBeenCalled()
  fireEvent.click(action)
  expect(confirm).toHaveBeenCalledWith(
    expect.stringContaining(study.paper.title)
  )
  expect(bind).toHaveBeenCalledWith(source)
  const next = bindCitationSource(bundle, source)
  expect(next.sources).toEqual([source])
  expect(next.publicationMode).toBe("draft")
  expect(next.evidenceMap?.map(e => e.source)).toEqual(["table:1"])
  expect(bundle.sources).toEqual([previous])
  expect(bundle.evidenceMap).toHaveLength(2)
})

it("offers no rebinding from a read-only view or an unseen label", () => {
  render(<Panel />)
  fireEvent.click(screen.getByText(/^Citations/))
  expect(screen.queryByRole("button")).toBeNull()
  expect(screen.getByText(/Check and link the source in Writing/)).toBeTruthy()
  expect(bindCitationSource(bundle, { ...source, id: "P9" })).toBe(bundle)
})

it("shows the matching retrieved abstract without substituting generated text", () => {
  render(<Panel data={{ ...bundle, sources: [source] }} />)
  fireEvent.click(screen.getByText(/^Citations/))
  fireEvent.click(screen.getByText("Read retrieved abstract"))
  expect(screen.getByText(study.paper.abstract)).toBeTruthy()
  expect(screen.queryByText("Generated summary")).toBeNull()
})

it("keeps unbound legacy labels visible but never links them automatically", () => {
  render(
    <Panel
      data={{ ...bundle, content: "Prior [P1], [P8].", sources: undefined }}
      bind={jest.fn()}
    />
  )
  fireEvent.click(screen.getByText(/0\/2/))
  expect(screen.getAllByText("No unique source in this version.")).toHaveLength(
    2
  )
  expect(screen.getAllByRole("button")).toHaveLength(1)
})
