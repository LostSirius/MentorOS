import {
  hasAttachedResults,
  hasResultText,
  type ExperimentRecord
} from "@/lib/experiment-types"
import type { FigureChartSpec } from "@/lib/figure-types"

// Limits apply to the whole table. Never silently plot a prefix.
export const MAX_FIGURE_ROWS = 1000
export const MAX_FIGURE_CHARS = 64000

type Row = Record<string, string | number>
export type FigureTable = { columns: string[]; rows: Row[] }
export type ExperimentTable = { createdAt: string; index: number }

export function attachedFigureTables(record?: ExperimentRecord | null) {
  if (
    !record ||
    !hasAttachedResults(record) ||
    !Array.isArray(record.resultTables)
  ) {
    return []
  }
  // Remove only the uploader's leading filename, never quoted lines inside
  // the table. Boundary tabs can indicate missing fields and must survive.
  return record.resultTables.flatMap((value, index) =>
    hasResultText(value)
      ? [
          {
            createdAt: record.createdAt,
            index: index + 1,
            text: value.replace(/^--- [^\r\n]+ ---\r?\n/, "")
          }
        ]
      : []
  )
}

export function matchesExperimentTable(
  source: ExperimentTable,
  data: string | undefined,
  record?: ExperimentRecord | null
): boolean {
  return attachedFigureTables(record).some(
    table =>
      source.createdAt === table.createdAt &&
      source.index === table.index &&
      data === table.text
  )
}

// RFC 4180 section 2, plus tabs and LF. Reject irregular quoting instead of shifting
// a measurement to a different column. Preserve IDs and quoted line breaks.
function readDelimited(text: string): string[][] | null {
  const lines: string[][] = []
  let row: string[] = []
  let cell = ""
  let quoted = false
  let closed = false
  const header = text.split(/\r?\n/, 1)[0].replace(/"(?:[^"]|"")*"/g, "")
  const separator = header.includes("\t") ? "\t" : ","
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') {
        quoted = false
        closed = true
      } else cell += ch
    } else if (
      ch === separator ||
      ch === "\n" ||
      ch === "\r" ||
      ch === undefined
    ) {
      if (row.length || cell || closed || ch === separator) {
        row.push(cell)
        if (ch !== separator) {
          lines.push(row)
          row = []
        }
      }
      cell = ""
      closed = false
      if (ch === "\r" && text[i + 1] === "\n") i++
    } else if (closed) return null
    else if (ch === '"') {
      if (cell) return null
      quoted = true
    } else cell += ch
  }
  return quoted ? null : lines
}

function isRow(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value)
}

function validColumns(columns: string[]) {
  return (
    columns.length >= 2 &&
    columns.length === new Set(columns).size &&
    columns.every(
      key =>
        key.trim() &&
        key.length <= 180 &&
        !Object.hasOwn(Object.prototype, key) &&
        key !== "prototype"
    )
  )
}

/** CSV / TSV with a header, or a JSON array with one consistent set of keys. */
export function parseFigureTable(raw?: string): FigureTable | null {
  if (typeof raw !== "string" || raw.length > MAX_FIGURE_CHARS) return null
  const text = raw.replace(/^\uFEFF/, "").replace(/^[\r\n]+|[\r\n]+$/g, "")
  if (!text.trim()) return null
  if (text.trimStart().startsWith("[")) {
    let rows: unknown
    try {
      rows = JSON.parse(text)
    } catch {
      return null
    }
    if (
      !Array.isArray(rows) ||
      !isRow(rows[0]) ||
      rows.length > MAX_FIGURE_ROWS
    )
      return null
    const columns = Object.keys(rows[0])
    if (!validColumns(columns)) return null
    // JSON.parse keeps the last duplicate key and can round or underflow
    // measurements before we inspect them. Check the original tokens too.
    const tokens = text.matchAll(
      /"(?:[^"\\]|\\.)*"(?:\s*:)?|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g
    )
    let fieldCount = 0
    for (const [token] of tokens) {
      if (token.endsWith(":")) fieldCount++
      else if (!token.startsWith('"') && decimal(token) === null) return null
    }
    if (fieldCount !== rows.length * columns.length) return null
    for (const row of rows) {
      if (
        !isRow(row) ||
        Object.keys(row).length !== columns.length ||
        !columns.every(
          key =>
            Object.hasOwn(row, key) &&
            (typeof row[key] === "string" || typeof row[key] === "number")
        )
      )
        return null
    }
    return { columns, rows: rows as Row[] }
  }
  const lines = readDelimited(text)
  if (!lines || lines.length < 2 || lines.length > MAX_FIGURE_ROWS + 1)
    return null
  const columns = lines[0].map(key => key.trim())
  if (!validColumns(columns)) return null
  const rows: Row[] = []
  for (const cells of lines.slice(1)) {
    if (cells.length !== columns.length) return null
    rows.push(Object.fromEntries(columns.map((key, i) => [key, cells[i]])))
  }
  return { columns, rows }
}

// Compare the significant digits and decimal exponent before/after parsing.
// Numeric display must not collapse two distinct observations into one.
function canonicalDecimal(token: string) {
  const [base, exponent] = token.replace(/^[+-]/, "").split(/e/i)
  const [integer, fraction = ""] = base.split(".")
  const digits = (integer + fraction).replace(/^0+/, "")
  if (!digits) return "0"
  const power = Number(exponent || 0) + digits.length - fraction.length
  let end = digits.length
  while (digits[end - 1] === "0") end--
  return digits.slice(0, end) + "e" + power
}

function decimal(value: number | string): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null
  const token = String(value).trim()
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(token)) return null
  const n = Number(token)
  if (!Number.isFinite(n) || (Number.isInteger(n) && !Number.isSafeInteger(n)))
    return null
  if (canonicalDecimal(token) !== canonicalDecimal(String(n))) return null
  return n
}

export function numericColumns(table: FigureTable): string[] {
  return table.columns.filter(key =>
    table.rows.every(row => decimal(row[key]) !== null)
  )
}

/** A model can propose column names and a chart kind only. Labels, ordering,
 * units and every plotted value are reconstructed from the source table. */
export function bindFigureChart(
  raw: unknown,
  table: FigureTable
): FigureChartSpec | null {
  if (!isRow(raw) || !Array.isArray(raw.series)) return null
  const chartType = raw.chartType || raw.type
  if (
    chartType !== "bar" &&
    chartType !== "line" &&
    chartType !== "area" &&
    chartType !== "scatter"
  )
    return null
  const xKey = raw.xKey || raw.x
  if (typeof xKey !== "string" || !table.columns.includes(xKey)) return null
  const keys: string[] = []
  for (const item of raw.series) {
    const key = isRow(item) ? item.key || item.name : item
    if (
      typeof key !== "string" ||
      !table.columns.includes(key) ||
      key === xKey ||
      keys.includes(key)
    )
      return null
    keys.push(key)
  }
  if (keys.length < 1 || keys.length > 6) return null
  const xs = table.rows.map(row => row[xKey])
  if (xs.some(value => !String(value).trim())) return null
  const numericX =
    chartType !== "bar" &&
    xs.every(v => decimal(v) !== null && !/^0\d/.test(String(v).trim()))
  if (chartType === "scatter" && !numericX) return null

  const rows: Row[] = []
  for (const source of table.rows) {
    const row: Row = { [xKey]: numericX ? Number(source[xKey]) : source[xKey] }
    for (const key of keys) {
      const value = decimal(source[key])
      if (value === null) return null
      row[key] = value
    }
    rows.push(row)
  }
  return {
    chartType,
    xKey,
    xLabel: xKey,
    yLabel: keys.join(" / "),
    series: keys.map(key => ({ key, label: key })),
    rows
  }
}

export function normalizeChartSpec(
  raw: unknown,
  payload?: string
): FigureChartSpec | null {
  const table = parseFigureTable(payload)
  return table && bindFigureChart(raw, table)
}

export function parseTablePreview(
  raw: string,
  maxRows = 40
): Record<string, string>[] {
  return (parseFigureTable(raw)?.rows || [])
    .slice(0, maxRows)
    .map(row =>
      Object.fromEntries(
        Object.entries(row).map(([key, value]) => [key, String(value)])
      )
    )
}
