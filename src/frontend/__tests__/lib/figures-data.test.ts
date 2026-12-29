import {
  attachedFigureTables,
  bindFigureChart,
  matchesExperimentTable,
  MAX_FIGURE_ROWS,
  normalizeChartSpec,
  parseFigureTable,
  parseTablePreview
} from "@/lib/figure-table"
import {
  buildFigureGates,
  editFigure,
  emptyFigureSpec,
  emptyQc,
  FIGURE_QC_KEYS,
  figureToMarkdown,
  normalizeFigureSession,
  qcComplete,
  type FigureSpec
} from "@/lib/figure-types"
import { emptyExperiment } from "@/lib/experiment-types"

const csv = "id,score\n001,0.81\n002,-0.56"
const mapping = { chartType: "bar", xKey: "id", series: ["score"] }
const full = { ...emptyQc() }
for (const k of FIGURE_QC_KEYS) full[k] = true

it("handles BOM, quoting, embedded CRLF and quotes without losing categorical identifiers", () => {
  const raw =
    '\uFEFFid,name,score\r\n001,"A, ""Trial""\r\nA",-.12e-1\r\n002,B,+2.5\r\n'
  expect(parseTablePreview(raw, 1)).toEqual([
    { id: "001", name: 'A, "Trial"\r\nA', score: "-.12e-1" }
  ])
  expect(normalizeChartSpec(mapping, raw)?.rows).toEqual([
    { id: "001", score: -0.012 },
    { id: "002", score: 2.5 }
  ])
})

it.each([
  "x,x\nA,1",
  "x, x \nA,1",
  "x,\nA,1",
  "x,constructor\nA,1",
  "x,y\nA,1,2",
  "x,y\nA",
  'x,y\nA,"2',
  'x,y\n"A"oops,2',
  "[{}]",
  '[{"x":"A","y":null}]',
  '[{"x":"A","y":1,"y":2}]',
  '[{"x":"A","y":1},{"x":"B","z":1}]',
  '[{"x":["A"],"y":1}]',
  '[{"x":"A","y":9007199254740993}]'
])("rejects malformed or ambiguous table %#", raw => {
  expect(parseFigureTable(raw)).toBeNull()
})

it.each([
  "",
  "NaN",
  "Infinity",
  "1e999",
  "1e-999",
  "90%",
  "0x10",
  "2kg",
  "9007199254740993"
])("does not turn invalid number %s into a plotted value", token => {
  expect(normalizeChartSpec(mapping, `id,score\nA,1\nB,${token}`)).toBeNull()
})

it("plots the complete table across the old 200-row boundary or rejects it as a whole", () => {
  const raw = (n: number) =>
    "id,score\n" + Array.from({ length: n }, (_, i) => `R${i},${i}`).join("\n")
  expect(normalizeChartSpec(mapping, raw(201))?.rows.at(-1)).toEqual({
    id: "R200",
    score: 200
  })
  expect(normalizeChartSpec(mapping, raw(MAX_FIGURE_ROWS + 1))).toBeNull()
})

it("preserves equivalent decimals but refuses precision loss and numeric underflow", () => {
  for (const token of ["1e-999", "0.81000000000000000000001"]) {
    expect(normalizeChartSpec(mapping, `id,score\nA,${token}`)).toBeNull()
    expect(
      normalizeChartSpec(mapping, `[{"id":"A","score":${token}}]`)
    ).toBeNull()
  }
  expect(
    normalizeChartSpec(mapping, "id,score\nA,+0008.1000e-1")?.rows[0].score
  ).toBe(0.81)
})

it("uses a quantitative x on uneven time series and scatter, supports TSV and JSON", () => {
  for (const chartType of ["line", "area", "scatter"]) {
    const expected = [
      { id: 0, score: -5 },
      { id: 1, score: 0 },
      { id: 10, score: 2 }
    ]
    expect(
      normalizeChartSpec(
        { ...mapping, chartType },
        "id\tscore\n0\t-5\n1\t0\n10\t2"
      )?.rows
    ).toEqual(expected)
    expect(
      normalizeChartSpec({ ...mapping, chartType }, JSON.stringify(expected))
        ?.rows
    ).toEqual(expected)
  }
  expect(
    normalizeChartSpec({ ...mapping, chartType: "scatter" }, csv)
  ).toBeNull()
})

it("never reuses response rows, repeated series, extra series or invented columns", () => {
  const table = parseFigureTable("id,a,b,c,d,e,f,g\nA,1,2,3,4,5,6,7")!
  for (const series of [
    [],
    ["a", "a"],
    ["id"],
    ["x"],
    ["a", "b", "c", "d", "e", "f", "g"]
  ]) {
    expect(
      bindFigureChart({ ...mapping, series, rows: [{ id: 1, x: 9 }] }, table)
    ).toBeNull()
  }
  expect(
    normalizeChartSpec({ ...mapping, rows: [{ id: "fake", score: 4 }] })
  ).toBeNull()
})

it("matches the exact experiment, one-based position and complete text", () => {
  const exp = {
    ...emptyExperiment(),
    status: "results_attached" as const,
    resultTables: ["[file: missing]", "--- data.csv ---\n" + csv]
  }
  const link = { createdAt: exp.createdAt, index: 2 }
  expect(attachedFigureTables(exp)).toEqual([{ ...link, text: csv }])
  expect(matchesExperimentTable(link, csv, exp)).toBe(true)
  expect(
    matchesExperimentTable(link, csv, { ...exp, resultTables: [csv] })
  ).toBe(false)
  expect(
    matchesExperimentTable(link, csv, { ...exp, createdAt: "different" })
  ).toBe(false)
  expect(matchesExperimentTable(link, csv, { ...exp, status: "draft" })).toBe(
    false
  )
  const edited = { ...exp, resultTables: ["", csv.replace("0.81", "0.91")] }
  const figure = emptyFigureSpec(
    "en",
    {
      claim: "Test",
      dataPayload: csv,
      experimentTable: link,
      deliverable: "render",
      chartSpec: normalizeChartSpec(mapping, csv),
      qcSource: "author",
      qc: full
    },
    { experimentRecord: exp }
  )
  expect(figure.gates[0].severity).toBe("CLEAR")
  const stale = buildFigureGates(figure, {
    experimentRecord: edited,
    hasExperimentResults: true
  })
  expect(stale).toEqual([
    expect.objectContaining({ id: "stale-experiment-table", severity: "BLOCK" })
  ])
})

it("normalizes old single-figure, list and session archives without certifying suggestions", () => {
  const old: FigureSpec = {
    ...emptyFigureSpec(),
    claim: "Study",
    qc: full,
    dataPayload: csv,
    deliverable: "render",
    chartSpec: {
      ...normalizeChartSpec(mapping, csv)!,
      rows: [{ id: "fake", score: 55 }]
    }
  }
  for (const raw of [
    old,
    [old],
    { version: 1, figures: [old], activeId: old.id }
  ]) {
    const fig = normalizeFigureSession(raw).figures[0]
    expect(fig.chartSpec?.rows[0]).toEqual({ id: "001", score: 0.81 })
    expect(fig.qcSuggestions).toEqual(full)
    expect(qcComplete(fig.qc)).toBe(false)
    expect(figureToMarkdown(fig)).not.toContain("- [x]")
    const checked = editFigure(fig, { qc: full })
    expect(normalizeFigureSession(checked).figures[0].qc).toEqual(full)
    expect(checked.gates[0].severity).toBe("CLEAR")
    expect(editFigure(checked, { claim: "Other" }).qc).toEqual(emptyQc())
    const changed = editFigure(checked, { dataPayload: "" })
    expect(changed.chartSpec).toBeNull()
    expect(changed.gates.some(g => g.severity === "BLOCK")).toBe(true)
  }
})

it("does not combine a clear status with unresolved missing evidence", () => {
  const experimental = emptyFigureSpec("zh", {
    claim: "比较两种方法",
    type: "experimental_results",
    qcSource: "author",
    qc: full
  })
  expect(experimental.gates).toEqual([
    expect.objectContaining({ severity: "WARN" })
  ])
  expect(figureToMarkdown(experimental)).toContain("实测结果")
})

it("keeps unbound old chart data recoverable without presenting it as verified", () => {
  const old = {
    ...emptyFigureSpec(),
    claim: "Study",
    deliverable: "render",
    chartSpec: { ...mapping, rows: [{ id: "fake", score: 88 }] }
  }
  const current = normalizeFigureSession(old).figures[0]
  expect(current.unverifiedChart).toEqual(old.chartSpec)
  expect(current.chartSpec).toBeNull()
  expect(current.gates.some(g => g.severity === "BLOCK")).toBe(true)
  expect(figureToMarkdown(current)).not.toContain("fake")
})
