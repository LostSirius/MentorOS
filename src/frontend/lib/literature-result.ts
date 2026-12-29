import type {
  LiteratureReviewResult,
  LiteratureSearch
} from "./research-contracts"
import { quoteMetadata } from "./research-markdown"

function array<T>(value: T[] | null | undefined): T[] {
  return Array.isArray(value) ? value : []
}

/** Both canvases and archived packets must retain the same evidence ledger.
 * Never promote a legacy, possibly generated summary into a source abstract. */
export function normalizeLiteratureResult(
  raw: Partial<LiteratureReviewResult>,
  defaultTopic = ""
): LiteratureReviewResult {
  const topic = raw.topic || defaultTopic
  return {
    version: raw.version,
    createdAt: raw.createdAt,
    acceptedAt: raw.acceptedAt,
    locale: raw.locale,
    topic,
    researchQuestions: array(raw.researchQuestions),
    gates: array(raw.gates),
    papers: array(raw.papers),
    review: {
      abstract: raw.review?.abstract || "",
      sections: array(raw.review?.sections),
      gaps: array(raw.review?.gaps),
      futureDirections: array(raw.review?.futureDirections),
      answersToRQs: array(raw.review?.answersToRQs)
    },
    lineage: {
      narrative: raw.lineage?.narrative || "",
      threads: array(raw.lineage?.threads)
    },
    timeline: array(raw.timeline),
    references: array(raw.references),
    poster: {
      title: raw.poster?.title || topic,
      subtitle: raw.poster?.subtitle || "",
      problem: raw.poster?.problem || "",
      methodEvolution: array(raw.poster?.methodEvolution),
      keyFindings: array(raw.poster?.keyFindings),
      takeaway: raw.poster?.takeaway || ""
    },
    quality: {
      topicRelevanceEstimate: raw.quality?.topicRelevanceEstimate ?? 0,
      codeCoverage: raw.quality?.codeCoverage ?? 0,
      limitations: array(raw.quality?.limitations)
    },
    evidence: raw.evidence,
    domains: array(raw.domains),
    queryPlan: raw.queryPlan
  }
}

export function literatureLink(value: string | undefined) {
  if (!value || !/^https?:\/\/[^\s\\]+$/i.test(value)) return undefined
  try {
    const url = new URL(value)
    return url.username || url.password ? undefined : url.href
  } catch {
    return undefined
  }
}

export function searchOutcome(search: LiteratureSearch, zh: boolean) {
  if (search.status === "ok") {
    const date = search.cachedAt
    return date
      ? String(search.count) +
          (zh ? "（缓存于 " + date + "）" : " (cached at " + date + ")")
      : String(search.count)
  }
  if (search.timedOut) return zh ? "请求超时" : "timed out"
  if (search.httpStatus === 429)
    return zh ? "请求限流 (HTTP 429)" : "rate limited (HTTP 429)"
  return (
    (zh ? "请求失败" : "failed") +
    (search.httpStatus ? " (HTTP " + search.httpStatus + ")" : "")
  )
}

export function literatureMarkdown(
  result: LiteratureReviewResult,
  zh: boolean
): string {
  const { review, evidence, queryPlan } = result
  const heading = (name: string) => "\n## " + name + "\n"
  const paragraph = (value: string) => value.replace(/[\r\n]+/g, " ")
  const bullets = (name: string, items: string[]) =>
    items.length ? [heading(name), ...items.map(s => "- " + s)] : []
  const answers = new Map(
    review.answersToRQs?.map(item => [item.questionId, item.answer])
  )
  return [
    "# " +
      (zh ? "文献调研 · " : "Literature research · ") +
      paragraph(result.topic),
    "",
    [evidence?.retrievedAt, evidence?.source].filter(Boolean).join(" · "),
    result.acceptedAt
      ? (zh ? "作者已确认 · " : "Accepted by the author · ") + result.acceptedAt
      : zh
        ? "草稿 · 作者尚未确认结论"
        : "Draft · Awaiting author confirmation",
    ...bullets(
      zh ? "研究问题" : "Research questions",
      (result.researchQuestions ?? []).map(q => {
        const state = q.locked
          ? zh
            ? "已锁定"
            : "locked"
          : zh
            ? "草稿"
            : "draft"
        const answer = answers.get(q.id)
        return (
          "**" +
          q.id +
          " (" +
          state +
          ")** " +
          paragraph(q.text) +
          (answer ? "\n  " + answer : "")
        )
      })
    ),
    ...bullets(
      zh ? "核查结果" : "Evidence checks",
      (result.gates ?? []).map(
        gate => "**" + gate.id + " · " + gate.severity + "** " + gate.message
      )
    ),
    ...bullets(zh ? "局限" : "Limitations", result.quality.limitations),
    ...bullets(
      zh ? "领域背景" : "Domain background",
      (result.domains ?? []).map(d =>
        zh ? d.labelZh + " / " + d.labelEn : d.labelEn + " / " + d.labelZh
      )
    ),
    (zh ? queryPlan?.backgroundZh : queryPlan?.backgroundEn) || "",
    queryPlan?.primaryEn
      ? (zh ? "\n主要检索词 " : "\nPrimary query · ") +
        paragraph(queryPlan.primaryEn)
      : "",
    ...bullets(
      zh ? "检索记录" : "Search log",
      (evidence?.searches ?? []).map(
        search =>
          search.source +
          " · " +
          searchOutcome(search, zh) +
          " · " +
          paragraph(search.query)
      )
    ),
    heading(zh ? "研究脉络" : "Lineage"),
    result.lineage?.narrative || "",
    ...(result.lineage?.threads ?? []).flatMap(thread => [
      "\n### " + thread.name + "\n",
      thread.description,
      thread.paperIds.map(id => "[" + id + "]").join(" ")
    ]),
    heading(zh ? "综述摘要" : "Review abstract"),
    review.abstract,
    ...review.sections.flatMap(section => [
      "\n### " + section.heading + "\n",
      section.content
    ]),
    ...bullets(zh ? "研究空白" : "Research gaps", review.gaps),
    ...bullets(zh ? "后续方向" : "Future directions", review.futureDirections),
    ...bullets(
      zh ? "论文简报" : "Paper briefs",
      result.papers.map(paper => {
        const source = [paper.evidenceLevel, ...(paper.sources ?? [])]
          .filter(Boolean)
          .join(" · ")
        const link = literatureLink(paper.url)
        return (
          "**[" +
          paper.id +
          "] " +
          quoteMetadata(paper.title) +
          "** (" +
          paper.year +
          ") " +
          source +
          "\n  " +
          (paper.brief || paper.summary) +
          (link ? "\n  <" + link + ">" : "")
        )
      })
    ),
    ...bullets(
      zh ? "时间线" : "Timeline",
      result.timeline.map(
        entry => entry.year + " · " + entry.method + " · " + entry.contribution
      )
    ),
    ...bullets(
      zh ? "参考文献" : "References",
      result.papers.length
        ? result.papers.map(paper => {
            const link = literatureLink(paper.url)
            const entry = [
              paper.authors.join(", "),
              paper.title,
              paper.venue,
              paper.year || ""
            ]
              .filter(Boolean)
              .join(". ")
            return (
              "[" +
              paper.id +
              "] " +
              quoteMetadata(entry) +
              (link ? ". <" + link + ">" : "")
            )
          })
        : result.references.map(quoteMetadata)
    )
  ].join("\n")
}
