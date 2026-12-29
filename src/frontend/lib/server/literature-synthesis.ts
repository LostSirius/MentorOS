import type {
  GateResult,
  LiteraturePacket,
  Locale,
  ResearchQuestion
} from "@/lib/research-contracts"
import {
  asObject,
  hasJointCitation,
  list,
  literatureCitationChecks
} from "./literature-citations"
import { literatureSurveyTitle } from "./literature-locale"
import type { RetrievedPaper } from "./literature-selection"
import type { LiteratureSearch } from "./scholarly-search"

type SurveyInput = {
  topic: string
  locale: Locale
  questions: ResearchQuestion[]
  papers: RetrievedPaper[]
  searches: LiteratureSearch[]
  excludedConflicts: number
  synthesisIssue?: string
}

/** Only allow the model to contribute checked narrative fields. All metadata,
 * counts, references, timelines, question IDs and gates belong to the server. */
export function normalizeLiteratureSurvey(
  raw: unknown,
  input: SurveyInput
): Omit<LiteraturePacket, "domains" | "evidence"> {
  const {
    topic,
    locale,
    questions,
    papers,
    searches,
    excludedConflicts,
    synthesisIssue
  } = input
  const zh = locale === "zh"
  const result = asObject(raw)
  const review = asObject(result.review)
  const lineage = asObject(result.lineage)
  const poster = asObject(result.poster)
  const { issues, prose, label, paperDetails } =
    literatureCitationChecks(papers)
  const details = paperDetails(result.papers)
  const codeCount = papers.filter(p => p.code).length
  const abstractCount = papers.filter(p => p.evidenceLevel === "L2").length
  const unknownAuthor = zh ? "作者未列出" : "Author not listed"
  const metadataOnly = papers.length - abstractCount
  const inventory = zh
    ? `纳入 ${papers.length} 篇文献，${abstractCount} 篇提供摘要${metadataOnly ? `，${metadataOnly} 篇仅有书目信息` : ""}。`
    : `Selected records: ${papers.length}. With abstracts: ${abstractCount}.${metadataOnly ? ` Metadata only: ${metadataOnly}.` : ""}`
  const unconfirmed = zh
    ? "[未确认：未从检索结果中获得可引用的回答]"
    : "[unconfirmed: no citable answer from the retrieved evidence]"

  const cards = papers.map(paper => {
    const item = details.get(paper.id)
    const summary = prose(item?.summary, [paper.id])
    const brief = prose(item?.brief, [paper.id])
    const method = label(item?.method)
    const fallback =
      paper.evidenceLevel === "L2"
        ? zh
          ? "可查阅检索到的原始摘要"
          : "See the retrieved abstract"
        : zh
          ? "仅检索到书目信息，暂无摘要"
          : "Metadata only. No abstract retrieved"
    return {
      ...paper,
      brief: brief || summary || fallback + " [" + paper.id + "]",
      summary: summary || brief || fallback + " [" + paper.id + "]",
      method: method && paper.abstract.includes(method) ? method : undefined,
      datasets: list(item?.datasets)
        .filter(
          (s): s is string =>
            typeof s === "string" && !!s.trim() && paper.abstract.includes(s)
        )
        .slice(0, 5),
      results: []
    }
  })
  const timeline = cards
    .map(paper => ({
      year: paper.year,
      method: paper.method || paper.title,
      paperId: paper.id,
      contribution: paper.brief
    }))
    .sort((a, b) => a.year - b.year)
  const references = papers.map(
    paper =>
      "[" +
      paper.id +
      "] " +
      (paper.authors.join(", ") || unknownAuthor) +
      ". " +
      paper.title +
      ". " +
      (paper.venue ? paper.venue + ". " : "") +
      paper.year +
      ". " +
      paper.url
  )

  const narrative = prose(lineage.narrative)
  const threads = list(lineage.threads)
    .map(asObject)
    .flatMap(item => {
      const ids = list(item.paperIds)
      const paperIds = Array.from(
        new Set(
          ids.filter(
            (id): id is string =>
              typeof id === "string" && papers.some(p => p.id === id)
          )
        )
      )
      if (!paperIds.length || paperIds.length !== ids.length) {
        issues.add("citation")
        return []
      }
      const name = label(item.name)
      const description = prose(item.description, paperIds)
      return name && description ? [{ name, description, paperIds }] : []
    })
  const abstract = prose(review.abstract)
  const sections = list(review.sections)
    .map(asObject)
    .flatMap(item => {
      const heading = label(item.heading)
      const content = prose(item.content)
      return heading && content ? [{ heading, content }] : []
    })
  const supportedItems = (value: unknown) =>
    list(value)
      .map(s => prose(s))
      .filter(Boolean)
  const gaps = supportedItems(review.gaps)
  const futureDirections = supportedItems(review.futureDirections)
  const answers = list(review.answersToRQs).map(asObject)
  const answersToRQs = questions.map(question => {
    const matches = answers.filter(item => item.questionId === question.id)
    const answer = matches.length === 1 ? prose(matches[0].answer) : ""
    return { questionId: question.id, answer: answer || unconfirmed }
  })
  const problem = prose(poster.problem)
  const keyFindings = supportedItems(poster.keyFindings)
  const takeaway = prose(poster.takeaway)

  const limitations = [
    zh
      ? "检索结果仅含摘要或元数据。请打开原文，逐项核对结论、方法和数值。"
      : "Only abstracts and metadata were retrieved. Check claims, methods and numbers against the full text."
  ]
  if (synthesisIssue) limitations.unshift(synthesisIssue)
  if (codeCount)
    limitations.push(
      zh
        ? "候选代码来自摘要中的公开链接，请核对仓库用途和作者。"
        : "Candidate repositories were linked in abstracts. Check their authors and purpose."
    )
  if (issues.size)
    limitations.push(
      zh
        ? "已移除含有无效引用、来源不匹配或超出摘要证据的生成内容。"
        : "Generated content with invalid citations, mismatched sources or unsupported claims was removed."
    )

  const citationIssue = limitations[limitations.length - 1]
  const failedSources = Array.from(
    new Set(searches.filter(s => s.status === "error").map(s => s.source))
  )
  const locked = questions.length >= 2 && questions.every(q => q.locked)
  const unanswered = answersToRQs
    .filter(a => a.answer === unconfirmed)
    .map(a => a.questionId)
  const matchingTitles = papers.filter(p => p.sameTitleIds?.length)
  const thin =
    papers.length < 3 ||
    abstractCount < 3 ||
    failedSources.length > 0 ||
    matchingTitles.length > 0
  if (matchingTitles.length) {
    const groups = new Set(
      matchingTitles.map(p =>
        [p.id, ...p.sameTitleIds!]
          .sort()
          .map(id => "[" + id + "]")
          .join(" ")
      )
    )
    limitations.push(
      (zh
        ? "以下记录题名相同，可能来自同一研究。请核对版本后再统计独立研究数。"
        : "These records share a title and may report the same study. Compare versions before counting independent studies. ") +
        [...groups].join(" · ")
    )
  }
  const assigned = threads.flatMap(t => t.paperIds)
  const taxonomy =
    threads.length > 1 &&
    assigned.length === new Set(assigned).size &&
    papers
      .filter(p => p.evidenceLevel === "L2")
      .every(p => assigned.includes(p.id))
  const weaving =
    sections.length > 0 && sections.every(s => hasJointCitation(s.content))
  const incomplete = !abstract || !sections.length
  const unknownAuthors = papers.filter(p => !p.authors.length).length
  const gates: GateResult[] = [
    {
      id: "G1",
      severity: excludedConflicts || unknownAuthors ? "WARN" : "INFO",
      message: zh
        ? "已按检索记录生成参考文献。排除元数据冲突记录 " +
          excludedConflicts +
          " 条，缺少作者 " +
          unknownAuthors +
          " 条。链接可访问性需人工复核。"
        : "Excluded " +
          excludedConflicts +
          " conflicting records. " +
          unknownAuthors +
          " records lack authors. Check link availability manually."
    },
    {
      id: "G3.Angle",
      severity: !locked || unanswered.length ? "BLOCK" : "CLEAR",
      message: !locked
        ? zh
          ? "研究问题尚未锁定。请确认 2 至 3 个问题后重新检索。"
          : "Research questions are unlocked. Confirm 2–3 questions and rerun."
        : unanswered.length
          ? (zh
              ? "以下问题尚无证据支持的回答 "
              : "Answers still need evidence for ") + unanswered.join(", ")
          : zh
            ? "已锁定研究问题并逐条提供带引用的回答。"
            : "Locked questions have individual cited answers."
    },
    {
      id: "G3.Coverage",
      severity: thin ? "WARN" : "INFO",
      message:
        inventory +
        (failedSources.length
          ? (zh ? "部分检索请求失败，涉及 " : " Some requests failed for ") +
            failedSources.join(", ")
          : zh
            ? "请复核研究方向覆盖情况。"
            : " Check coverage across subtopics.")
    },
    {
      id: "G3.Citation",
      severity: issues.size || incomplete ? "BLOCK" : "INFO",
      message: issues.size
        ? citationIssue
        : incomplete
          ? zh
            ? "缺少可引用的综述摘要或章节，请复核检索记录后重试。"
            : "The cited abstract or sections are incomplete. Review the evidence and retry."
          : zh
            ? "引用编号与入选文献对应。请逐句核实原意。"
            : "Citation IDs match selected records. Check each claim against its source."
    },
    {
      id: "G3.Taxonomy",
      severity: taxonomy ? "INFO" : "WARN",
      message: taxonomy
        ? zh
          ? "摘要文献均已分组，请复核主题边界。"
          : "Abstracts are grouped. Check thematic boundaries."
        : zh
          ? "主题分组不完整或存在交叉，请人工核对。"
          : "Review missing or overlapping topic assignments."
    },
    {
      id: "G3.Calibration",
      severity:
        issues.has("quantity") || abstractCount < papers.length
          ? "WARN"
          : "INFO",
      message: zh
        ? "L2 摘要仅支持方向性判断，L3 书目信息仅用于定位文献。"
        : "L2 abstracts support broad findings. L3 metadata identifies the work only."
    },
    {
      id: "G3.Weaving",
      severity: "INFO",
      message: weaving
        ? zh
          ? "各节均有同句多篇引用，请复核比较条件。"
          : "Sections contain joint citations. Check comparison conditions."
        : zh
          ? "部分主题缺少同句交叉引用，请补充对比。"
          : "Add comparisons with joint citations where evidence allows."
    }
  ]

  return {
    version: 1,
    createdAt: new Date().toISOString(),
    locale,
    topic,
    researchQuestions: questions,
    gates,
    papers: cards,
    lineage: { narrative: narrative || inventory, threads },
    review: {
      abstract: abstract || inventory,
      sections,
      gaps,
      futureDirections,
      answersToRQs
    },
    timeline,
    references,
    poster: {
      title: literatureSurveyTitle(locale, topic),
      subtitle: inventory,
      problem: problem || abstract || inventory,
      methodEvolution: timeline.map(
        entry => entry.year + " · " + entry.method + " [" + entry.paperId + "]"
      ),
      keyFindings,
      takeaway: takeaway || unconfirmed
    },
    quality: {
      topicRelevanceEstimate:
        Math.round(
          (100 * papers.reduce((sum, p) => sum + p.relevance, 0)) /
            (papers.length || 1)
        ) / 100,
      codeCoverage: Math.round((100 * codeCount) / (papers.length || 1)) / 100,
      limitations
    }
  }
}
