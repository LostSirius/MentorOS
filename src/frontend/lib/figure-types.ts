import type { ExperimentRecord } from "@/lib/experiment-types"
import type {
  FigureSpec as FigureContract,
  GateResult,
  Locale
} from "@/lib/research-contracts"
import { matchesExperimentTable, normalizeChartSpec } from "@/lib/figure-table"

export type { GateResult, GateSeverity } from "@/lib/research-contracts"
export { normalizeChartSpec, parseTablePreview } from "@/lib/figure-table"

export type FigureLocale = Locale
export type FigureType = FigureContract["type"]

export const FIGURE_TYPES: FigureType[] = [
  "motivated_example",
  "solution_overview",
  "experimental_results"
]

/** QC checklist keys from distill/modules/figures.md */
export const FIGURE_QC_KEYS = [
  "vectorExport",
  "minFont8pt",
  "colorBlindSafe",
  "colorCountLe6",
  "captionFindingFirst",
  "axesNamed",
  "panelLetters",
  "statsAnnotated"
] as const

export type FigureQcKey = (typeof FIGURE_QC_KEYS)[number]

export type FigureDeliverable = NonNullable<FigureContract["deliverable"]>

export const FIGURE_DELIVERABLES: FigureDeliverable[] = [
  "design",
  "render",
  "code",
  "prompt",
  "ai_image"
]

export type FigureChartSpec = NonNullable<FigureContract["chartSpec"]>
export type FigureChartKind = FigureChartSpec["chartType"]
export type FigureChartSeries = FigureChartSpec["series"][number]

export type FigureSpec = Omit<FigureContract, "id" | "qc"> & {
  id: string
  qc: Record<FigureQcKey, boolean>
}

export type FigureGateContext = {
  hasExperimentResults?: boolean
  experimentRecord?: ExperimentRecord | null
}

export type FigureSession = {
  version: 1
  figures: FigureSpec[]
  activeId: string | null
}

export function emptyQc(): Record<FigureQcKey, boolean> {
  return {
    vectorExport: false,
    minFont8pt: false,
    colorBlindSafe: false,
    colorCountLe6: false,
    captionFindingFirst: false,
    axesNamed: false,
    panelLetters: false,
    statsAnnotated: false
  }
}

export function normalizeQc(raw: unknown): Record<FigureQcKey, boolean> {
  const base = emptyQc()
  if (!raw || typeof raw !== "object") return base
  const obj = raw as Record<string, unknown>
  for (const key of FIGURE_QC_KEYS) {
    if (typeof obj[key] === "boolean") base[key] = obj[key]
  }
  // Accept alternate snake keys from models
  const aliases: Record<string, FigureQcKey> = {
    vector_export: "vectorExport",
    min_font_8pt: "minFont8pt",
    color_blind_safe: "colorBlindSafe",
    color_count_le6: "colorCountLe6",
    caption_finding_first: "captionFindingFirst",
    axes_named: "axesNamed",
    panel_letters: "panelLetters",
    stats_annotated: "statsAnnotated"
  }
  for (const [k, v] of Object.entries(obj)) {
    const mapped = aliases[k]
    if (Object.hasOwn(aliases, k) && typeof v === "boolean") base[mapped] = v
  }
  return base
}

export function qcPassedCount(qc: Record<FigureQcKey, boolean>): number {
  return FIGURE_QC_KEYS.filter(k => qc[k]).length
}

export function qcComplete(qc: Record<FigureQcKey, boolean>): boolean {
  return FIGURE_QC_KEYS.every(k => qc[k])
}

export function emptyFigureSession(): FigureSession {
  return { version: 1, figures: [], activeId: null }
}

export function newFigureId(): string {
  return `fig_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
}

export function emptyFigureSpec(
  locale: FigureLocale = "en",
  partial?: Partial<FigureSpec>,
  opts?: FigureGateContext
): FigureSpec {
  const clean = (value: unknown) =>
    typeof value === "string" ? value : undefined
  const payload = clean(partial?.dataPayload)
  const trusted = partial?.qcSource === "author"
  // v1 used to merge recommendations with user checks. Keep ambiguous ticks
  // visible as suggestions, never as an author certification.
  const suggestions =
    partial?.qcSuggestions ?? (!trusted ? partial?.qc : undefined)
  const chartSpec = partial?.chartSpec
    ? normalizeChartSpec(partial.chartSpec, payload)
    : null
  const base: Omit<FigureSpec, "gates"> = {
    version: 1,
    id: clean(partial?.id) || newFigureId(),
    type: FIGURE_TYPES.find(t => t === partial?.type) ?? "motivated_example",
    claim: clean(partial?.claim) ?? "",
    layoutNotes: clean(partial?.layoutNotes) ?? "",
    paradigm: clean(partial?.paradigm),
    tool: clean(partial?.tool),
    captionDraft: clean(partial?.captionDraft),
    panelPlan: clean(partial?.panelPlan),
    paletteNotes: clean(partial?.paletteNotes),
    deliverable:
      FIGURE_DELIVERABLES.find(d => d === partial?.deliverable) ??
      (partial?.chartSpec ? "render" : "design"),
    dataPayload: payload,
    experimentTable: partial?.experimentTable,
    chartSpec,
    unverifiedChart:
      partial?.unverifiedChart ??
      (!chartSpec && partial?.chartSpec ? partial.chartSpec : undefined),
    codeArtifact: clean(partial?.codeArtifact),
    codeLanguage: clean(partial?.codeLanguage),
    promptArtifact: clean(partial?.promptArtifact),
    imageUrl: clean(partial?.imageUrl),
    imageMime: clean(partial?.imageMime),
    auditNotes: clean(partial?.auditNotes),
    qcSuggestions: suggestions ? normalizeQc(suggestions) : undefined,
    qc: trusted ? normalizeQc(partial?.qc) : emptyQc(),
    qcSource: trusted ? "author" : undefined,
    locale: locale === "zh" ? "zh" : "en",
    createdAt: clean(partial?.createdAt) || new Date().toISOString()
  }
  return { ...base, gates: buildFigureGates(base, opts) }
}

/** Every content edit invalidates the previous inspection. A newly pasted
 * table is independent of the experiment until the user imports it again. */
export function editFigure(
  current: FigureSpec,
  patch: Partial<FigureSpec>,
  context?: FigureGateContext
): FigureSpec {
  if (patch.qc) {
    return emptyFigureSpec(
      current.locale,
      { ...current, qc: patch.qc, qcSource: "author" },
      context
    )
  }
  const next = { ...current, ...patch }
  if (
    patch.dataPayload !== undefined &&
    patch.dataPayload !== current.dataPayload
  ) {
    next.chartSpec = null
    next.codeArtifact = undefined
    next.experimentTable = patch.experimentTable
  }
  return emptyFigureSpec(
    current.locale,
    {
      ...next,
      qc: emptyQc(),
      qcSource: "author",
      qcSuggestions: undefined,
      auditNotes: undefined
    },
    context
  )
}

export function buildFigureGates(
  spec: Omit<FigureSpec, "gates"> & { gates?: GateResult[] },
  opts?: FigureGateContext
): GateResult[] {
  const gates: GateResult[] = []
  const zh = spec.locale === "zh"
  const claim = (spec.claim || "").trim()

  if (!claim) {
    gates.push({
      id: "no-claim",
      severity: "BLOCK",
      message: zh
        ? "未填写本图要证明的 claim — 禁止生成装饰图"
        : "No claim provided — refuse decorative figures",
      fixHint: zh
        ? "用一句话写清这张图必须证明什么"
        : "State in one sentence what this figure must prove"
    })
  }

  const stale =
    spec.experimentTable &&
    !matchesExperimentTable(
      spec.experimentTable,
      spec.dataPayload,
      opts?.experimentRecord
    )
  if (stale) {
    gates.push({
      id: "stale-experiment-table",
      severity: "BLOCK",
      message: zh
        ? "原实验或结果表已变更，请重新导入。"
        : "The linked experiment or table changed. Import it again."
    })
  }

  if (spec.deliverable === "ai_image" && !spec.imageUrl?.trim()) {
    gates.push({
      id: "ai-image-pending",
      severity: "WARN",
      message: zh
        ? "请配置专用生图 API 并生成图片。"
        : "Configure the image API and generate the image."
    })
  }

  const chart =
    spec.chartSpec && normalizeChartSpec(spec.chartSpec, spec.dataPayload)
  if (spec.deliverable === "render" && !chart) {
    gates.push({
      id: "render-need-data",
      severity: "BLOCK",
      message: zh
        ? "尚无与原表对应的图。请检查 CSV、TSV 或 JSON 数据后重新生成。"
        : "No chart is linked to this table. Check the CSV, TSV or JSON and regenerate."
    })
  }

  if (
    spec.type === "experimental_results" &&
    !opts?.hasExperimentResults &&
    !chart
  ) {
    gates.push({
      id: "g2-invented-numbers",
      severity: "WARN",
      message: zh
        ? "尚无可核对的实验结果。请附上实测结果或使用原始表格绘图。"
        : "Attach measured results or render from a source table before reporting findings."
    })
  }

  if (spec.type === "experimental_results" && spec.deliverable === "ai_image") {
    gates.push({
      id: "illustration-only",
      severity: "WARN",
      message: zh
        ? "生成图片仅作示意，请使用原表绘制实测数据。"
        : "Use generated images for illustration only. Plot measurements from the source table."
    })
  }

  const passed = spec.qcSource === "author" ? qcPassedCount(spec.qc) : 0
  if (claim && passed < FIGURE_QC_KEYS.length) {
    gates.push({
      id: "qc-incomplete",
      severity: "WARN",
      message: zh
        ? `作者已核对 ${passed} / ${FIGURE_QC_KEYS.length} 项，请逐项确认后再定稿。`
        : `Author checks complete for ${passed} of ${FIGURE_QC_KEYS.length} items. Review each item before submission.`
    })
  }

  if (!gates.length) {
    gates.push({
      id: "qc-clear",
      severity: "CLEAR",
      message: zh ? "图表质检全部通过" : "Figure QC complete"
    })
  }

  return gates
}

export function figureToMarkdown(spec: FigureSpec): string {
  const lines = [
    `# Figure · ${spec.type}`,
    "",
    `- Claim: ${spec.claim || "(none)"}`,
    `- Paradigm: ${spec.paradigm || "(n/a)"}`,
    `- Tool: ${spec.tool || "(n/a)"}`,
    `- Locale: ${spec.locale}`,
    `- Created: ${spec.createdAt}`,
    "",
    "## Layout",
    "",
    spec.layoutNotes || "(empty)",
    ""
  ]
  if (spec.panelPlan) {
    lines.push("## Panels", "", spec.panelPlan, "")
  }
  if (spec.paletteNotes) {
    lines.push("## Palette", "", spec.paletteNotes, "")
  }
  if (spec.captionDraft) {
    lines.push("## Caption draft", "", spec.captionDraft, "")
  }
  if (spec.deliverable) {
    lines.splice(5, 0, `- Deliverable: ${spec.deliverable}`)
  }
  if (spec.codeArtifact) {
    lines.push(
      "## Code",
      "",
      "```" + (spec.codeLanguage || "python"),
      spec.codeArtifact,
      "```",
      ""
    )
  }
  if (spec.promptArtifact) {
    lines.push("## Prompt", "", spec.promptArtifact, "")
  }
  if (spec.imageUrl) {
    lines.push(
      "## AI image",
      "",
      spec.imageUrl.startsWith("data:")
        ? "(embedded data URL — open in UI)"
        : spec.imageUrl.startsWith("idb:figure-img:")
          ? "(stored in local IndexedDB — open in UI)"
          : spec.imageUrl,
      ""
    )
  }
  if (
    spec.chartSpec?.rows?.length &&
    !spec.gates.some(g => g.id === "stale-experiment-table")
  ) {
    lines.push(
      "## Chart spec",
      "",
      "```json",
      JSON.stringify(spec.chartSpec, null, 2),
      "```",
      ""
    )
  }
  if (spec.auditNotes) lines.push("## Audit notes", "", spec.auditNotes, "")
  if (spec.experimentTable) {
    lines.push(
      `Experiment ${spec.experimentTable.createdAt} · table:${spec.experimentTable.index}`,
      ""
    )
  }
  lines.push("## QC", "")
  for (const key of FIGURE_QC_KEYS) {
    lines.push(
      `- [${spec.qcSource === "author" && spec.qc[key] ? "x" : " "}] ${key}`
    )
  }
  lines.push("", "## Gates", "")
  for (const g of spec.gates) {
    lines.push(`- **${g.severity}** ${g.message}`)
  }
  return lines.join("\n")
}

export function figuresSessionToMarkdown(session: FigureSession): string {
  const parts = [
    `# Figures · ${session.figures.length} spec(s)`,
    "",
    `- Active: ${session.activeId || "(none)"}`,
    ""
  ]
  if (!session.figures.length) {
    parts.push("_No figure specs yet._", "")
    return parts.join("\n")
  }
  for (const fig of session.figures) {
    parts.push("---", "", figureToMarkdown(fig), "")
  }
  return parts.join("\n")
}

export function isFigureSession(value: unknown): value is FigureSession {
  return Boolean(
    value &&
    typeof value === "object" &&
    (value as FigureSession).version === 1 &&
    Array.isArray((value as FigureSession).figures)
  )
}

export function isFigureSpec(value: unknown): value is FigureSpec {
  return Boolean(
    value &&
    typeof value === "object" &&
    (value as FigureSpec).version === 1 &&
    typeof (value as FigureSpec).claim === "string" &&
    typeof (value as FigureSpec).type === "string"
  )
}

/** Accept FigureSession, single FigureSpec, or figures[] from archives. */
export function normalizeFigureSession(raw: unknown): FigureSession {
  if (!raw) return emptyFigureSession()
  if (isFigureSession(raw)) {
    const figures = raw.figures
      .filter(isFigureSpec)
      .map(f => emptyFigureSpec(f.locale || "en", f))
    return {
      version: 1,
      figures,
      activeId:
        raw.activeId && figures.some(f => f.id === raw.activeId)
          ? raw.activeId
          : figures[0]?.id || null
    }
  }
  if (isFigureSpec(raw)) {
    const fig = emptyFigureSpec(raw.locale || "en", raw)
    return { version: 1, figures: [fig], activeId: fig.id }
  }
  if (Array.isArray(raw)) {
    const figures = raw
      .filter(isFigureSpec)
      .map(f => emptyFigureSpec(f.locale || "en", f))
    return {
      version: 1,
      figures,
      activeId: figures[0]?.id || null
    }
  }
  return emptyFigureSession()
}

export function upsertFigure(
  session: FigureSession,
  spec: FigureSpec
): FigureSession {
  const idx = session.figures.findIndex(f => f.id === spec.id)
  const figures =
    idx >= 0
      ? session.figures.map((f, i) => (i === idx ? spec : f))
      : [spec, ...session.figures]
  return { version: 1, figures, activeId: spec.id }
}
