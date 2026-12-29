"use client"

import { useContext, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { CopilotContext } from "@/context/copilot-context"
import type { WritingBundle } from "@/lib/writing-types"
import {
  auditCitations,
  changedSourceIds,
  packetSources,
  type CitationSource
} from "@/lib/research-citations"

type Props = {
  bundle: WritingBundle
  onBind?: (source: CitationSource) => void
}

function SourceLink({ source }: { source: CitationSource }) {
  return (
    <div className="min-w-0 [overflow-wrap:anywhere]">
      <a
        href={source.url}
        target="_blank"
        rel="noreferrer"
        className="font-medium text-sky-800 underline decoration-sky-600/40 underline-offset-2 hover:decoration-current dark:text-sky-300"
      >
        {source.title}
      </a>
      <p className="mt-1 text-xs text-stone-600 dark:text-white/70">
        {[
          source.authors.slice(0, 3).join(", ") +
            (source.authors.length > 3 ? "…" : ""),
          source.year,
          source.level
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </div>
  )
}

/** Show the bibliography for this version even when the active search changes.
 * Resolving a label is an author action, never implicit in review or export. */
export function CitationPanel({ bundle, onBind }: Props) {
  const { i18n } = useTranslation()
  const zh = i18n.language?.startsWith("zh")
  const { literatureReview } = useContext(CopilotContext)
  const current = useMemo(
    () => packetSources(literatureReview),
    [literatureReview]
  )
  const { linked, missing, malformed } = auditCitations(bundle)
  const total = linked.length + missing.length
  if (!total && !malformed) return null

  const bound = new Map(linked.map(source => [source.id, source]))
  const changed = new Set(changedSourceIds(linked, current))
  const pending = [...missing, ...changed]
  const reviewable = current.filter(
    s => pending.includes(s.id) && s.title && s.url && !s.conflict
  )
  const count =
    reviewable.length +
    missing.filter(id => !reviewable.some(s => s.id === id)).length
  return (
    <details className="min-w-0 rounded-2xl border border-stone-200 bg-white p-4 text-sm dark:border-white/10 dark:bg-[#12151a]">
      <summary className="cursor-pointer font-semibold text-stone-800 dark:text-white/90">
        {zh ? "正文引用" : "Citations"} · {linked.length}/{total}
        {count > 0 || malformed ? (
          <span className="ml-2 text-xs font-medium text-amber-800 dark:text-amber-300">
            {zh ? "待核对" : "Check sources"}
          </span>
        ) : null}
      </summary>
      <p className="mt-2 text-xs leading-relaxed text-stone-600 dark:text-white/70">
        {zh
          ? "已关联的编号 / 正文编号。L2 为摘要，L3 为书目信息。请逐一核对论断与原文。"
          : "Linked labels / labels in the text. L2 means abstract, L3 metadata. Check each claim against the original."}
      </p>
      {malformed && (
        <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">
          {zh
            ? "请分开标注，例如 [P1] [P2]。"
            : "Use separate labels, such as [P1] [P2]."}
        </p>
      )}
      <ol className="divide-y divide-stone-200 dark:divide-white/10">
        {[...missing, ...bound.keys()].map(id => {
          const source = bound.get(id)
          const candidate = reviewable.find(s => s.id === id)
          const paper =
            !candidate && !changed.has(id)
              ? literatureReview?.papers.find(p => p.id === id)
              : null
          return (
            <li key={id} className="space-y-1.5 py-3 text-xs leading-relaxed">
              <span className="font-mono font-semibold">[{id}]</span>
              {source ? (
                <SourceLink source={source} />
              ) : (
                <p>
                  {zh
                    ? "此版本缺少唯一可用的来源。"
                    : "No unique source in this version."}
                </p>
              )}
              {source?.level === "L2" && paper?.abstract ? (
                <details>
                  <summary className="cursor-pointer">
                    {zh ? "查看检索摘要" : "Read retrieved abstract"}
                  </summary>
                  <p
                    className="mt-1 max-h-48 overflow-auto whitespace-pre-line [overflow-wrap:anywhere]"
                    tabIndex={0}
                  >
                    {paper.abstract}
                  </p>
                </details>
              ) : null}
              {candidate ? (
                <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-300/10 p-2">
                  <p className="font-medium">
                    {zh
                      ? "本次检索中的同号文献"
                      : "Same label in the current search"}
                  </p>
                  <SourceLink source={candidate} />
                  {onBind ? (
                    <button
                      type="button"
                      className="min-h-8 rounded-lg border border-stone-400/70 px-2 font-semibold hover:bg-amber-200/20"
                      onClick={() => {
                        const message = zh
                          ? `已核对原文并将 [${id}] 关联至《${candidate.title}》？原稿与旧证据对照会保存在历史中。`
                          : `After checking the original, link [${id}] to “${candidate.title}”? The prior draft and its evidence map will remain in history.`
                        if (window.confirm(message)) onBind(candidate)
                      }}
                    >
                      {zh ? `核对并关联 [${id}]` : `Review and link [${id}]`}
                    </button>
                  ) : (
                    <p>
                      {zh
                        ? "请在撰写页核对并关联。"
                        : "Check and link the source in Writing."}
                    </p>
                  )}
                </div>
              ) : null}
            </li>
          )
        })}
      </ol>
    </details>
  )
}
