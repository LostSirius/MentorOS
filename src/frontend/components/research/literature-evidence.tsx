import { useContext } from "react"
import type { LiteratureSearch } from "@/lib/research-contracts"
import {
  CopilotContext,
  type LiteraturePaper,
  type LiteratureReviewResult
} from "@/context/copilot-context"
import { literatureLink, searchOutcome } from "@/lib/literature-result"

type ReportProps = {
  result: LiteratureReviewResult
  zh: boolean
}

/** Resolve links exclusively from the packet, never from generated Markdown. */
export function citedText(text: string, papers: LiteraturePaper[]) {
  if (typeof text !== "string") return ""
  return text.split(/(\[P[1-9]\d*\])/g).map((part, index) => {
    if (index % 2 === 0) return part
    const paper = papers.find(item => item.id === part.slice(1, -1))
    const href = literatureLink(paper?.url)
    return paper && href ? (
      <a
        key={index}
        href={href}
        target="_blank"
        rel="noreferrer"
        title={paper.title}
        aria-label={part + " " + paper.title}
        className="rounded-sm px-0.5 font-mono text-[0.9em] text-sky-800 underline decoration-sky-700/40 underline-offset-2 hover:decoration-current dark:text-sky-300"
      >
        {part}
      </a>
    ) : (
      part
    )
  })
}

export function SearchLog({
  searches,
  zh
}: {
  searches: LiteratureSearch[]
  zh: boolean
}) {
  return (
    <ol className="mt-1 space-y-1 break-words">
      {searches.map((search, i) => (
        <li key={i}>
          <strong>{search.source}</strong> · {searchOutcome(search, zh)} ·{" "}
          {search.query}
        </li>
      ))}
    </ol>
  )
}

export function LiteratureChecks({ result, zh }: ReportProps) {
  const { setLiteratureReview } = useContext(CopilotContext)
  const gates = result.gates ?? []
  const searches = result.evidence?.searches ?? []
  const blocked = gates.filter(g => g.severity === "BLOCK")
  const warnings = gates.filter(g => g.severity === "WARN")
  const limitations = result.quality.limitations
  const questions = result.researchQuestions ?? []
  const canAccept =
    gates.length > 0 &&
    !blocked.length &&
    !!result.review.sections.length &&
    !!result.evidence?.papers?.length &&
    questions.length >= 2 &&
    questions.every(q => q.locked)
  const setAccepted = (checked: boolean) => {
    if (checked && !canAccept) return
    const acceptedAt = checked ? new Date().toISOString() : undefined
    setLiteratureReview(current =>
      current &&
      current.createdAt === result.createdAt &&
      current.topic === result.topic
        ? { ...current, acceptedAt }
        : current
    )
  }
  return (
    <details className="rounded-xl border border-stone-200/80 bg-white/70 px-3 py-2 text-xs leading-5 text-stone-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/70">
      <summary className="cursor-pointer font-medium">
        {zh ? "证据核查与检索记录" : "Evidence checks and search log"}
        <span className="ml-2">
          {result.acceptedAt
            ? zh
              ? "已确认"
              : "Accepted"
            : zh
              ? "草稿"
              : "Draft"}
        </span>
        {!!blocked.length && (
          <span className="ml-2 text-rose-700 dark:text-rose-300">
            {blocked.length} {zh ? "项阻断" : "BLOCK"}
          </span>
        )}
        {!!warnings.length && (
          <span className="ml-2 text-amber-700 dark:text-amber-300">
            {warnings.length} {zh ? "项提醒" : "WARN"}
          </span>
        )}
      </summary>
      <ul className="mt-2 space-y-1">
        {gates.map(gate => (
          <li key={gate.id}>
            <strong>
              {gate.severity} · {gate.id}
            </strong>{" "}
            {gate.message}
          </li>
        ))}
        {limitations.map((note, i) => (
          <li key={i}>{note}</li>
        ))}
      </ul>
      <label className="mt-2 flex items-center gap-2 font-medium">
        <input
          type="checkbox"
          disabled={!canAccept && !result.acceptedAt}
          checked={!!result.acceptedAt}
          onChange={event => setAccepted(event.target.checked)}
        />
        {zh
          ? "我已核对原文并接受综述结论"
          : "I checked the sources and accept the survey conclusions"}
        {result.acceptedAt && (
          <time dateTime={result.acceptedAt}>{result.acceptedAt}</time>
        )}
      </label>
      {!gates.length && (
        <p>
          {zh
            ? "此存档缺少核查结果，请重新检索。"
            : "This archive has no evidence checks. Rerun the search."}
        </p>
      )}
      {!!searches.length && (
        <div className="mt-2 border-t border-stone-200/80 pt-2 dark:border-white/10">
          <p>
            {zh
              ? "每次查询返回的记录数（去重前）"
              : "Records per query before deduplication"}{" "}
            · {result.evidence?.retrievedAt}
          </p>
          <SearchLog searches={searches} zh={zh} />
        </div>
      )}
    </details>
  )
}

export function LiteratureAnswers({ result, zh }: ReportProps) {
  if (!result.researchQuestions?.length) return null
  return (
    <section className="rounded-xl border border-stone-200/80 bg-white/70 p-4 text-xs leading-6 text-stone-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/70">
      <h3 className="mb-2 text-sm font-semibold">
        {zh ? "研究问题与回答" : "Research questions and answers"}
      </h3>
      <dl className="space-y-2">
        {result.researchQuestions.map(question => {
          const answer = result.review.answersToRQs?.find(
            item => item.questionId === question.id
          )
          return (
            <div key={question.id}>
              <dt className="font-semibold">
                {question.id} · {question.text}
                {!question.locked && (
                  <span className="ml-1 font-normal">
                    {zh ? "（未锁定）" : "(unlocked)"}
                  </span>
                )}
              </dt>
              {answer && <dd>{citedText(answer.answer, result.papers)}</dd>}
            </div>
          )
        })}
      </dl>
    </section>
  )
}
