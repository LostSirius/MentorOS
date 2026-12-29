/** Deterministic summary of the current session. Never dispatch a model call. */
import {
  buildExperimentGates,
  hasAttachedResults,
  type ExperimentRecord
} from "@/lib/experiment-types"
import { buildFigureGates, type FigureSession } from "@/lib/figure-types"
import {
  hasIdeaContent,
  isIdeaConfirmed,
  SCORE_KEYS,
  type IdeaCard
} from "@/lib/idea-types"
import {
  experimentForHandoff,
  hasConfirmedPolish,
  isExperimentStale
} from "@/lib/research-handoff"
import type { ResearchInputs } from "@/lib/research-inputs"
import type { ResearchModuleId } from "@/lib/research-modules"
import { reviewForManuscript, type ReviewSession } from "@/lib/review-types"
import {
  buildWritingGates,
  POLISH_WRITING_MODES,
  type WritingSession
} from "@/lib/writing-types"

import type {
  LiteratureReviewResult,
  GateSeverity,
  Locale as OverviewLocale,
  GateResult,
  ModulePipelineStatus,
  PassportItem,
  ScoreChip,
  GapItem,
  OverviewState
} from "@/lib/research-contracts"
export type {
  GateSeverity,
  Locale as OverviewLocale,
  ModulePipelineStatus,
  PassportItem,
  ScoreChip,
  GapItem,
  OverviewState
} from "@/lib/research-contracts"

/** Workflow order for the pipeline strip (not left-nav order). */
export const OVERVIEW_PIPELINE: ResearchModuleId[] = [
  "literature",
  "idea",
  "experiment",
  "writing",
  "figures",
  "review",
  "polish",
  "overview"
]

export type OverviewInputs = {
  inputs?: ResearchInputs
  literatureReview?: LiteratureReviewResult | null
  ideaCard?: IdeaCard | null
  ideaCandidatesCount?: number
  experimentRecord?: ExperimentRecord | null
  writingSession?: WritingSession | null
  figureSession?: FigureSession | null
  reviewSession?: ReviewSession | null
  locale?: OverviewLocale
  notes?: string
}

// Unknown dates stay unknown, including for a v1 file without any timestamps.
function latestDate(...values: (string | undefined)[]): string {
  let latest = ""
  for (const value of values) {
    if (typeof value !== "string" || !Number.isFinite(Date.parse(value)))
      continue
    if (!latest || Date.parse(value) > Date.parse(latest)) latest = value
  }
  return latest
}

function summary(value: string, limit = 200): string {
  const text = value.replace(/\s+/g, " ").trim()
  return text.length > limit ? text.slice(0, limit - 1) + "…" : text
}

const rank = { BLOCK: 0, WARN: 1, INFO: 2, CLEAR: 3 }
type Stage = Exclude<ResearchModuleId, "overview">
type Artifact = Pick<PassportItem, "id" | "kind" | "title"> & {
  createdAt?: string
}

export function buildOverviewState(input: OverviewInputs): OverviewState {
  const {
    literatureReview: lit,
    ideaCard: idea,
    experimentRecord: record,
    inputs
  } = input
  const draft = input.writingSession?.current
  const review = input.reviewSession?.current
  const locale =
    input.locale ||
    draft?.locale ||
    review?.locale ||
    idea?.locale ||
    lit?.locale ||
    "en"
  const zh = locale === "zh"
  const passport: PassportItem[] = []
  const scores: ScoreChip[] = []
  const gaps: GapItem[] = []
  const modules: OverviewState["modules"] = {}

  // Derive each badge, passport entry and action from the same findings.
  function gap(
    moduleId: Stage,
    id: string,
    severity: GateSeverity,
    message: string
  ) {
    gaps.push({
      id,
      moduleId,
      cta: moduleId,
      severity,
      message: summary(message)
    })
  }

  function checks(moduleId: Stage, gates: GateResult[] = [], figure?: number) {
    const prefix = figure ? (zh ? "图 " : "Figure ") + figure + " · " : ""
    const seen = new Set<string>()
    for (const g of [...gates].sort(
      (a, b) => rank[a?.severity] - rank[b?.severity]
    )) {
      if (g?.severity !== "BLOCK" && g?.severity !== "WARN") continue
      const id = [moduleId, figure, "gate", g.id].filter(Boolean).join("-")
      if (seen.has(id)) continue
      seen.add(id)
      gap(moduleId, id, g.severity, prefix + (g.message || g.fixHint || g.id))
    }
  }

  function stage(
    moduleId: Stage,
    status: ModulePipelineStatus,
    item?: Artifact,
    related: GateResult[] = []
  ) {
    let gateSummary: GateSeverity = status === "ready" ? "CLEAR" : "INFO"
    for (const g of gaps) {
      if (g.moduleId === moduleId && rank[g.severity] < rank[gateSummary])
        gateSummary = g.severity
    }
    for (const g of related) {
      if (rank[g.severity] < rank[gateSummary]) gateSummary = g.severity
    }
    modules[moduleId] = {
      status:
        gateSummary === "BLOCK"
          ? "blocked"
          : gateSummary === "WARN" && status === "ready"
            ? "partial"
            : status
    }
    if (item)
      passport.push({
        ...item,
        moduleId,
        gateSummary,
        title: summary(item.title, 120),
        createdAt: latestDate(item.createdAt)
      })
  }

  if (lit) {
    const gates = lit.gates ?? []
    checks("literature", gates)
    const questions = lit.researchQuestions ?? []
    const accepted = latestDate(lit.acceptedAt)
    if (!gates.some(g => g.severity === "BLOCK")) {
      if (
        !gates.length ||
        !lit.papers?.length ||
        !lit.evidence?.papers?.length ||
        !lit.review?.sections?.length
      ) {
        gap(
          "literature",
          "gap-lit-checks",
          "WARN",
          zh
            ? "综述或检索证据不完整，请重新检索并核对来源。"
            : "Search again to restore missing survey text, evidence or checks."
        )
      } else if (questions.length < 2 || !questions.every(q => q.locked)) {
        gap(
          "literature",
          "gap-lit-rq",
          "WARN",
          zh
            ? "请锁定研究问题后重新检索。"
            : "Lock the research questions and rerun the search."
        )
      } else if (!accepted) {
        gap(
          "literature",
          "gap-lit-accept",
          "WARN",
          zh
            ? "请核对文献原文并确认综述结论。"
            : "Check the sources and confirm the survey conclusions."
        )
      }
    }
    stage("literature", accepted ? "ready" : "partial", {
      id: "lit",
      kind: "LiteraturePacket",
      title: lit.topic || (zh ? "文献包" : "Literature packet"),
      createdAt: latestDate(lit.createdAt) || lit.evidence?.retrievedAt
    })
    if (modules.literature)
      modules.literature.packetId = lit.createdAt || lit.evidence?.retrievedAt
    if (lit.papers?.length) {
      const metrics = [
        [
          "lit-rel",
          zh ? "文献相关度估计" : "Estimated relevance",
          lit.quality?.topicRelevanceEstimate
        ],
        [
          "lit-code",
          zh ? "含代码仓库链接的文献占比" : "Papers with repository links",
          lit.quality?.codeCoverage
        ]
      ] as const
      for (const [id, label, n] of metrics) {
        if (Number.isFinite(n) && n >= 0 && n <= 1)
          scores.push({
            id,
            label,
            value: Math.round(n * 100) + "%",
            moduleId: "literature"
          })
      }
    }
  } else {
    gap(
      "literature",
      "gap-lit",
      "WARN",
      zh
        ? "确定研究问题并检索文献。"
        : "Define the questions and search the literature."
    )
    stage("literature", "empty")
  }

  if (idea) {
    const confirmed = isIdeaConfirmed(idea)
    const gates = idea.gates ?? []
    const fatal =
      idea.fatalFlaws?.filter(f => f.severity === "FATAL").length ?? 0
    const pivot = idea.verdict === "reject_and_pivot"
    if (!idea.researchQuestions?.some(q => hasIdeaContent(q.text))) {
      gap(
        "idea",
        "gap-rq",
        "BLOCK",
        zh
          ? "请为选题补充可检验的研究问题。"
          : "Add a testable research question to the idea."
      )
    }
    if (confirmed && idea.handoff?.forced) {
      gap(
        "idea",
        "gap-forced",
        fatal || pivot ? "BLOCK" : "WARN",
        zh
          ? "作者已确认带风险进入实验。请在投稿前复核选题风险。"
          : "The author overrode the risk for experimentation. Reassess the idea before submission."
      )
    }
    checks("idea", gates)
    if (
      (fatal || pivot) &&
      !gates.some(g => g.severity === "BLOCK") &&
      !confirmed
    ) {
      gap(
        "idea",
        "gap-fatal",
        "BLOCK",
        zh
          ? "请处理致命风险或转向建议，重新评估选题。"
          : "Address the fatal risk or pivot recommendation and reassess the idea."
      )
    }
    if (
      !confirmed &&
      !gaps.some(g => g.moduleId === "idea" && g.severity === "BLOCK")
    ) {
      gap(
        "idea",
        "gap-idea-confirm",
        "WARN",
        zh
          ? "请复核选题评估并确认进入实验。"
          : "Check the evaluation and confirm the handoff to Experiment."
      )
    }
    stage("idea", confirmed ? "ready" : "partial", {
      id: "idea",
      kind: "IdeaCard",
      title: idea.title || (zh ? "选题" : "Idea"),
      createdAt: idea.createdAt
    })
    if (modules.idea) modules.idea.cardId = idea.id || idea.candidateId
    const labels = zh
      ? ["效果", "速度", "稳健性", "成本", "适用范围"]
      : SCORE_KEYS
    const values: number[] = []
    for (const [index, key] of SCORE_KEYS.entries()) {
      const dimension = idea.scores?.[key]
      const n = dimension?.score
      if (
        !Number.isInteger(n) ||
        n < 1 ||
        n > 5 ||
        !hasIdeaContent(dimension.rationale)
      )
        continue
      values.push(n)
      scores.push({
        id: "idea-" + key,
        label: labels[index],
        value: n + "/5",
        moduleId: "idea"
      })
    }
    if (values.length === SCORE_KEYS.length) {
      const avg = values.reduce((a, b) => a + b) / values.length
      scores.push({
        id: "idea-avg",
        label: zh ? "选题五维均分" : "Idea average",
        value: Math.round(avg * 10) / 10 + "/5",
        moduleId: "idea"
      })
    }
  } else {
    const candidates = Boolean(input.ideaCandidatesCount)
    gap(
      "idea",
      "gap-idea",
      "WARN",
      candidates
        ? zh
          ? "请选择并评估候选选题。"
          : "Choose and assess a candidate."
        : zh
          ? "提出一个可检验的选题。"
          : "Propose a testable idea."
    )
    stage("idea", candidates ? "partial" : "empty")
  }

  const experimentRecord = experimentForHandoff(record, idea)
  const hasExperimentResults = hasAttachedResults(experimentRecord)
  if (record) {
    if (isExperimentStale(record, idea)) {
      gap(
        "experiment",
        "gap-exp-stale",
        "BLOCK",
        zh
          ? "实验对应旧选题。请按当前确认的选题重新设计实验。"
          : "This experiment belongs to a previous idea. Rebuild the plan for the confirmed idea."
      )
    } else {
      const gates = buildExperimentGates(record)
      checks("experiment", gates)
      if (!hasExperimentResults && !gates.some(g => g.id === "g5-no-results")) {
        gap(
          "experiment",
          "gap-results",
          "WARN",
          record.status === "draft"
            ? zh
              ? "请确认并锁定实验方案。"
              : "Check and lock the experiment plan."
            : zh
              ? "请附上运行日志或结果表。"
              : "Attach the run logs or result tables."
        )
      }
    }
    stage("experiment", hasExperimentResults ? "ready" : "partial", {
      id: "exp",
      kind: "ExperimentRecord",
      createdAt: record.createdAt,
      title: hasExperimentResults
        ? zh
          ? "实验记录与结果"
          : "Experiment and results"
        : zh
          ? "实验方案"
          : "Experiment plan"
    })
    if (modules.experiment) modules.experiment.recordId = record.createdAt
  } else {
    gap(
      "experiment",
      "gap-exp",
      "INFO",
      zh
        ? "如需实测数据，请设计实验。"
        : "Plan an experiment if measurements are needed."
    )
    stage("experiment", "empty")
  }

  const content = draft?.content?.trim() || ""
  const isRevision = draft && POLISH_WRITING_MODES.includes(draft.mode)
  const writingGates = draft
    ? buildWritingGates(draft, { experimentRecord })
    : []
  const revisionGate = (g: GateResult) =>
    g.id === "g7-pending-diff" || g.id === "feedback-pending"
  if (draft && content) {
    checks(
      "writing",
      writingGates.filter(g => !revisionGate(g))
    )
    if (draft.mode === "outline") {
      gap(
        "writing",
        "gap-outline",
        "WARN",
        zh ? "当前仅有大纲，请补充正文。" : "Expand the outline into a draft."
      )
    } else if (draft.publicationMode !== "final") {
      gap(
        "writing",
        "gap-final",
        "WARN",
        zh
          ? "当前为草稿。请切换到定稿模式核对正文。"
          : "Check the current draft in Final mode."
      )
    }
    stage(
      "writing",
      "ready",
      {
        id: "writing",
        kind: "WritingBundle",
        createdAt: draft.createdAt,
        title:
          draft.mode === "outline"
            ? zh
              ? "论文大纲"
              : "Outline"
            : zh
              ? "当前稿件"
              : "Current manuscript"
      },
      writingGates
    )
  } else {
    const previous = input.writingSession?.history?.[0]
    if (previous?.bundle) {
      gap(
        "writing",
        "gap-writing-history",
        "WARN",
        zh
          ? "当前稿为空，请从历史版本恢复或撰写正文。"
          : "Restore a saved version or write a current draft."
      )
      stage("writing", "partial", {
        id: "writing-hist",
        kind: "WritingBundle",
        createdAt: previous.createdAt,
        title: zh ? "历史稿件" : "Archived draft"
      })
    } else {
      gap(
        "writing",
        "gap-writing",
        "WARN",
        zh ? "撰写或载入正文。" : "Write or load a draft."
      )
      stage("writing", "empty")
    }
  }

  const figures = input.figureSession?.figures ?? []
  if (figures.length) {
    for (const [index, spec] of figures.entries()) {
      checks(
        "figures",
        buildFigureGates(spec, { hasExperimentResults, experimentRecord }),
        index + 1
      )
    }
    stage("figures", "ready", {
      id: "figures",
      kind: "FigureSet",
      title: (zh ? "图表 × " : "Figures × ") + figures.length,
      createdAt: latestDate(...figures.map(f => f.createdAt))
    })
  } else {
    gap(
      "figures",
      "gap-figures",
      "INFO",
      zh
        ? "如需图表，请填写图表主张。"
        : "Define a claim for any figures you need."
    )
    stage("figures", "empty")
  }

  if (review) {
    const manuscript = inputs?.reviewManual
      ? inputs.reviewManuscript || ""
      : draft?.content || ""
    const differentDraft = Boolean(
      inputs?.reviewManual && content && manuscript.trim() !== content
    )
    const checked = reviewForManuscript(
      review,
      manuscript,
      draft,
      experimentRecord,
      inputs?.reviewTruncated
    )
    if (differentDraft) {
      gap(
        "review",
        "gap-review-draft",
        "BLOCK",
        zh
          ? "手动送审稿与写作稿不同。请导入当前写作稿并重新审稿。"
          : "The manual review text differs from the writing draft. Import and review the current draft."
      )
    }
    checks("review", checked.gates)
    const stale =
      differentDraft || checked.gates.some(g => g.id === "review-stale")
    const n = checked.overall
    if (!stale && n != null && Number.isInteger(n) && n >= 1 && n <= 10) {
      scores.push({
        id: "review-overall",
        label: zh ? "审稿总分" : "Review overall",
        value: n + "/10",
        moduleId: "review"
      })
    }
    stage("review", "ready", {
      id: "review",
      kind: "ReviewReport",
      createdAt: review.createdAt,
      title: stale
        ? zh
          ? "旧版或其他稿件的审稿报告"
          : "Review of another version"
        : zh
          ? "审稿报告"
          : "Review report"
    })
  } else {
    gap(
      "review",
      "gap-review",
      "WARN",
      zh
        ? "请对当前稿件进行投稿前审稿。"
        : "Review the current manuscript before submission."
    )
    stage(
      "review",
      inputs?.reviewManual && inputs.reviewManuscript?.trim()
        ? "partial"
        : "empty"
    )
  }

  if (draft && content && isRevision && typeof draft.polishBase === "string") {
    const confirmed = hasConfirmedPolish(draft)
    checks("polish", writingGates.filter(revisionGate))
    if (!confirmed && !writingGates.some(revisionGate)) {
      gap(
        "polish",
        "gap-polish",
        "INFO",
        zh
          ? "当前版本没有已采纳的改动。"
          : "No edits were accepted for this version."
      )
    }
    stage(
      "polish",
      confirmed ? "ready" : "partial",
      {
        id: "polish",
        kind: "PolishBundle",
        createdAt: draft.createdAt,
        title: confirmed
          ? zh
            ? "作者已采纳修改"
            : "Author-approved edits"
          : zh
            ? "修改建议"
            : "Proposed edits"
      },
      writingGates
    )
  } else if (content || inputs?.polishDraft?.trim()) {
    checks("polish", writingGates.filter(revisionGate))
    if (!writingGates.some(revisionGate)) {
      gap(
        "polish",
        "gap-polish",
        "INFO",
        content
          ? zh
            ? "可按需润色或返修当前稿件。"
            : "Polish or revise the draft if needed."
          : zh
            ? "请先载入粘贴的稿件。"
            : "Load the pasted draft before revising."
      )
    }
    stage("polish", "partial")
  } else {
    stage("polish", "empty")
  }

  // Stable ties follow the workflow. Fix existing work before suggesting new modules.
  gaps.sort(
    (a, b) =>
      rank[a.severity] - rank[b.severity] ||
      Number(modules[a.moduleId]?.status === "empty") -
        Number(modules[b.moduleId]?.status === "empty")
  )
  const readiness =
    gaps[0]?.severity === "BLOCK"
      ? "red"
      : !passport.length || gaps[0]?.severity === "WARN"
        ? "yellow"
        : "green"
  modules.overview = {
    status: !passport.length
      ? "empty"
      : readiness === "red"
        ? "blocked"
        : readiness === "yellow"
          ? "partial"
          : "ready"
  }
  const nextActions: OverviewState["nextActions"] = []
  for (const { cta, message, severity } of gaps) {
    if (severity === "INFO" && readiness !== "green") break
    if (!cta || nextActions.some(action => action.moduleId === cta)) continue
    nextActions.push({ moduleId: cta, label: message })
    if (nextActions.length === 3) break
  }
  return {
    version: 1,
    modules,
    passport,
    scores,
    gaps,
    readiness,
    nextActions,
    locale,
    notes: input.notes,
    updatedAt: latestDate(
      ...passport.map(p => p.createdAt),
      lit?.acceptedAt,
      idea?.handoff?.confirmedAt,
      record?.updatedAt
    )
  }
}

/** The v1 notes importer also supports old passports without scores or CTAs. */
export function isOverviewState(value: unknown): value is OverviewState {
  if (!value || typeof value !== "object") return false
  const { version, notes, passport } = value as Partial<OverviewState>
  return (
    version === 1 &&
    (notes == null || typeof notes === "string") &&
    Array.isArray(passport) &&
    passport.every(
      p =>
        typeof p?.kind === "string" &&
        typeof p.title === "string" &&
        Object.hasOwn(rank, p.gateSummary)
    )
  )
}

export function normalizeOverviewState(raw: unknown): OverviewState | null {
  return isOverviewState(raw) ? raw : null
}

const materialNames: Record<string, [string, string]> = {
  LiteraturePacket: ["文献综述", "Literature survey"],
  IdeaCard: ["选题卡", "Research idea"],
  ExperimentRecord: ["实验记录", "Experiment record"],
  WritingBundle: ["稿件", "Manuscript"],
  FigureSet: ["图表", "Figures"],
  ReviewReport: ["审稿报告", "Review report"],
  PolishBundle: ["修改记录", "Revisions"]
}

export function materialName(kind: string, zh: boolean) {
  return Object.hasOwn(materialNames, kind)
    ? materialNames[kind][zh ? 0 : 1]
    : kind
}

export function overviewToMarkdown(state: OverviewState): string {
  const zh = state.locale === "zh"
  const unknown = zh ? "时间未记录" : "Date not recorded"
  const names = {
    literature: "文献",
    idea: "选题",
    experiment: "实验",
    writing: "撰写",
    figures: "图表",
    review: "审稿",
    polish: "润色",
    overview: "总览"
  }
  const name = (moduleId: ResearchModuleId) => (zh ? names[moduleId] : moduleId)
  const statuses = {
    empty: "空",
    partial: "待核对",
    blocked: "受阻",
    ready: "检查通过"
  }
  const readiness = {
    red: zh ? "存在阻断项" : "Blocked",
    yellow: zh ? "待核对" : "Needs verification",
    green: zh
      ? "检查通过，待作者确认"
      : "Checks passed, awaiting author approval"
  }
  const lines = [
    "# " +
      (zh ? "论文总览" : "Paper overview") +
      " · " +
      readiness[state.readiness],
    "",
    zh ? "投稿仍需作者确认。" : "Submission requires author approval.",
    "",
    "- " +
      (zh ? "最近记录" : "Latest record") +
      " · " +
      (latestDate(state.updatedAt) || unknown),
    ""
  ]
  function section(title: string) {
    lines.push("", "## " + title, "")
  }
  if (state.nextActions?.length) {
    section(zh ? "下一步" : "Next actions")
    for (const action of state.nextActions) {
      lines.push(
        "- " +
          (typeof action === "string"
            ? action
            : name(action.moduleId) + " · " + action.label)
      )
    }
  }
  section(zh ? "研究进度" : "Research progress")
  for (const id of OVERVIEW_PIPELINE) {
    const status = state.modules?.[id]?.status || "empty"
    lines.push("- " + name(id) + " · " + (zh ? statuses[status] : status))
  }
  section(zh ? "材料清单" : "Research materials")
  for (const item of state.passport) {
    lines.push(
      "- [" +
        item.gateSummary +
        "] " +
        materialName(item.kind, zh) +
        " · " +
        summary(item.title) +
        " · " +
        (latestDate(item.createdAt) || unknown)
    )
  }
  if (state.scores?.length) {
    section(zh ? "指标与评分" : "Indicators and scores")
    for (const chip of state.scores)
      lines.push("- " + chip.label + " · " + chip.value)
  }
  if (state.gaps?.length) {
    section(zh ? "待核对事项" : "Open issues")
    for (const item of state.gaps)
      lines.push(
        "- **" +
          item.severity +
          "** [" +
          name(item.moduleId) +
          "] " +
          item.message
      )
  }
  if (state.notes?.trim()) {
    section(zh ? "备注" : "Notes")
    lines.push(state.notes)
  }
  return lines.join("\n")
}
