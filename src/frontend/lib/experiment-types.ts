import { literalBlock } from "./research-markdown"
import type {
  GateResult,
  Locale as ExperimentLocale,
  Baseline,
  ExperimentEvidence,
  ExperimentRecord
} from "@/lib/research-contracts"
export type {
  GateResult,
  GateSeverity,
  EvidenceLevel,
  Locale as ExperimentLocale,
  ExperimentStatus,
  Baseline,
  ExperimentEvidence,
  HypothesisOutcome,
  ClaimCheck,
  ExperimentInterpretation,
  ExperimentRecord
} from "@/lib/research-contracts"

export function emptyExperiment(
  locale: ExperimentLocale = "en"
): ExperimentRecord {
  return {
    version: 1,
    status: "draft",
    hypotheses: [],
    baselines: [],
    datasets: [],
    metrics: [],
    ablations: [],
    robustnessChecks: [],
    failureCriteria: "",
    expectedArtifacts: [],
    locale,
    gates: [],
    createdAt: new Date().toISOString()
  }
}

// Compare literal measurements, including signs, decimal places and percentages.
// Reference labels and identifiers such as H1 or F1 are not observations.
export function measurementTokens(value: string): string[] {
  const plain = value
    .normalize("NFKC")
    .replace(/\b(?:log|table):\d+\b/g, "")
    .replace(/−/g, "-")
    .replace(/(\d)\s+%/g, "$1%")
  return (
    plain.match(
      /(?<![A-Za-z\d_.])[-+]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][-+]?\d+)?%?/g
    ) || []
  )
}

// Older uploads include a filename divider and, for failed extractions, a
// translated placeholder. Neither is an observation.
export function resultBody(value: string): string {
  return value
    .replace(/^--- [^\r\n]* ---\s*$/gm, "")
    .replace(
      /^\[(?:file|attachment|user image|文件|附件|用户图片)\s*[:：][^\r\n]*\]\s*$/gim,
      ""
    )
    .trim()
}

export function hasResultText(value: unknown): value is string {
  if (typeof value !== "string") return false
  const body = resultBody(value)
  return (
    /[\p{L}\p{N}]/u.test(body) &&
    !/^(?:n\/?a|null|undefined|tbd|待定|待补充)$/i.test(body)
  )
}

export function hasAttachedResults(record?: ExperimentRecord | null): boolean {
  if (
    record?.status !== "results_attached" &&
    record?.status !== "interpreted"
  ) {
    return false
  }
  return (
    (Array.isArray(record.runLogs) && record.runLogs.some(hasResultText)) ||
    (Array.isArray(record.resultTables) &&
      record.resultTables.some(hasResultText))
  )
}

export function experimentSources(record: ExperimentRecord) {
  if (!hasAttachedResults(record)) return []
  const sources = (entries: string[] | undefined, kind: "log" | "table") =>
    (Array.isArray(entries) ? entries : []).flatMap((text, i) =>
      hasResultText(text) ? [{ source: kind + ":" + (i + 1), text }] : []
    )
  return [
    ...sources(record.runLogs, "log"),
    ...sources(record.resultTables, "table")
  ]
}

// These exact labels were inserted into records by the old offline fallback.
const placeholders = new Set([
  "",
  "tbd",
  "待定",
  "待确认",
  "主指标（待定）",
  "primary metric (tbd)",
  "强基线 / sota 候选",
  "strong baseline / sota candidate",
  "待确认公开数据集（来自文献线索，需人工确认）",
  "public dataset candidate (from literature hints; confirm manually)"
])

function filled(value: unknown): value is string {
  return (
    typeof value === "string" && !placeholders.has(value.trim().toLowerCase())
  )
}

function filledList(values: unknown): boolean {
  return Array.isArray(values) && values.length > 0 && values.every(filled)
}

function namedBaselines(values: Baseline[]): boolean {
  return (
    Array.isArray(values) &&
    values.length > 0 &&
    values.every(b => filled(b?.name))
  )
}

export function canLockRecipe(record: ExperimentRecord | null): boolean {
  return (
    record?.status === "draft" &&
    filledList(record.hypotheses) &&
    namedBaselines(record.baselines) &&
    filledList(record.datasets) &&
    filledList(record.metrics) &&
    filled(record.failureCriteria)
  )
}

/** Editing an attachment revokes its use until the author attaches it again. */
export function updateExperiment(
  record: ExperimentRecord,
  patch: Partial<ExperimentRecord>
): ExperimentRecord {
  const next = { ...record, ...patch, updatedAt: new Date().toISOString() }
  // Preserve inputs left in legacy drafts as pending text. Only an explicit
  // unlock detaches them, and relocking never marks them as submitted.
  if (record.status === "draft") {
    next.status =
      patch.status === "recipe_locked" && canLockRecipe(record)
        ? "recipe_locked"
        : "draft"
  } else if (patch.status === "draft") {
    next.runLogs = []
    next.resultTables = []
  } else if (patch.runLogs || patch.resultTables) {
    next.status = "recipe_locked"
  }
  if (
    next.status === "interpreted" &&
    (!hasAttachedResults(record) ||
      !next.interpretation?.hypothesisOutcomes?.length)
  ) {
    next.status = hasAttachedResults(record)
      ? "results_attached"
      : "recipe_locked"
  }
  if (next.status === "results_attached") {
    next.runLogs = (next.runLogs || []).filter(hasResultText)
    next.resultTables = (next.resultTables || []).filter(hasResultText)
    if (!hasAttachedResults(next)) next.status = "recipe_locked"
  }
  if (next.status !== "interpreted") next.interpretation = undefined
  next.gates = buildExperimentGates(next)
  return next
}

export function buildExperimentGates(
  record: ExperimentRecord,
  requireResults = false
): GateResult[] {
  const gates: GateResult[] = []
  const locale = record.locale

  if (!filledList(record.hypotheses)) {
    gates.push({
      id: "missing-hypotheses",
      severity: "BLOCK",
      message:
        locale === "zh" ? "缺少可证伪假设" : "Missing falsifiable hypotheses"
    })
  }
  if (!namedBaselines(record.baselines)) {
    gates.push({
      id: "missing-baselines",
      severity: "BLOCK",
      message:
        locale === "zh"
          ? "缺少基线（须含强基线/SOTA 候选）"
          : "Missing baselines (include a strong/SOTA candidate)"
    })
  } else {
    if (record.baselines.some(b => !b.evidenceLevel || !filled(b.why))) {
      gates.push({
        id: "unverified-baseline",
        severity: "WARN",
        message:
          locale === "zh"
            ? "请核实基线选择理由和证据层级"
            : "Verify the rationale and evidence level for each baseline"
      })
    }
    const hasSotaHint = record.baselines.some(b =>
      /sota|strong|state[- ]of[- ]the[- ]art|强基线|当前最好/i.test(
        `${b.name} ${b.why}`
      )
    )
    if (!hasSotaHint) {
      gates.push({
        id: "weak-baseline-risk",
        severity: "WARN",
        message:
          locale === "zh"
            ? "未明确标注强基线/SOTA 候选（假基线风险）"
            : "No explicit strong/SOTA baseline marked (weak-baseline risk)",
        fixHint:
          locale === "zh"
            ? "在 baselines 中加入当年强基线并标注证据层级"
            : "Add a current strong baseline with evidence level"
      })
    }
  }
  if (!filledList(record.datasets)) {
    gates.push({
      id: "missing-datasets",
      severity: "BLOCK",
      message: locale === "zh" ? "尚未指定数据集" : "Datasets not specified"
    })
  }
  if (!filledList(record.metrics)) {
    gates.push({
      id: "missing-metrics",
      severity: "BLOCK",
      message: locale === "zh" ? "缺少主指标" : "Missing primary metrics",
      fixHint:
        locale === "zh"
          ? "在左侧「指标」中至少填写一项主指标（如 WER、Accuracy）"
          : "Add at least one primary metric in Metrics (e.g. WER, Accuracy)"
    })
  }
  if (!filled(record.failureCriteria)) {
    gates.push({
      id: "missing-failure",
      severity: "BLOCK",
      message:
        locale === "zh"
          ? "缺少失败判据（何时判定假设失败）"
          : "Missing failure criteria"
    })
  }
  if (!filledList(record.robustnessChecks)) {
    gates.push({
      id: "missing-robustness",
      severity: "INFO",
      message:
        locale === "zh"
          ? "建议补充稳健性检查"
          : "Consider adding robustness checks"
    })
  }

  if (
    !filledList(record.expectedArtifacts) ||
    !filled(record.computePlan) ||
    !filledList(record.ablations)
  ) {
    gates.push({
      id: "incomplete-reproduction-plan",
      severity: "WARN",
      message:
        locale === "zh"
          ? "请补充消融、产物清单和资源预算，或说明不适用的原因"
          : "Specify ablations, artifacts and compute budget or explain exclusions"
    })
  }

  // G5 applies to stale archives and direct API clients as well as the UI.
  if (
    (requireResults ||
      record.status === "results_attached" ||
      record.status === "interpreted" ||
      record.interpretation) &&
    !hasAttachedResults(record)
  ) {
    gates.push({
      id: "g5-no-results",
      severity: "BLOCK",
      message:
        locale === "zh"
          ? "无 runLog/resultTable 时禁止写数值结果叙事"
          : "No runLog/resultTable — numeric result narrative is forbidden",
      fixHint:
        locale === "zh"
          ? "粘贴真实日志或结果表后再解读"
          : "Attach real logs or result tables before interpreting"
    })
  }

  if (
    record.status === "interpreted" &&
    !record.interpretation?.hypothesisOutcomes?.length
  ) {
    gates.push({
      id: "missing-interpretation",
      severity: "BLOCK",
      message:
        locale === "zh"
          ? "缺少有效的假设解读，请重新解读结果"
          : "Missing hypothesis outcomes. Interpret the results again."
    })
  }

  if (
    record.interpretation?.claimChecks?.some(c => c.verdict === "OVERSTATED")
  ) {
    gates.push({
      id: "overstated-claims",
      severity: "WARN",
      message:
        locale === "zh"
          ? "存在夸大声称（OVERSTATED）"
          : "Overstated claim(s) detected"
    })
  }
  if (
    record.interpretation?.claimChecks?.some(
      c =>
        c.verdict === "NOT_SUPPORTED" || c.verdict === "PROVENANCE_INSUFFICIENT"
    )
  ) {
    gates.push({
      id: "unsupported-claims",
      severity: "BLOCK",
      message:
        locale === "zh"
          ? "存在无证据或不充分出处的声称"
          : "Unsupported or provenance-insufficient claim(s)"
    })
  }

  if (gates.length === 0) {
    gates.push({
      id: "clear",
      severity: "CLEAR",
      message: locale === "zh" ? "本次检查通过" : "Checks passed"
    })
  }
  return gates
}

export function experimentToMarkdown(record: ExperimentRecord): string {
  const zh = record.locale === "zh"
  const lines = [
    zh ? "# 实验记录" : "# Experiment Record",
    "",
    (zh ? "- 状态 " : "- Status: ") + record.status,
    (zh ? "- 选题 " : "- Idea: ") + (record.ideaTitle || record.ideaId || "—"),
    (zh ? "- 创建时间 " : "- Created: ") + record.createdAt,
    ""
  ]
  function section(name: string, entries?: string[]) {
    lines.push("## " + name, ...(entries || []).map(s => "- " + s), "")
  }
  section(zh ? "假设" : "Hypotheses", record.hypotheses)
  section(
    zh ? "基线" : "Baselines",
    record.baselines.map(
      b => "**" + b.name + "** (" + (b.evidenceLevel || "L?") + ") " + b.why
    )
  )
  section(zh ? "数据集" : "Datasets", record.datasets)
  section(zh ? "指标" : "Metrics", record.metrics)
  section(zh ? "消融" : "Ablations", record.ablations)
  section(zh ? "稳健性" : "Robustness", record.robustnessChecks)
  section(zh ? "失败判据" : "Failure criteria", [record.failureCriteria || "—"])
  section(zh ? "预期产物" : "Expected artifacts", record.expectedArtifacts)
  section(zh ? "资源预算" : "Compute plan", [record.computePlan || "—"])
  if (record.checklist?.length) {
    section(zh ? "复现检查清单" : "Reproducibility checklist", record.checklist)
  }

  // Preserve source labels, rows and indentation used by the interpretation.
  const sources = experimentSources(record)
  if (sources.length) {
    lines.push(zh ? "## 已附实验材料" : "## Attached results", "")
    for (const { source, text } of sources) {
      lines.push("### " + source, "", literalBlock(text), "")
    }
  }
  function appendEvidence(evidence?: ExperimentEvidence[]) {
    for (const item of evidence || []) {
      lines.push("  - [" + item.source + "]", "", literalBlock(item.quote), "")
    }
  }
  if (
    sources.length &&
    record.status === "interpreted" &&
    record.interpretation
  ) {
    const interpretation = record.interpretation
    lines.push(zh ? "## 解读" : "## Interpretation", "")
    if (interpretation.summary) lines.push(interpretation.summary, "")
    for (const o of interpretation.hypothesisOutcomes || []) {
      lines.push("- [" + o.outcome + "] " + o.hypothesis + " — " + o.note)
      appendEvidence(o.evidence)
    }
    lines.push("")
    for (const c of interpretation.claimChecks || []) {
      lines.push("- [" + c.verdict + "] " + c.claim)
      appendEvidence(c.evidence)
    }
    if (interpretation.risks?.length) {
      lines.push("")
      section(zh ? "风险" : "Risks", interpretation.risks)
    }
  }
  lines.push("", zh ? "## 完整性检查" : "## Gates")
  for (const g of record.gates || []) {
    lines.push("- [" + g.severity + "] " + g.message)
  }
  return lines.join("\n")
}
