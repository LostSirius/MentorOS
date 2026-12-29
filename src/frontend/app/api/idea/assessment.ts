import {
  hasIdeaContent,
  PAPER_TYPES,
  SCORE_KEYS,
  type FatalFlaw,
  type GateResult,
  type IdeaCandidate,
  type IdeaCard,
  type IdeaLocale,
  type IdeaPaperType,
  type IdeaScores
} from "@/lib/idea-types"
import { z } from "zod"

const text = z.string().trim().refine(hasIdeaContent)
const line = (value: unknown) => (hasIdeaContent(value) ? value.trim() : "")
const key = (value: string) =>
  value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[.。!?！？]+$/, "")
    .trim()

function paperType(raw: unknown): IdeaPaperType {
  return PAPER_TYPES.find(type => type === raw) ?? "other"
}

/** Rebuild identities and provenance locally. A brainstorm cannot return a verdict. */
export function normalizeCandidates(raw: unknown): IdeaCandidate[] {
  const rows = Array.isArray(raw)
    ? raw
    : (raw as { candidates?: unknown })?.candidates
  if (!Array.isArray(rows)) return []

  const candidates: IdeaCandidate[] = []
  const seen = new Set<string>()
  for (const item of rows) {
    const title = line(item?.title)
    const oneLiner = line(item?.oneLiner)
    if (!title || !oneLiner || seen.has(key(oneLiner))) continue
    seen.add(key(oneLiner))
    candidates.push({
      id: `C${candidates.length + 1}`,
      title,
      oneLiner,
      paperType: paperType(item.paperType),
      inspiration: line(item.inspiration) || undefined,
      source: "brainstorm"
    })
    if (candidates.length === 7) break
  }
  return candidates
}

const dimensionAliases: Record<keyof IdeaScores, string[]> = {
  higher: ["effectiveness", "quality", "更高", "效果"],
  faster: ["speed", "latency", "更快", "速度"],
  stronger: ["robustness", "reliability", "更强", "更稳", "鲁棒"],
  cheaper: ["cost", "更省", "成本"],
  broader: ["generality", "generalization", "coverage", "更广", "泛化"]
}

const dimension = z.object({
  score: z.union([
    z.number().int().min(1).max(5),
    z
      .string()
      .trim()
      .regex(/^[1-5]$/)
      .transform(Number)
  ]),
  rationale: text
})

/** Retain supported provider aliases, never guess a missing value or clip a 10-point scale. */
function normalizeScores(raw: unknown): IdeaScores | null {
  if (!raw || typeof raw !== "object") return null
  const object = raw as Record<string, unknown>
  const scores =
    object.dimensions ??
    object.dimensionScores ??
    object.radar ??
    object.fiveDimensions ??
    object.axes ??
    raw
  if (!scores || typeof scores !== "object") return null
  const rows: [unknown, unknown][] = Array.isArray(scores)
    ? scores.map(row => [
        row?.dimension ?? row?.key ?? row?.name ?? row?.id ?? row?.axis,
        row
      ])
    : Object.entries(scores)
  const result: Partial<IdeaScores> = {}
  for (const [label, value] of rows) {
    const name = line(label).toLowerCase()
    const axis = SCORE_KEYS.find(
      k => k === name || dimensionAliases[k].includes(name)
    )
    if (!axis) continue
    if (result[axis] || !value || typeof value !== "object") return null
    const row = value as Record<string, unknown>
    const parsed = dimension.safeParse({
      score:
        row.score ??
        row.value ??
        row.rating ??
        row.points ??
        row.s ??
        row.分数 ??
        row.评分,
      rationale:
        row.rationale ??
        row.reason ??
        row.explanation ??
        row.mechanism ??
        row.detail ??
        row.理由 ??
        row.机制
    })
    if (!parsed.success) return null
    result[axis] = parsed.data
  }
  return SCORE_KEYS.every(k => result[k]) ? (result as IdeaScores) : null
}

const questionId = z.string().trim().min(1)
const hypothesis = z
  .object({
    questionId,
    prediction: text,
    comparator: text,
    outcome: text,
    falsifier: text
  })
  .refine(h => key(h.prediction) !== key(h.falsifier))

const evaluation = z.object({
  title: text.optional(),
  oneLiner: text.optional(),
  paperType: z.string().optional(),
  researchQuestions: z
    .array(z.object({ id: questionId, text }))
    .min(1)
    .max(5),
  hypotheses: z
    .array(z.union([hypothesis, text]))
    .min(1)
    .max(5),
  fatalFlaws: z.array(
    z.object({
      id: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^F(?:[1-9]|10)$/),
      severity: z
        .string()
        .trim()
        .toUpperCase()
        .pipe(z.enum(["FATAL", "MAJOR", "CRITICAL"])),
      detail: text,
      mitigation: z.string().nullish()
    })
  ),
  verdict: z.enum([
    "strong_accept",
    "accept_with_revisions",
    "reject_and_pivot"
  ]),
  capabilityFit: z.string().nullish(),
  venueSuggestion: z.string().nullish(),
  revisionAdvice: z.array(z.string()).nullish()
})

/** The v1 experiment contract consumes strings. Keep the test conditions with each prediction. */
function describeTest(
  test: z.infer<typeof hypothesis>,
  locale: IdeaLocale
): string {
  const { questionId, prediction, comparator, outcome, falsifier } = test
  return locale === "zh"
    ? `[${questionId}] ${prediction}　对照：${comparator}　观测指标：${outcome}　反证条件：${falsifier}`
    : `[${questionId}] ${prediction} · Comparator: ${comparator} · Outcome: ${outcome} · Evidence against: ${falsifier}`
}

export function normalizeIdeaCard(
  raw: unknown,
  candidate: IdeaCandidate,
  locale: IdeaLocale,
  sourceLiteratureId?: string
): { card: IdeaCard } | { message: string } {
  const zh = locale === "zh"
  const parsed = evaluation.safeParse(raw)
  if (!parsed.success) {
    return {
      message: zh
        ? "评估缺少有效的研究问题、假设、风险审查或裁决。请补充选题细节后重试。"
        : "Incomplete evaluation. Check the research questions, hypotheses, risk audit and verdict, then retry."
    }
  }
  const data = parsed.data
  const ids = new Set(data.researchQuestions.map(q => q.id))
  const tests = data.hypotheses.filter(h => typeof h !== "string")
  if (
    ids.size !== data.researchQuestions.length ||
    tests.some(h => !ids.has(h.questionId)) ||
    (tests.length > 0 &&
      (tests.length !== data.hypotheses.length ||
        new Set(tests.map(h => h.questionId)).size !== ids.size))
  ) {
    return {
      message: zh
        ? "研究问题与假设无法一一对应。请明确每个问题的预测和反证条件后重试。"
        : "Each test must link to a valid question, and every question needs a prediction. Please retry."
    }
  }
  const scores = normalizeScores((raw as Record<string, unknown>).scores)
  if (!scores) {
    return {
      message: zh
        ? "五维评估不完整。每一维都需要 1 至 5 的整数评分和具体理由，请重新评估。"
        : "Incomplete scoring. Each of the five dimensions needs an integer from 1 to 5 and a rationale. Retry evaluation."
    }
  }

  const gates: GateResult[] = []
  const flaws: FatalFlaw[] = data.fatalFlaws.map(f => ({
    id: f.id,
    severity: f.severity === "MAJOR" ? "MAJOR" : "FATAL",
    detail: f.detail,
    mitigation: line(f.mitigation) || undefined
  }))
  // Inspect the entire audit before applying the two-FATAL display limit.
  const fatals = flaws
    .filter(f => f.severity === "FATAL")
    .sort((a, b) => Number(b.id === "F10") - Number(a.id === "F10"))
  const requiresPivot =
    fatals.length >= 2 ||
    fatals.some(f => f.id === "F10" || !f.mitigation) ||
    data.fatalFlaws.some(f => f.severity === "CRITICAL")
  let verdict = data.verdict
  if (requiresPivot) verdict = "reject_and_pivot"
  if (fatals.length) {
    if (verdict === "strong_accept") verdict = "accept_with_revisions"
    gates.push({
      id: fatals.length >= 2 ? "too-many-fatals" : "fatal-unmitigated",
      severity: "BLOCK",
      message: zh
        ? `有 ${fatals.length} 项致命风险。建议的缓解措施仍需验证。`
        : `${fatals.length} unresolved FATAL risk(s). Suggested mitigations still need verification.`,
      fixHint: zh
        ? "修订选题后重新评估。"
        : "Revise the candidate and re-evaluate."
    })
  } else if (verdict === "reject_and_pivot") {
    gates.push({
      id: "pivot",
      severity: "BLOCK",
      message: zh
        ? "评估建议转向，请先复核选题。"
        : "The evaluation recommends a pivot. Review the candidate first."
    })
  }

  const values = SCORE_KEYS.map(k => scores[k].score).sort((a, b) => b - a)
  if (verdict === "strong_accept" && (values[0] < 4 || values[1] < 3)) {
    verdict = "accept_with_revisions"
    gates.push({
      id: "weak-scores",
      severity: "WARN",
      message: zh
        ? "五维评分不足以支持强接受，请复核相对优势和代价。"
        : "Scores do not justify strong acceptance. Recheck the proposed gains and trade-offs."
    })
  }
  if (
    values[0] === values[4] ||
    new Set(SCORE_KEYS.map(k => key(scores[k].rationale))).size < 5
  ) {
    gates.push({
      id: "collapsed-scores",
      severity: "WARN",
      message: zh
        ? "分数全部相同或理由重复，请逐维核对机制。"
        : "All scores match or rationales repeat. Check the mechanism behind each dimension."
    })
  }
  if (!tests.length) {
    gates.push({
      id: "manual-hypothesis-check",
      severity: "WARN",
      message: zh
        ? "假设采用旧版文本格式，请逐条确认对应问题、对照、观测指标和反证条件。"
        : "These hypotheses use the text format. Verify each question, comparator, outcome and falsifier."
    })
  }

  return {
    card: {
      version: 1,
      candidateId: candidate.id,
      sourceLiteratureId,
      title: data.title ?? candidate.title,
      oneLiner: data.oneLiner ?? candidate.oneLiner,
      paperType: paperType(data.paperType ?? candidate.paperType),
      researchQuestions: data.researchQuestions,
      hypotheses: data.hypotheses.map(h =>
        typeof h === "string" ? h : describeTest(h, locale)
      ),
      scores,
      fatalFlaws: [
        ...fatals.slice(0, 2),
        ...flaws.filter(f => f.severity === "MAJOR")
      ],
      capabilityFit: line(data.capabilityFit) || undefined,
      venueSuggestion: line(data.venueSuggestion) || undefined,
      revisionAdvice: data.revisionAdvice
        ?.map(line)
        .filter(Boolean)
        .slice(0, 6),
      verdict,
      locale,
      createdAt: new Date().toISOString(),
      gates: gates.length
        ? gates
        : [
            {
              id: "clear",
              severity: "CLEAR",
              message: zh ? "门禁通过" : "Gates clear"
            }
          ]
    }
  }
}
