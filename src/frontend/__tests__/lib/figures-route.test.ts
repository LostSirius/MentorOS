/** @jest-environment node */

import { NextRequest } from "next/server"
import { POST } from "@/app/api/figures/route"
import { POST as imagePOST } from "@/app/api/figures/image/route"
import { DEFAULT_IMAGE_GEN_SETTINGS } from "@/lib/image-gen-settings"
import { emptyExperiment } from "@/lib/experiment-types"
import { emptyFigureSpec, emptyQc } from "@/lib/figure-types"

const source = "method,score\nA,0.81\nB,0.76"
const record = {
  ...emptyExperiment(),
  status: "results_attached",
  resultTables: [`--- trial.csv ---\n${source}`]
}
const payload = {
  type: "experimental_results",
  claim: "Compare two methods",
  deliverable: "render",
  provider: "ollama",
  chatSettings: { model: "test-only" }
}
const chart = { chartType: "bar", xKey: "method", series: [{ key: "score" }] }

function request(extra: object = {}) {
  return new NextRequest("http://localhost/api/figures", {
    method: "POST",
    body: JSON.stringify({ ...payload, ...extra })
  })
}

const fetchMock = jest.fn()
const originalFetch = global.fetch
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

it("honours the author's selection, rebuilds all rows, strips invented labels, and separates QC", async () => {
  const all = Object.fromEntries(Object.keys(emptyQc()).map(k => [k, true]))
  model({
    type: "motivated_example",
    claim: "Rewritten!",
    deliverable: "code",
    codeArtifact: "wrong",
    layoutNotes: "Use a grouped comparison",
    captionDraft: "A scored 0.81",
    chartSpec: {
      ...chart,
      rows: [{ method: "C", score: 99 }],
      title: "Healthy!",
      yLabel: "% increase",
      series: [{ key: "score", label: "Percent", color: "red" }]
    },
    qcSuggestions: all,
    qc: all,
    qcSource: "author",
    gates: [{ severity: "CLEAR" }]
  })
  const response = await POST(
    request({
      experimentRecord: record,
      existing: { id: "f1", qc: all, qcSource: "author" }
    })
  )
  const { figure } = await response.json()
  expect(response.status).toBe(200)
  expect(figure).toMatchObject({
    id: "f1",
    type: payload.type,
    claim: payload.claim,
    deliverable: "render",
    dataPayload: source,
    experimentTable: { createdAt: record.createdAt, index: 1 },
    qcSuggestions: all,
    qc: emptyQc()
  })
  expect(figure.chartSpec).toEqual({
    ...chart,
    xLabel: "method",
    yLabel: "score",
    series: [{ key: "score", label: "score" }],
    rows: [
      { method: "A", score: 0.81 },
      { method: "B", score: 0.76 }
    ]
  })
  expect(figure.codeArtifact).toBeUndefined()
  expect(figure.gates).toEqual([
    expect.objectContaining({ id: "qc-incomplete", severity: "WARN" })
  ])
  const body = JSON.parse(fetchMock.mock.calls[0][1].body)
  expect(body.messages[1].content).toContain("numericColumns")
  expect(body.messages[1].content).toContain(
    '"requiredAxes":{"xKey":"method","series":[{"key":"score"}]}'
  )
  expect(body.messages[1].content).not.toContain("0.81")
  expect(body.messages[0].content).toContain(
    "An audit provides recommendations only"
  )
})

it.each([
  { claim: 42 },
  { claim: "   " },
  { dataPayload: "n,n\nx,1" },
  { dataPayload: "a,b\nx,1\nY" },
  { dataPayload: "a,b\nx,NaN" },
  {
    dataPayload: "x,y\n1,3",
    experimentTable: { createdAt: record.createdAt, index: 1 },
    experimentRecord: record
  },
  { experimentRecord: { ...record, status: "draft" } },
  { experimentRecord: { ...record, status: "recipe_locked" } },
  { experimentRecord: { ...record, ideaConfirmedAt: "old-study" } },
  { experimentRecord: { ...record, resultTables: [], runLogs: ["scores"] } },
  { experimentRecord: { ...record, resultTables: [source, source] } }
])(
  "rejects invalid or ambiguous source before requesting a model %#",
  async extra => {
    const response = await POST(request({ ...extra, locale: "zh-CN" }))
    expect(response.status).toBe(400)
    expect((await response.json()).message).toMatch(/[\u4e00-\u9fff]/)
    expect(fetchMock).not.toHaveBeenCalled()
  }
)

it("keeps unattached text out of design prompts and surfaces missing provenance", async () => {
  model({ layoutNotes: "Plan panels" })
  const res = await POST(
    request({
      deliverable: "design",
      experimentRecord: { ...record, status: "draft", runLogs: ["PRIVATE_LOG"] }
    })
  )
  const { figure } = await res.json()
  expect(figure.gates).toContainEqual(
    expect.objectContaining({ id: "g2-invented-numbers" })
  )
  const prompt = JSON.parse(fetchMock.mock.calls[0][1].body).messages[1].content
  expect(prompt).toContain("HAS EXPERIMENT RESULTS: no")
  expect(prompt).not.toMatch(/PRIVATE_LOG|trial\.csv|0\.81/)
})

it.each([
  "broken {",
  { chartSpec: { ...chart, xKey: "missing" } },
  { chartSpec: { ...chart, xKey: "score" } },
  { chartSpec: chart, captionDraft: "A gained 88%" },
  { chartSpec: { ...chart, series: ["not a column"] } },
  { chartSpec: { ...chart, chartType: "scatter" } },
  { codeArtifact: "print(123)" }
])("rejects unusable model output or unsupported numbers %#", async result => {
  model(result)
  const res = await POST(request({ dataPayload: source }))
  expect(res.status).toBe(502)
  expect((await res.json()).figure).toBeUndefined()
})

it("audits without replacing the figure, its caption, or checked items", async () => {
  const existing = emptyFigureSpec("en", {
    ...payload,
    deliverable: "render",
    type: "experimental_results",
    layoutNotes: "My design",
    dataPayload: source,
    captionDraft: "My caption",
    chartSpec: { ...chart, chartType: "bar", rows: [] },
    qcSource: "author",
    qc: { ...emptyQc(), axesNamed: true }
  })
  model({
    auditNotes: "Verify the font",
    captionDraft: "Wrong",
    qc: { vector_export: true }
  })
  const res = await POST(
    request({ mode: "audit", dataPayload: source, existing })
  )
  const { figure } = await res.json()
  expect(figure).toMatchObject({
    qc: existing.qc,
    qcSuggestions: { vectorExport: true },
    auditNotes: "Verify the font",
    layoutNotes: "My design",
    captionDraft: "My caption",
    chartSpec: existing.chartSpec
  })
})

it("accepts a list of audit actions without changing the author's checks", async () => {
  const existing = { qc: { vectorExport: false }, layoutNotes: "My design" }
  model({
    auditNotes: ["Check contrast", " Verify source units "],
    qc: { vectorExport: true }
  })
  const res = await POST(
    request({ mode: "audit", dataPayload: source, existing })
  )
  expect((await res.json()).figure).toMatchObject({
    layoutNotes: existing.layoutNotes,
    qc: existing.qc,
    auditNotes: "Check contrast\nVerify source units"
  })
  model({ auditNotes: [{ status: "Pass" }] })
  expect(
    (await POST(request({ mode: "audit", dataPayload: source, existing })))
      .status
  ).toBe(502)
})

it("rejects a clipped image prompt before dispatching any billable request", async () => {
  const imageGen = {
    baseUrl: "https://example.invalid/v1",
    apiKey: "test",
    model: "test"
  }
  const long = await imagePOST(
    request({ claim: "Test", imageGen, prompt: "x".repeat(3501) })
  )
  expect(long.status).toBe(400)
  expect((await long.json()).message).toContain("3500")
  expect(fetchMock).not.toHaveBeenCalled()
})

it.each([DEFAULT_IMAGE_GEN_SETTINGS.model, "gpt-image-1", "legacy-compat"])(
  "sends only supported fields to the dedicated image service for %s",
  async model => {
    const imageGen = {
      baseUrl: "https://images.example.invalid/v1/images/generations/",
      apiKey: "image-test-only",
      model,
      size: "1536x1024"
    }
    const prompt = "A diagram of the algorithm"
    fetchMock.mockResolvedValueOnce(
      Response.json({ data: [{ b64_json: "AA==" }] })
    )
    const res = await imagePOST(
      request({ imageGen, prompt, apiKey: "chat-test-only" })
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      imageUrl: "data:image/png;base64,AA==",
      source: "b64"
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe("https://images.example.invalid/v1/images/generations")
    expect(init.headers.Authorization).toBe("Bearer image-test-only")
    expect(JSON.parse(init.body)).toEqual({
      model,
      prompt,
      n: 1,
      size: imageGen.size,
      ...(model === "legacy-compat" ? { response_format: "b64_json" } : {})
    })
  }
)

it("requires a claim and never exposes raw image service errors", async () => {
  const imageGen = {
    baseUrl: "https://example.invalid/v1",
    apiKey: "test",
    model: "test"
  }
  const prompt = "A diagram of the algorithm"
  const missing = await imagePOST(request({ claim: "", imageGen, prompt }))
  expect(missing.status).toBe(400)
  expect(fetchMock).not.toHaveBeenCalled()
  fetchMock.mockResolvedValueOnce(
    new Response("PRIVATE_DETAILS", { status: 500 })
  )
  const res = await imagePOST(request({ imageGen, prompt }))
  expect(res.status).toBe(502)
  expect(await res.text()).not.toContain("PRIVATE_DETAILS")
  expect(fetchMock.mock.calls[0][0]).toBe(
    "https://example.invalid/v1/images/generations"
  )
})
