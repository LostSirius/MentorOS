/** @jest-environment node */

import { NextRequest } from "next/server"
import { POST } from "@/app/api/review/route"
import { emptyExperiment } from "@/lib/experiment-types"
import { REVIEW_TEXT_LIMIT } from "@/lib/review-evidence"
import {
  computeReadiness,
  emptyReviewReport,
  normalizeReviewSession,
  refreshReview,
  REVIEW_DIMENSIONS,
  reviewForManuscript,
  reviewToMarkdown,
  type ReviewReport
} from "@/lib/review-types"
import { emptyWritingBundle } from "@/lib/writing-types"

const quote = "The protocol separates validation and test cases."
const manuscript =
  quote + " We describe a held-out analysis for the proposed scoring rule."
const finding = {
  id: "C1",
  severity: "INFO",
  dimension: "macro_logic",
  detail: "The split is specified.",
  quote
}
const good = {
  checklist: [finding],
  perspectives: ["Methods", "Evidence", "Devil's Advocate"].map(name => ({
    name,
    questions: ["How was the split chosen?"]
  })),
  dimensionScores: Object.fromEntries(REVIEW_DIMENSIONS.map(dim => [dim, 8])),
  overall: 8,
  decisionTendency: "accept",
  rankedWeaknesses: ["Clarify the selection of the split."]
}
const source = {
  id: "P1",
  title:
    "Can large language models provide useful feedback on research papers? A large-scale empirical analysis",
  url: "https://doi.org/10.48550/arXiv.2310.01783",
  authors: ["Weixin Liang"],
  year: 2023,
  level: "L2" as const
}
const request = (extra: object = {}) =>
  new NextRequest("http://localhost/api/review", {
    method: "POST",
    body: JSON.stringify({
      provider: "ollama",
      chatSettings: { model: "mock" },
      manuscript,
      ...extra
    })
  })
const originalFetch = global.fetch
const fetchMock = jest.fn()
beforeEach(() => {
  global.fetch = fetchMock.mockReset()
})
afterEach(() => {
  global.fetch = originalFetch
})

function model(value: unknown) {
  fetchMock.mockImplementationOnce(async (url: string) => {
    if (!url.endsWith("/api/chat")) throw new Error("Unexpected endpoint")
    const content = typeof value === "string" ? value : JSON.stringify(value)
    return Response.json({ message: { content } })
  })
}

async function run(
  value: unknown = good,
  extra: object = {}
): Promise<ReviewReport> {
  model(value)
  const res = await POST(request(extra))
  expect(res.status).toBe(200)
  return (await res.json()).report
}
function messages() {
  return JSON.parse(fetchMock.mock.calls[0][1].body).messages
}

test.each([{}, [], null, 4, " ".repeat(100), "-".repeat(100), "Too short"])(
  "invalid input does not reach a provider %#",
  async manuscript => {
    const res = await POST(request({ manuscript, locale: "zh-CN" }))
    expect(res.status).toBe(400)
    expect((await res.json()).message).toMatch(/正文/)
    expect(fetchMock).not.toHaveBeenCalled()
  }
)

test.each([
  "PRIVATE_RESPONSE {",
  {},
  { overall: 10, perspectives: [{}] },
  { checklist: [] },
  { checklist: [null] },
  { checklist: [{ severity: "CRITICAL" }, finding] },
  { checklist: [{ ...finding, detail: {} }] },
  { checklist: [{ ...finding, detail: "   " }] },
  { checklist: [{ ...finding, severity: "unknown" }] },
  { checklist: [finding, finding] }
])(
  "does not manufacture a report on malformed or empty output %#",
  async output => {
    model(output)
    const res = await POST(request({ locale: "zh" }))
    expect(res.status).toBe(502)
    const body = await res.json()
    expect(body.report).toBeUndefined()
    expect(body.message).toMatch(/审稿/)
    expect(body.message).not.toContain("PRIVATE_RESPONSE")
  }
)

it("sends the manuscript once, keeps the methods in the system prompt and never promotes model gates", async () => {
  const report = await run(
    {
      ...good,
      gates: [{ id: "fake", severity: "BLOCK" }],
      readiness: "red",
      sources: [source],
      manuscriptId: "model",
      coverage: { truncated: true }
    },
    {
      locale: "zh-CN",
      writingSession: { history: [{ content: "OLD_PROSE" }] },
      ideaCard: { title: "OLD_IDEA" },
      figureSession: { figures: [{ caption: "OLD_FIGURE" }] }
    }
  )
  expect(fetchMock).toHaveBeenCalledTimes(1)
  const [system, user] = messages()
  expect(system.content).toContain("Severity taxonomy")
  expect(system.content).toContain("Significance and novelty")
  expect(user.content.split(manuscript)).toHaveLength(2)
  expect(user.content).toContain("Simplified Chinese")
  expect(user.content).not.toMatch(/OLD_PROSE|OLD_IDEA|OLD_FIGURE/)
  expect(report).toMatchObject({
    locale: "zh",
    sources: [],
    readiness: "green",
    coverage: {
      total: manuscript.length,
      reviewed: manuscript.length,
      truncated: false
    }
  })
  expect(report.manuscriptId).not.toBe("model")
  expect(reviewForManuscript(report, manuscript).readiness).toBe("green")
  expect(
    reviewForManuscript(report, manuscript, null, null, true).readiness
  ).toBe("red")
  expect(reviewToMarkdown(report)).toContain("审查清单")
})

it("distinguishes external citation styles from pinned project labels", async () => {
  const report = await run(good, {
    manuscript: manuscript + " Earlier work [3, 5] and \\cite{study}."
  })
  expect(report.gates).toContainEqual(
    expect.objectContaining({
      id: "g1-manual",
      severity: "WARN",
      message: expect.stringContaining("[3, 5]")
    })
  )
  expect(report.readiness).toBe("yellow")
})

it("checks an imported results section even without an explicit numerical phrase", async () => {
  const current = {
    content: manuscript,
    section: "results",
    mode: "draft_section"
  }
  const report = await run(good, { writingSession: { current } })
  expect(report.gates).toContainEqual(
    expect.objectContaining({ id: "g2-provenance", severity: "BLOCK" })
  )
})

it("keeps missing and invalid scores absent and exposes coverage gaps", async () => {
  const report = await run({
    ...good,
    overall: false,
    perspectives: [{ name: "Empty" }],
    dimensionScores: {
      macro_logic: "8",
      grammar: null,
      writing_detail: 5.5,
      latex_format: 11,
      figure_quality: true
    }
  })
  expect(report.overall).toBeUndefined()
  expect(report.dimensionScores).toEqual({ macro_logic: 8 })
  expect(report.readiness).toBe("yellow")
  expect(report.gates.map(g => g.id)).toEqual(
    expect.arrayContaining(["g6-scores", "g6-perspectives", "g6-summary"])
  )
  expect(reviewToMarkdown(report)).toContain("grammar · Unscored")
  const translated = reviewToMarkdown({ ...report, locale: "zh" })
  expect(translated).toContain("图表质量 · 未评分")
  expect(translated).toContain("LaTeX 格式、图表质量尚未评分")
  expect(translated).not.toContain("figure_quality")
  expect(normalizeReviewSession(report).current?.dimensionScores).toEqual({
    macro_logic: 8
  })
  expect(emptyReviewReport().dimensionScores).toEqual({})
  expect(computeReadiness([])).toBe("red")
})

it.each(["CRITICAL", " critical ", "BLOCK"])(
  "blocks %s after confirmations, hydration and export",
  async severity => {
    const report = await run({
      ...good,
      overall: 10,
      readiness: "green",
      checklist: [
        { ...finding, severity, suggestion: "Provide the split protocol." },
        {
          ...finding,
          id: "C2",
          severity: "MAJOR",
          suggestion: "Define the sample."
        }
      ],
      responseOutline: [
        { reviewPointId: "invalid", stance: "agree", action: "Drop this" },
        {
          reviewPointId: "C1",
          stance: "agree",
          action: "Address the split.",
          confirmed: true
        },
        { reviewPointId: "C1", stance: "agree", action: "Duplicate" }
      ]
    })
    expect(report.readiness).toBe("red")
    expect(report.overall).toBeUndefined()
    expect(report.responseOutline).toEqual([
      {
        reviewPointId: "C1",
        stance: "agree",
        action: "Address the split.",
        confirmed: false
      },
      {
        reviewPointId: "C2",
        stance: "partial",
        action: "Define the sample.",
        confirmed: false
      }
    ])
    const edited = refreshReview({
      ...report,
      responseOutline: report.responseOutline?.map(r => ({
        ...r,
        confirmed: true
      }))
    })
    expect(edited.gates.some(g => g.id === "hitl-response")).toBe(false)
    expect(edited.gates).toContainEqual(
      expect.objectContaining({ id: "g6-critical", severity: "BLOCK" })
    )
    const tampered = { ...edited, readiness: "green" as const, gates: [] }
    expect(reviewToMarkdown(tampered)).toContain("Readiness · red")
    const saved = normalizeReviewSession({
      version: 1,
      current: tampered,
      history: [tampered]
    })
    expect(saved.current?.readiness).toBe("red")
    expect(saved.history[0].readiness).toBe("red")
    expect(saved.current?.responseOutline?.[0].confirmed).toBe(true)
  }
)

it("pins draft references, lists them in Markdown, and checks text beyond the 500-character excerpt", async () => {
  const content = manuscript.repeat(6) + " Prior feedback [P1]."
  const current = emptyWritingBundle("en", { content, sources: [source] })
  const report = await run(good, {
    manuscript: content,
    writingSession: { current }
  })
  expect(report.sources).toEqual([source])
  expect(report.readiness).toBe("green")
  expect(reviewToMarkdown(report)).toContain(source.url)
  expect(reviewForManuscript(report, content, current).readiness).toBe("green")
  for (const changed of [
    { ...current, content: content.slice(0, -1) + "!" },
    { ...current, createdAt: "another version" },
    { ...current, sources: [{ ...source, title: "Different source" }] }
  ]) {
    const stale = reviewForManuscript(report, changed.content, changed)
    expect(stale.readiness).toBe("red")
    expect(stale.gates.some(g => g.id === "review-stale")).toBe(true)
  }
  const legacy = normalizeReviewSession({ ...report, manuscriptId: undefined })
  expect(legacy.current?.checklist[0].quote).toBe(quote)
  expect(legacy.current?.readiness).toBe("red")
})

it("does not borrow [P1] from a different draft and persists its BLOCK after editing the response", async () => {
  const report = await run(good, {
    manuscript: manuscript + " Related work [P1].",
    writingSession: { current: { content: "other paper", sources: [source] } }
  })
  expect(messages()[1].content).not.toContain(source.title)
  expect(report.sources).toEqual([])
  const edited = refreshReview({ ...report, responseOutline: [] })
  expect(edited.gates).toContainEqual(
    expect.objectContaining({
      id: "g1-citation-source",
      severity: "BLOCK",
      message: expect.stringContaining("[P1]")
    })
  )
  expect(normalizeReviewSession(edited).current?.readiness).toBe("red")
})

it("confines quote checks to what the model saw while auditing citations in the full text", async () => {
  const text =
    manuscript.padEnd(REVIEW_TEXT_LIMIT, "x") + " Hidden suffix [P98]."
  const report = await run(
    { ...good, checklist: [{ ...finding, quote: "Hidden suffix" }] },
    { manuscript: text }
  )
  expect(messages()[1].content).not.toContain("Hidden suffix")
  expect(report.checklist[0].quote).toBeUndefined()
  expect(report.coverage).toEqual({
    reviewed: REVIEW_TEXT_LIMIT,
    total: text.length,
    truncated: true
  })
  expect(report.gates.map(g => g.id)).toEqual(
    expect.arrayContaining(["g6-coverage", "g6-quote", "g1-citation-source"])
  )
  expect(reviewToMarkdown(report)).toContain("[P98]")
  expect((await run(good, { manuscriptTruncated: true })).readiness).toBe("red")
})

const measured = manuscript + " We achieved 83% accuracy."
const record = {
  ...emptyExperiment(),
  status: "results_attached" as const,
  runLogs: ["private_header\naccuracy 83%\nprivate_footer"]
}
const draft = emptyWritingBundle("en", {
  content: measured,
  experimentCreatedAt: record.createdAt,
  evidenceMap: [
    {
      id: "E1",
      level: "L1",
      source: "log:1",
      quote: "accuracy 83%",
      supports: "test",
      cannotSupport: "causality"
    }
  ]
})

it.each([
  { ...record, status: "draft" },
  { ...record, status: "recipe_locked" },
  { ...record, ideaConfirmedAt: "previous idea" },
  { ...record, createdAt: "another record" },
  { ...record, runLogs: ["[File: empty.csv]"] }
])(
  "excludes unattached or stale records and blocks unsupported result claims %#",
  async experimentRecord => {
    const report = await run(good, {
      manuscript: measured,
      writingSession: { current: draft },
      experimentRecord
    })
    expect(messages()[1].content).toContain('"hasResults":false')
    expect(messages()[1].content).not.toContain("accuracy 83%")
    expect(report.gates).toContainEqual(
      expect.objectContaining({ id: "g2-provenance", severity: "BLOCK" })
    )
    expect(report.readiness).toBe("red")
  }
)

it("passes only matched excerpts and invalidates old results when attachments change", async () => {
  const report = await run(good, {
    manuscript: measured,
    writingSession: { current: draft },
    experimentRecord: record
  })
  expect(messages()[1].content).toContain('"quote":"accuracy 83%"')
  expect(messages()[1].content).not.toContain("private_header")
  expect(reviewForManuscript(report, measured, draft, record).readiness).toBe(
    "green"
  )
  expect(
    reviewForManuscript(report, measured, draft, {
      ...record,
      runLogs: ["accuracy 38%"]
    }).readiness
  ).toBe("red")
})
