import {
  experimentSources,
  hasAttachedResults,
  hasResultText,
  measurementTokens,
  resultBody,
  type ExperimentRecord
} from "@/lib/experiment-types"
import { auditCitations } from "@/lib/research-citations"
import type { GateResult, WritingBundle } from "@/lib/writing-types"

type Draft = Omit<WritingBundle, "gates">
export type WritingEvidenceOptions = {
  /** Current, non-stale record after experimentForHandoff. */
  experimentRecord?: ExperimentRecord | null
  /** Legacy callers only. A flag cannot establish a quotation or a measurement. */
  hasExperimentResults?: boolean
}

// These cues flag sentences for review. Matching a number cannot establish
// its metric, population, direction of effect or causal interpretation.
const OBSERVED =
  /\b(?:we (?:have )?(?:achieved?|obtain(?:ed)?|observed|measured|outperformed|got)|our (?:model|method|system|approach) (?:achieve[ds]|outperform(?:s|ed)|reach(?:es|ed)|improve[ds])|(?:results?|experiments?|data) (?:show(?:ed|s)?|indicate[ds]?|demonstrate[ds]?|reveal(?:ed|s)?|confirm(?:ed|s)?))\b|(?:我们|本方法|本模型)(?:实现了|取得了?|达到|获得了|观察到|测得|优于|超过)|(?:实验|结果|数据)(?:显示|表明|证明|发现|证实)/i
const METRIC =
  /\b(?:accuracy|recall|precision|f1(?:[- ]score)?|auc|auroc|bleu|rouge|mse|latency|throughput|loss|runtime|improv(?:ed|ement)|outperformed|reduced|scored)\b|\bp\s*[<=>≤≥]|准确率|精确率|召回率|耗时|时延|吞吐量|损失|提高了?|提升了?|降低了?|下降了?/i
const PLAN =
  /\b(?:if|would|will (?:test|measure|assess|evaluate)|plan(?:ned)? to|expect(?:ed)? to|aim to|target(?:ing)?|hypothesize|anticipated)\b|若|如果|计划|拟(?:将|在|用|对)|预期|预计|有望|目标为|假设/i
const CONDITIONAL =
  /^(?:if\b|若|如果)[^,，]*(?:,\s*(?:we (?:would|will|plan)|then)|，\s*(?:我们)?(?:将|则|拟))/i
const CAUSAL =
  /\b(?:causes?|caused|proves?|proven|demonstrates? causality)\b|证明了|导致了|因果关系/i

export function writingEvidenceGates(
  draft: Draft,
  options: WritingEvidenceOptions = {}
): GateResult[] {
  const gates: GateResult[] = []
  const zh = draft.locale === "zh"
  const final = draft.publicationMode === "final"
  const record = options.experimentRecord
  const attached =
    "experimentRecord" in options
      ? hasAttachedResults(record)
      : Boolean(options.hasExperimentResults)
  const rows = draft.evidenceMap ?? []
  const quoted = rows.filter(row => /^(?:log|table):\d+$/i.test(row.source))
  const values = new Set<string>()
  let needsResults =
    final &&
    draft.mode !== "outline" &&
    draft.section === "results" &&
    Boolean(draft.content.trim())
  let overstatesPaper = false

  for (const sentence of draft.content.split(/[。！？!?；;\n]|\.(?=\s|$)/)) {
    if (!sentence.trim()) continue
    const plain = sentence
      .replace(/^\s*(?:#+\s*)?\d+[.)、]\s*/, "")
      .replace(
        /\b(?:fig(?:ure)?|table|section|appendix)\s+\d+(?:\.\d+)*|[图表]\s*\d+|第\s*\d+\s*[节章]/gi,
        ""
      )
    const measured =
      /\d\s*[%％]|±\s*\d/.test(plain) ||
      (METRIC.test(plain) && measurementTokens(plain).length > 0)
    const observed = OBSERVED.test(sentence)
    if (!measured && !observed && !CAUSAL.test(sentence)) continue
    const linked = /\[\s*p\d/i.test(sentence)
      ? auditCitations({ content: sentence, sources: draft.sources }).linked
      : []
    if (
      linked.length &&
      !/\b(?:we|our)\b|我们|本(?:文|研究|方法|模型)/i.test(sentence)
    ) {
      if (
        measured ||
        CAUSAL.test(sentence) ||
        linked.some(p => p.level === "L3")
      ) {
        overstatesPaper = true
      }
      continue
    }
    if (!observed && !measured) continue
    if (
      !final &&
      ((!observed && PLAN.test(sentence)) || CONDITIONAL.test(sentence.trim()))
    )
      continue
    needsResults = true
    for (const n of measurementTokens(plain)) values.add(n)
  }

  if (overstatesPaper) {
    gates.push({
      id: "g2-citation-strength",
      severity: final ? "BLOCK" : "WARN",
      message: zh
        ? "文献论断可能超出摘要或书目可支持的范围（G2）"
        : "A claim may exceed the cited abstract or metadata (G2)",
      fixHint: zh
        ? "L3 仅说明研究主题，L2 可概括发现方向。数字或因果结论需查阅原文。"
        : "Use L3 for topics and L2 for directional findings. Check figures and causality against full text."
    })
  }

  if (!needsResults && !quoted.length) return gates
  const stale =
    draft.experimentCreatedAt && record?.createdAt !== draft.experimentCreatedAt
  if (!attached || stale) {
    gates.push({
      id: "g2-provenance",
      severity: "BLOCK",
      message: zh
        ? "结果论断或证据条目缺少对应的已附实验记录（G2/G5）"
        : "Result claims or evidence entries lack matching attached results (G2/G5)",
      fixHint: zh
        ? "在实验模块确认日志或结果表。草稿中可明确写成待测计划。"
        : "Attach logs or tables in Experiment. Drafts may describe planned measurements."
    })
    return gates
  }

  const references = new Set(quoted.map(row => row.source))
  const observations = new Map<string, { text: string; values: Set<string> }>()
  for (const item of record ? experimentSources(record) : []) {
    if (!references.has(item.source)) continue
    const text = resultBody(item.text)
    observations.set(item.source, {
      text,
      values: new Set(measurementTokens(text))
    })
  }
  const cited = new Set<string>()
  let validQuote = false
  let invalidQuote = false
  for (const entry of quoted) {
    const observation = observations.get(entry.source)
    const quote = typeof entry.quote === "string" ? entry.quote.trim() : ""
    if (
      !observation ||
      !hasResultText(quote) ||
      !observation.text.includes(quote) ||
      entry.level !== "L1"
    ) {
      invalidQuote = true
      continue
    }
    validQuote = true
    for (const n of measurementTokens(quote)) {
      if (observation.values.has(n)) cited.add(n)
      else invalidQuote = true
    }
  }
  if (invalidQuote || (needsResults && !validQuote)) {
    gates.push({
      id: "g2-result-quote",
      severity: invalidQuote || final ? "BLOCK" : "WARN",
      message: zh
        ? "请核对实验来源编号和原文摘录（G2）"
        : "Verify experiment source labels and exact excerpts (G2)",
      fixHint: zh
        ? "请在证据表中将 log:1 或 table:1 与对应材料里的原文片段配对。"
        : "Pair log:1 or table:1 with a literal excerpt from that attachment in the evidence map."
    })
  }
  const unmatched = [...values].filter(n => !cited.has(n))
  if (unmatched.length) {
    gates.push({
      id: "g2-result-number",
      severity: "BLOCK",
      message: zh
        ? "以下结果数值未在对应实验摘录中找到（G2） " +
          unmatched.slice(0, 8).join("、")
        : "No matching experimental excerpt for these values (G2) " +
          unmatched.slice(0, 8).join(", "),
      fixHint: zh
        ? "逐项核实指标、符号、小数位和百分号。"
        : "Check each metric, sign, decimal place and percent unit."
    })
  }
  return gates
}
