import { expandBilingualQueries } from "@/lib/domain-lexicon"
import type { ResearchQuestion } from "@/lib/research-contracts"

/** A generated brief stays editable and unconfirmed until the user locks it. */
export function literatureQuestions(
  topic: string,
  locale: "en" | "zh",
  input?: unknown
): ResearchQuestion[] {
  const questions: ResearchQuestion[] = []
  for (const item of Array.isArray(input) ? input : []) {
    const text =
      typeof item?.text === "string" ? item.text.trim().slice(0, 500) : ""
    if (!text || questions.some(q => q.text === text)) continue
    questions.push({
      id: "RQ" + (questions.length + 1),
      text,
      locked: item.locked === true
    })
    if (questions.length === 3) break
  }
  if (questions.length) return questions
  const sample =
    locale === "zh"
      ? [
          "围绕“" + topic + "”，已有研究主要考察了哪些问题？",
          "这些研究对“" + topic + "”的结论在哪些条件下存在分歧或证据空白？"
        ]
      : [
          "Which questions about “" +
            topic +
            "” have the retrieved studies investigated?",
          "Under which conditions do findings on “" +
            topic +
            "” disagree or remain uncertain?"
        ]
  return sample.map((text, i) => ({ id: "RQ" + (i + 1), text, locked: false }))
}

export function literatureQueryPlan(topic: string) {
  const plan = expandBilingualQueries(topic)
  const original = topic.trim()
  // Do not substitute generic AI/ML results for a Chinese topic the
  // domain lexicon could not translate.
  if (!plan.domains.length && /[\u3400-\u9fff]/.test(original)) {
    const phrases = plan.phrases.filter(value => /[\u3400-\u9fff]/.test(value))
    return {
      ...plan,
      primaryEn: original,
      phrases: Array.from(new Set([original, ...phrases])),
      backgroundZh: "未匹配到细分领域，使用原始检索词",
      backgroundEn: "No domain match. Searching the original terms."
    }
  }
  if (/[\u3400-\u9fff]/.test(original)) return plan
  return {
    ...plan,
    primaryEn: original,
    phrases: Array.from(new Set([original, ...plan.phrases]))
  }
}
