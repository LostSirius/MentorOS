"use client"

import { ChatbotUIContext } from "@/context/context"
import { CopilotContext, type LiteraturePaper } from "@/context/copilot-context"
import { resolveModelProvider } from "@/lib/copilot-generator"
import {
  literatureLink,
  literatureMarkdown,
  normalizeLiteratureResult
} from "@/lib/literature-result"
import {
  citedText,
  LiteratureAnswers,
  LiteratureChecks
} from "@/components/research/literature-evidence"
import { useTranslation } from "react-i18next"
import { motion } from "framer-motion"
import {
  IconBook,
  IconBrandGithub,
  IconExternalLink,
  IconFileText,
  IconLoader2,
  IconPhoto,
  IconRefresh,
  IconTimeline,
  IconWand
} from "@tabler/icons-react"
import { FC, useContext, useMemo, useState } from "react"
import { toast } from "sonner"

const PaperCard: FC<{ paper: LiteraturePaper; zh: boolean }> = ({
  paper,
  zh
}) => {
  const missing = zh
    ? "检索摘要中没有可用证据"
    : "No usable evidence in the abstract"
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-xl border border-gray-200 bg-gray-50 p-3 dark:border-white/10 dark:bg-white/[0.03]"
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <div className="mb-1 flex items-center gap-2">
            <span className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-semibold text-violet-400">
              {paper.id}
            </span>
            <span className="text-[10px] text-gray-400">
              {paper.year} {paper.evidenceLevel}
            </span>
          </div>
          <a
            href={literatureLink(paper.url)}
            target="_blank"
            rel="noreferrer"
            className="line-clamp-2 text-sm font-medium text-gray-800 hover:text-violet-500 dark:text-white/85"
          >
            {paper.title}
          </a>
        </div>
        <a
          href={literatureLink(paper.url)}
          target="_blank"
          rel="noreferrer"
          className="shrink-0 text-gray-400 hover:text-violet-400"
          aria-label={zh ? "打开论文" : "Open paper"}
        >
          <IconExternalLink size={14} />
        </a>
      </div>

      <p className="mb-2 line-clamp-3 text-xs leading-relaxed text-gray-500 dark:text-white/45">
        {citedText(paper.summary, [paper])}
      </p>

      {paper.abstract && (
        <details className="mb-2 text-xs leading-5 text-gray-500 dark:text-white/60">
          <summary className="cursor-pointer">
            {zh ? "检索到的原始摘要" : "Retrieved abstract"}
          </summary>
          <p className="whitespace-pre-wrap break-words">{paper.abstract}</p>
        </details>
      )}
      <div className="space-y-1 text-[11px] text-gray-500 dark:text-white/40">
        <div>
          <span className="text-gray-400 dark:text-white/25">
            {zh ? "方法" : "Method"} ·{" "}
          </span>
          {paper.method || missing}
        </div>
        <div>
          <span className="text-gray-400 dark:text-white/25">
            {zh ? "数据集" : "Dataset"} ·{" "}
          </span>
          {paper.datasets?.join(", ") || missing}
        </div>
        <div>
          <span className="text-gray-400 dark:text-white/25">
            {zh ? "结果" : "Results"} ·{" "}
          </span>
          {paper.results?.join(", ") || missing}
        </div>
      </div>

      {paper.code && literatureLink(paper.code.url) && (
        <a
          href={literatureLink(paper.code.url)}
          target="_blank"
          rel="noreferrer"
          className="mt-3 flex items-center justify-between rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-2 text-[11px] text-emerald-400 hover:bg-emerald-500/15"
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <IconBrandGithub size={13} />
            <span className="truncate">
              {zh ? "候选" : "Candidate"} · {paper.code.name}
            </span>
          </span>
          <span className="shrink-0 text-emerald-300/70">
            {paper.code.stars} stars · {paper.code.language}
          </span>
        </a>
      )}
    </motion.div>
  )
}

export const LiteratureReviewCanvas: FC = () => {
  const { t, i18n } = useTranslation()
  const zh = (i18n.language || "en").startsWith("zh")
  const {
    currentIdea,
    literatureReview,
    researchSignal,
    setLiteratureReview,
    literatureReviewLoading,
    setLiteratureReviewLoading,
    literatureReviewError,
    setLiteratureReviewError
  } = useContext(CopilotContext)

  const {
    chatSettings,
    models,
    availableHostedModels,
    availableLocalModels,
    availableOpenRouterModels
  } = useContext(ChatbotUIContext)

  const [topic, setTopic] = useState(literatureReview?.topic || currentIdea)

  const metrics = useMemo(() => {
    if (!literatureReview) return null
    return {
      papers: literatureReview.papers.length,
      code: literatureReview.papers.filter(paper => paper.code).length,
      relevance: Math.round(
        literatureReview.quality.topicRelevanceEstimate * 100
      ),
      coverage: Math.round(literatureReview.quality.codeCoverage * 100)
    }
  }, [literatureReview])

  const generateReview = async () => {
    const reviewTopic = topic.trim() || currentIdea.trim()
    if (!reviewTopic) {
      toast.error(t("research.literature.toastNeedTopic"))
      return
    }
    if (!chatSettings) {
      toast.error(t("research.literature.toastNeedModel"))
      return
    }

    const { provider, customModelId } = resolveModelProvider(
      chatSettings.model,
      models,
      availableHostedModels,
      availableLocalModels,
      availableOpenRouterModels
    )

    setLiteratureReviewLoading(true)
    setLiteratureReviewError(null)

    try {
      const response = await fetch("/api/literature-review", {
        signal: researchSignal,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: reviewTopic,
          locale: zh ? "zh" : "en",
          researchQuestions:
            reviewTopic === literatureReview?.topic
              ? literatureReview.researchQuestions
              : undefined,
          maxPapers: 12,
          chatSettings,
          provider,
          customModelId
        })
      })

      if (!response.ok) {
        const error = await response.json().catch(() => null)
        throw new Error(error?.message || `HTTP ${response.status}`)
      }

      const result = normalizeLiteratureResult(
        await response.json(),
        reviewTopic
      )
      if (researchSignal?.aborted) return
      setLiteratureReview(result)
      toast.info(
        zh
          ? "文献调研草稿已生成，请核查来源。"
          : "Literature draft ready. Please check the sources."
      )
    } catch (error: any) {
      if (researchSignal?.aborted) return
      setLiteratureReviewError(
        error.message || t("research.literature.toastFail")
      )
      toast.error(t("research.literature.toastFail"))
    } finally {
      setLiteratureReviewLoading(false)
    }
  }

  const exportMarkdown = async () => {
    if (!literatureReview) return
    try {
      await navigator.clipboard.writeText(
        literatureMarkdown(normalizeLiteratureResult(literatureReview), zh)
      )
      toast.success(zh ? "已复制为 Markdown。" : "Copied as Markdown.")
    } catch {
      toast.error(zh ? "复制失败。" : "Copy failed.")
    }
  }

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 dark:border-white/10 dark:bg-white/[0.03]">
        <div className="mb-3 flex items-center gap-2">
          <IconBook size={18} className="text-violet-400" />
          <div>
            <h2 className="text-sm font-semibold text-gray-800 dark:text-white/90">
              {t("research.literature.title")}
            </h2>
            <p className="text-[11px] text-gray-500 dark:text-white/35">
              {zh
                ? "多库检索与带引用的综述草稿"
                : "Multi-source search and cited survey drafts"}
            </p>
          </div>
        </div>

        <textarea
          value={topic}
          onChange={event => setTopic(event.target.value)}
          placeholder={t("research.literature.topicPlaceholder")}
          className="mb-2 min-h-[74px] w-full resize-none rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-700 outline-none placeholder:text-gray-400 focus:border-violet-400 dark:border-white/10 dark:bg-black/20 dark:text-white/80 dark:placeholder:text-white/25"
        />

        <div className="flex items-center gap-2">
          <button
            onClick={generateReview}
            disabled={literatureReviewLoading}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-violet-500/15 py-2 text-xs font-medium text-violet-300 transition-colors hover:bg-violet-500/25 disabled:opacity-50"
          >
            {literatureReviewLoading ? (
              <IconLoader2 size={14} className="animate-spin" />
            ) : literatureReview ? (
              <IconRefresh size={14} />
            ) : (
              <IconWand size={14} />
            )}
            {literatureReview
              ? zh
                ? "重新生成综述"
                : "Regenerate"
              : t("research.literature.run")}
          </button>
          <button
            onClick={exportMarkdown}
            disabled={!literatureReview}
            className="rounded-lg bg-gray-200 px-3 py-2 text-xs text-gray-600 transition-colors hover:bg-gray-300 disabled:opacity-40 dark:bg-white/5 dark:text-white/50 dark:hover:bg-white/10"
          >
            {t("research.literature.export")}
          </button>
        </div>
      </div>

      {literatureReviewError && (
        <div className="rounded-lg border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {literatureReviewError}
        </div>
      )}

      {!literatureReview && !literatureReviewLoading && (
        <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-gray-200 text-center text-gray-400 dark:border-white/10 dark:text-white/30">
          <IconFileText size={38} className="mb-3 opacity-40" />
          <p className="text-sm">
            {zh
              ? "这里将展示论文、引用、时间线和海报内容。"
              : "Papers, references, timeline and poster content will appear here."}
          </p>
          <p className="mt-1 text-xs text-gray-400/70">
            {zh
              ? "请在文献调研页面编辑和锁定研究问题。"
              : "Edit and lock your questions on the Literature Research page."}
          </p>
        </div>
      )}

      {literatureReviewLoading && (
        <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-gray-200 bg-gray-50 text-center text-gray-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-white/40">
          <IconLoader2
            size={34}
            className="mb-3 animate-spin text-violet-400"
          />
          <p className="text-sm">{t("research.literature.loadingTitle")}</p>
          <p className="mt-1 text-xs">
            {zh
              ? "检索完成后将显示各来源记录。"
              : "Source records will appear when the search finishes."}
          </p>
        </div>
      )}

      {literatureReview && !literatureReviewLoading && (
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          <div className="mb-3 space-y-2">
            <LiteratureChecks result={literatureReview} zh={zh} />
            <LiteratureAnswers result={literatureReview} zh={zh} />
          </div>
          {metrics && (
            <div className="mb-3 grid grid-cols-4 gap-2">
              {[
                [zh ? "论文数" : "Papers", metrics.papers],
                [zh ? "候选仓库" : "Repositories", metrics.code],
                [zh ? "关键词匹配" : "Term match", `${metrics.relevance}%`],
                [zh ? "代码覆盖" : "Code links", `${metrics.coverage}%`]
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-lg border border-gray-200 bg-gray-50 p-2 text-center dark:border-white/10 dark:bg-white/[0.03]"
                >
                  <div className="text-sm font-semibold text-gray-800 dark:text-white/85">
                    {value}
                  </div>
                  <div className="text-[10px] text-gray-400">{label}</div>
                </div>
              ))}
            </div>
          )}

          <div className="mb-3 rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-white/10 dark:bg-white/[0.03]">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-800 dark:text-white/90">
              <IconFileText size={16} className="text-violet-400" />
              {zh ? "带引用综述" : "Cited review"}
            </div>
            <p className="mb-3 text-xs leading-relaxed text-gray-600 dark:text-white/55">
              {citedText(
                literatureReview.review.abstract,
                literatureReview.papers
              )}
            </p>
            <div className="space-y-3">
              {literatureReview.review.sections.map((section, index) => (
                <div key={`${section.heading}-${index}`}>
                  <h3 className="mb-1 text-xs font-semibold text-gray-700 dark:text-white/75">
                    {section.heading}
                  </h3>
                  <p className="text-xs leading-relaxed text-gray-500 dark:text-white/45">
                    {citedText(section.content, literatureReview.papers)}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="mb-3 grid gap-2 md:grid-cols-2">
            {literatureReview.papers.map((paper, index) => (
              <PaperCard key={`${paper.id}-${index}`} paper={paper} zh={zh} />
            ))}
          </div>

          <div className="mb-3 rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-white/10 dark:bg-white/[0.03]">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-800 dark:text-white/90">
              <IconTimeline size={16} className="text-cyan-400" />
              {t("research.literature.tabs.timeline")}
            </div>
            <div className="space-y-2">
              {literatureReview.timeline
                .slice()
                .sort((a, b) => a.year - b.year)
                .map((item, index) => (
                  <div
                    key={`${item.paperId}-${item.method}-${index}`}
                    className="flex gap-3"
                  >
                    <div className="w-12 shrink-0 text-xs font-semibold text-cyan-400">
                      {item.year}
                    </div>
                    <div className="border-l border-cyan-500/20 pl-3">
                      <div className="text-xs font-medium text-gray-700 dark:text-white/75">
                        {item.method} · {item.paperId}
                      </div>
                      <p className="text-[11px] leading-relaxed text-gray-500 dark:text-white/40">
                        {citedText(item.contribution, literatureReview.papers)}
                      </p>
                    </div>
                  </div>
                ))}
            </div>
          </div>

          <div className="mb-3 rounded-xl border border-violet-500/20 bg-violet-500/10 p-4">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-violet-300">
              <IconPhoto size={16} />
              {zh ? "海报草稿" : "Poster draft"}
            </div>
            <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">
              {literatureReview.poster.title}
            </h3>
            <p className="mb-3 text-xs text-gray-500 dark:text-white/45">
              {literatureReview.poster.subtitle}
            </p>
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <div className="mb-1 text-[11px] font-semibold text-violet-300">
                  {zh ? "问题定义" : "Problem"}
                </div>
                <p className="text-xs leading-relaxed text-gray-600 dark:text-white/50">
                  {literatureReview.poster.problem}
                </p>
              </div>
              <div>
                <div className="mb-1 text-[11px] font-semibold text-violet-300">
                  {zh ? "核心结论" : "Takeaway"}
                </div>
                <p className="text-xs leading-relaxed text-gray-600 dark:text-white/50">
                  {literatureReview.poster.takeaway}
                </p>
              </div>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div>
                <div className="mb-1 text-[11px] font-semibold text-violet-300">
                  {zh ? "方法演进" : "Timeline"}
                </div>
                <ul className="space-y-1 text-xs text-gray-600 dark:text-white/50">
                  {literatureReview.poster.methodEvolution.map(
                    (item, index) => (
                      <li key={`${item}-${index}`}>- {item}</li>
                    )
                  )}
                </ul>
              </div>
              <div>
                <div className="mb-1 text-[11px] font-semibold text-violet-300">
                  {zh ? "关键发现" : "Key findings"}
                </div>
                <ul className="space-y-1 text-xs text-gray-600 dark:text-white/50">
                  {literatureReview.poster.keyFindings.map((item, index) => (
                    <li key={`${item}-${index}`}>- {item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-white/10 dark:bg-white/[0.03]">
            <div className="mb-2 text-sm font-semibold text-gray-800 dark:text-white/90">
              {t("research.literature.exportRefs")}
            </div>
            <ol className="space-y-1 text-[11px] leading-relaxed text-gray-500 dark:text-white/45">
              {literatureReview.references.map((ref, index) => (
                <li key={`${ref}-${index}`}>
                  {citedText(ref, literatureReview.papers)}
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </div>
  )
}
