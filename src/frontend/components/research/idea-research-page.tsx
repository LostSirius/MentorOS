"use client"

import {
  TEXT_LIMITS,
  textPrefix,
  documentContext as joinDocuments
} from "@/lib/research-limits"

import { ChatbotUIContext } from "@/context/context"
import { useResearchInput } from "@/context/use-research-input"
import { CopilotContext } from "@/context/copilot-context"
import { resolveModelProvider } from "@/lib/copilot-generator"
import { emitPetEvent } from "@/lib/desktop-pet/events"
import {
  RESEARCH_DOC_ACCEPT,
  readResearchDocument
} from "@/lib/research-uploads"
import {
  buildCandidateFromText,
  canAdvanceToExperiment,
  hasCompleteIdeaEvaluation,
  ideaWorkspaceToMarkdown,
  isIdeaConfirmed,
  mergeIdeaCandidates,
  SCORE_KEYS,
  type IdeaCandidate,
  type IdeaCard,
  type IdeaCapability,
  type IdeaPaperType,
  type IdeaScores
} from "@/lib/idea-types"
import { exportTextArtifact, stampFilename } from "@/lib/research-export"
import { moduleAccent } from "@/lib/research-module-accents"
import {
  IconArrowRight,
  IconBulb,
  IconCheck,
  IconFileUpload,
  IconFlask,
  IconLoader2,
  IconScale,
  IconSparkles,
  IconTrash,
  IconX
} from "@tabler/icons-react"
import {
  FC,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ModuleExportActions, ModulePageHeader } from "./module-export-actions"
import { ModulePageShell } from "./module-page-shell"

type Phase = "brainstorm" | "evaluate"

const PAPER_TYPE_KEYS: Record<IdeaPaperType, string> = {
  novel_problem: "research.idea.types.novel_problem",
  novel_method: "research.idea.types.novel_method",
  new_setting: "research.idea.types.new_setting",
  other: "research.idea.types.other"
}

const VERDICT_KEYS: Record<IdeaCard["verdict"], string> = {
  strong_accept: "research.idea.verdicts.strong_accept",
  accept_with_revisions: "research.idea.verdicts.accept_with_revisions",
  reject_and_pivot: "research.idea.verdicts.reject_and_pivot"
}

/** One shared palette for radar labels, dots, and legend pills. */
const DIM_COLORS: Record<keyof IdeaScores, string> = {
  higher: "#2dd4bf", // teal-400
  faster: "#fb923c", // orange-400
  stronger: "#fb7185", // rose-400
  cheaper: "#60a5fa", // blue-400
  broader: "#facc15" // yellow-400
}

function FiveDimRadar({
  scores,
  labels
}: {
  scores: IdeaScores
  labels: Record<keyof IdeaScores, string>
}) {
  const size = 240
  const cx = size / 2
  const cy = size / 2
  const maxR = 78
  const keys = SCORE_KEYS
  const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / keys.length

  const ring = (level: number) =>
    keys
      .map((_k, i) => {
        const a = angle(i)
        const r = (maxR * level) / 5
        return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`
      })
      .join(" ")

  const poly = keys
    .map((k, i) => {
      const a = angle(i)
      const r = (maxR * Math.min(5, Math.max(1, scores[k].score))) / 5
      return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`
    })
    .join(" ")

  return (
    <div className="flex flex-col items-center gap-3">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="mx-auto size-56"
        role="img"
        aria-label="Five-dimension scores"
      >
        {[1, 2, 3, 4, 5].map(level => (
          <polygon
            key={level}
            points={ring(level)}
            fill="none"
            className="stroke-stone-200 dark:stroke-white/10"
            strokeWidth={1}
          />
        ))}
        {keys.map((k, i) => {
          const a = angle(i)
          const x = cx + maxR * Math.cos(a)
          const y = cy + maxR * Math.sin(a)
          return (
            <line
              key={k}
              x1={cx}
              y1={cy}
              x2={x}
              y2={y}
              stroke={DIM_COLORS[k]}
              strokeOpacity={0.35}
              strokeWidth={1.25}
            />
          )
        })}
        <polygon
          points={poly}
          fill="rgba(45,212,191,0.14)"
          stroke="#2dd4bf"
          strokeWidth={2}
        />
        {keys.map((k, i) => {
          const a = angle(i)
          const score = Math.min(5, Math.max(1, scores[k].score))
          const r = (maxR * score) / 5
          const px = cx + r * Math.cos(a)
          const py = cy + r * Math.sin(a)
          const lx = cx + (maxR + 26) * Math.cos(a)
          const ly = cy + (maxR + 26) * Math.sin(a)
          const color = DIM_COLORS[k]
          return (
            <g key={`pt-${k}`}>
              <circle
                cx={px}
                cy={py}
                r={4}
                fill={color}
                stroke="#0b0d10"
                strokeWidth={1.5}
              />
              <text
                x={lx}
                y={ly}
                textAnchor="middle"
                dominantBaseline="middle"
                fill={color}
                fontSize={11}
                fontWeight={700}
              >
                {labels[k]}
              </text>
              <text
                x={lx}
                y={ly + 12}
                textAnchor="middle"
                dominantBaseline="middle"
                fill={color}
                fontSize={10}
                fontWeight={600}
                opacity={0.9}
              >
                {score}
              </text>
            </g>
          )
        })}
      </svg>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {keys.map(k => (
          <span
            key={`leg-${k}`}
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold"
            style={{
              color: DIM_COLORS[k],
              backgroundColor: `${DIM_COLORS[k]}22`
            }}
          >
            <span
              className="size-1.5 rounded-full"
              style={{ backgroundColor: DIM_COLORS[k] }}
            />
            {labels[k]}
          </span>
        ))}
      </div>
    </div>
  )
}

export const IdeaResearchPage: FC = () => {
  const { t, i18n } = useTranslation()
  const locale = i18n.language?.startsWith("zh") ? "zh" : "en"
  const accent = moduleAccent("idea")

  const {
    researchSignal,
    literatureReview,
    ideaCandidates,
    setIdeaCandidates,
    ideaCard: storedCard,
    setIdeaCard,
    ideaLoading,
    setIdeaLoading,
    ideaError,
    setIdeaError
  } = useContext(CopilotContext)

  const {
    chatSettings,
    models,
    availableHostedModels,
    availableLocalModels,
    availableOpenRouterModels
  } = useContext(ChatbotUIContext)

  const [seed, setSeed] = useResearchInput("ideaSeed", "")
  const [files, setFiles] = useState<{ name: string; text: string }[]>([])
  const [importPaperType, setImportPaperType] = useResearchInput(
    "ideaPaperType",
    "other"
  )
  const fileRef = useRef<HTMLInputElement>(null)
  const [capability, setCapability] = useResearchInput("ideaCapability", {})
  const [selectedId, setSelectedId] = useState<string | null>(
    storedCard?.candidateId ?? null
  )
  const [compareIds, setCompareIds] = useState<string[]>([])
  const [overrideFor, setOverrideFor] = useState<IdeaCard | null>(null)
  const activeRequest = useRef<AbortController | null>(null)
  const selectedCard =
    !storedCard?.candidateId || storedCard.candidateId === selectedId
      ? storedCard
      : null
  const ideaCard = hasCompleteIdeaEvaluation(selectedCard) ? selectedCard : null
  const sentToExperiment = isIdeaConfirmed(ideaCard)
  const canOverride =
    !canAdvanceToExperiment(ideaCard) && canAdvanceToExperiment(ideaCard, true)
  const forceConfirm = canOverride && overrideFor === ideaCard

  const cancelPending = useCallback(() => {
    if (!activeRequest.current) return
    activeRequest.current.abort()
    activeRequest.current = null
    setIdeaLoading(false)
  }, [setIdeaLoading])

  useEffect(() => () => activeRequest.current?.abort(), [])
  useEffect(() => {
    // An in-flight result belongs only to the literature snapshot it used.
    cancelPending()
  }, [literatureReview, cancelPending])

  const invalidateEvaluation = () => {
    cancelPending()
    setOverrideFor(null)
    setIdeaError(null)
    setIdeaCard(null)
  }

  const changeCapability = (patch: Partial<IdeaCapability>) => {
    invalidateEvaluation()
    setCapability(current => ({ ...current, ...patch }))
  }

  const litGaps = useMemo(
    () => literatureReview?.review?.gaps?.filter(Boolean) || [],
    [literatureReview]
  )
  const litTopic = literatureReview?.topic || ""
  const litQuestions =
    literatureReview?.researchQuestions?.map(q => q.text).filter(Boolean) || []
  const sourceLiteratureId =
    literatureReview?.createdAt || literatureReview?.evidence?.retrievedAt

  const documents = useMemo(() => joinDocuments(files), [files])
  const documentContext = textPrefix(documents, TEXT_LIMITS.proposal)

  const composedImportText = useMemo(() => {
    return [seed.trim(), documentContext].filter(Boolean).join("\n\n").trim()
  }, [seed, documentContext])

  const selected = useMemo(
    () => ideaCandidates.find(c => c.id === selectedId) || null,
    [ideaCandidates, selectedId]
  )

  const dimLabels = useMemo(
    () =>
      ({
        higher: t("research.idea.dims.higher"),
        faster: t("research.idea.dims.faster"),
        stronger: t("research.idea.dims.stronger"),
        cheaper: t("research.idea.dims.cheaper"),
        broader: t("research.idea.dims.broader")
      }) as Record<keyof IdeaScores, string>,
    [t]
  )

  const resolveProvider = () =>
    resolveModelProvider(
      chatSettings!.model,
      models,
      availableHostedModels,
      availableLocalModels,
      availableOpenRouterModels
    )

  const onPickFiles = async (list: FileList | null) => {
    if (!list?.length) return
    const next: { name: string; text: string }[] = []
    for (const file of Array.from(list)) {
      const { text, truncated } = await readResearchDocument(
        file,
        researchSignal
      )
      if (researchSignal?.aborted) return
      if (!text.trim()) {
        toast.error(t("research.idea.fileFail", { name: file.name }))
        continue
      }
      if (truncated || text.length > 16000) {
        toast.info(t("research.idea.truncated", { name: file.name }))
      }
      next.push({ name: file.name, text: textPrefix(text.trim(), 16000) })
    }
    if (next.length) {
      cancelPending()
      setFiles(prev => [...prev, ...next])
      toast.success(t("research.idea.toastFiles", { count: next.length }))
    }
    if (fileRef.current) fileRef.current.value = ""
  }

  const importFromLiterature = () => {
    if (!litGaps.length && !litQuestions.length && !litTopic) {
      toast.error(t("research.idea.toastNoLiterature"))
      return
    }
    const gapBlock = litGaps
      .slice(0, 5)
      .map((g, i) => `${i + 1}. ${g}`)
      .join("\n")
    const next = [
      litTopic
        ? locale === "zh"
          ? `基于文献主题「${litTopic}」`
          : `Based on literature topic “${litTopic}”`
        : "",
      ...litQuestions.map((question, i) => `RQ${i + 1}. ${question}`),
      gapBlock
        ? locale === "zh"
          ? `研究缺口：\n${gapBlock}`
          : `Research gaps:\n${gapBlock}`
        : ""
    ]
      .filter(Boolean)
      .join("\n\n")
    cancelPending()
    setSeed(prev => (prev.trim() ? `${prev.trim()}\n\n${next}` : next))
    toast.success(t("research.idea.toastImported"))
  }

  const selectCandidate = (id: string) => {
    if (id === selectedId) return
    cancelPending()
    setOverrideFor(null)
    setIdeaError(null)
    setSelectedId(id)
  }

  const addCandidate = (candidate: IdeaCandidate) => {
    setIdeaCandidates(prev => [candidate, ...prev])
    selectCandidate(candidate.id)
  }

  const addImportedCandidate = () => {
    const candidate = buildCandidateFromText(composedImportText, {
      source: files.length ? "document" : "text",
      sourceName:
        files[0]?.name || (locale === "zh" ? "文字导入" : "text import"),
      paperType: importPaperType
    })
    if (!candidate) {
      toast.error(t("research.idea.toastNeedSeed"))
      return null
    }
    addCandidate(candidate)
    return candidate
  }

  const mergeCompared = () => {
    const merged = mergeIdeaCandidates(
      ideaCandidates.filter(c => compareIds.includes(c.id))
    )
    if (!merged) return
    addCandidate(merged)
    setCompareIds([])
  }

  const runPhase = async (phase: Phase, direct = false) => {
    if (!chatSettings?.model) {
      toast.error(t("research.idea.toastNeedModel"))
      return
    }
    if (
      phase === "brainstorm" &&
      !composedImportText &&
      !litGaps.length &&
      !litQuestions.length &&
      !litTopic
    ) {
      toast.error(t("research.idea.toastNeedSeed"))
      return
    }
    const candidate =
      phase === "evaluate" ? (direct ? addImportedCandidate() : selected) : null
    if (phase === "evaluate" && !candidate) {
      toast.error(t("research.idea.toastNeedSelect"))
      return
    }

    // Do not let a failed rerun or a delayed response send the previous evaluation.
    invalidateEvaluation()
    const request = new AbortController()
    activeRequest.current = request
    setIdeaLoading(true)
    try {
      const { provider, customModelId } = resolveProvider()
      const res = await fetch("/api/idea", {
        method: "POST",
        signal: request.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phase,
          seed: candidate ? candidate.oneLiner : seed.trim(),
          documentContext: candidate ? undefined : documentContext || undefined,
          gaps: litGaps,
          researchQuestions: litQuestions,
          literatureTopic: litTopic || undefined,
          literatureAccepted: Boolean(literatureReview?.acceptedAt),
          sourceLiteratureId,
          candidate: candidate || undefined,
          capability,
          chatSettings,
          provider,
          customModelId,
          locale
        })
      })
      const data = await res.json()
      if (request.signal.aborted) return
      if (!res.ok || data?.phase !== phase) {
        throw new Error(data?.message || t("research.idea.toastFail"))
      }
      if (phase === "brainstorm") {
        const list: IdeaCandidate[] = data.candidates
        if (!Array.isArray(list) || list.length < 3)
          throw new Error(t("research.idea.toastFail"))
        setIdeaCandidates(list)
        setSelectedId(list[0].id)
        setCompareIds([])
        toast.success(
          t("research.idea.toastBrainstormDone", { count: list.length })
        )
      } else {
        const card: IdeaCard = data.card
        if (
          !hasCompleteIdeaEvaluation(card) ||
          card.candidateId !== candidate?.id
        ) {
          throw new Error(t("research.idea.incomplete"))
        }
        setIdeaCard({ ...card, handoff: undefined })
        toast.success(t("research.idea.toastEvaluateDone"))
      }
      if (data.warning) toast.message(data.warning)
    } catch (error) {
      if (request.signal.aborted) return
      const message =
        error instanceof Error ? error.message : t("research.idea.toastFail")
      setIdeaError(message)
      toast.error(message)
    } finally {
      if (activeRequest.current === request) {
        activeRequest.current = null
        setIdeaLoading(false)
      }
    }
  }

  const updateCandidate = (id: string, patch: Partial<IdeaCandidate>) => {
    selectCandidate(id)
    if (storedCard?.candidateId === id) invalidateEvaluation()
    else if (selectedId === id) cancelPending()
    setIdeaCandidates(prev =>
      prev.map(c => (c.id === id ? { ...c, ...patch } : c))
    )
  }

  const removeCandidate = (id: string) => {
    if (storedCard?.candidateId === id) invalidateEvaluation()
    else if (selectedId === id) cancelPending()
    setIdeaCandidates(prev => prev.filter(c => c.id !== id))
    if (selectedId === id) setSelectedId(null)
    setCompareIds(prev => prev.filter(x => x !== id))
  }

  const toggleCompare = (id: string) => {
    setCompareIds(prev => {
      if (prev.includes(id)) return prev.filter(x => x !== id)
      if (prev.length >= 3) {
        toast.message(t("research.idea.toastCompareLimit"))
        return prev
      }
      return [...prev, id]
    })
  }

  const exportMarkdown = async () => {
    if (!ideaCard && !ideaCandidates.length) {
      toast.error(t("research.idea.toastNothingToExport"))
      return
    }
    const md = ideaWorkspaceToMarkdown({ ideaCard, ideaCandidates })
    const ok = await exportTextArtifact({
      filename: stampFilename("idea", "md"),
      content: md,
      mime: "text/markdown;charset=utf-8"
    })
    toast.success(
      ok
        ? t("research.idea.toastExport")
        : t("research.idea.toastExportDownload")
    )
  }

  const exportJson = async () => {
    if (!ideaCard && !ideaCandidates.length) {
      toast.error(t("research.idea.toastNothingToExport"))
      return
    }
    const payload = { version: 1 as const, ideaCard, ideaCandidates }
    const ok = await exportTextArtifact({
      filename: stampFilename("idea", "json"),
      content: JSON.stringify(payload, null, 2),
      mime: "application/json"
    })
    toast.success(
      ok
        ? t("research.idea.toastExportJson")
        : t("research.idea.toastExportDownload")
    )
  }

  const sendToExperiment = () => {
    if (!ideaCard || ideaLoading || sentToExperiment) return
    if (!canAdvanceToExperiment(ideaCard, forceConfirm)) {
      toast.error(t("research.idea.toastBlocked"))
      return
    }
    setIdeaCard({
      ...ideaCard,
      handoff: { confirmedAt: new Date().toISOString(), forced: forceConfirm }
    })
    setOverrideFor(null)
    toast.success(
      t(forceConfirm ? "research.idea.toastForced" : "research.idea.toastSent")
    )
    emitPetEvent({ type: "research-progress", growth: "idea_done" })
  }

  const verdictTone = (v: IdeaCard["verdict"]) => {
    if (v === "strong_accept")
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
    if (v === "reject_and_pivot")
      return "border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200"
    return "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200"
  }

  return (
    <ModulePageShell>
      <ModulePageHeader
        moduleId="idea"
        badge={
          <div
            className={`mb-2 inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${accent.badge}`}
          >
            <IconBulb size={12} />
            {t("research.idea.badge")}
          </div>
        }
        title={t("research.idea.title")}
        subtitle={t("research.idea.subtitle")}
        actions={
          <ModuleExportActions
            onExportMd={exportMarkdown}
            onExportJson={exportJson}
            disabled={!ideaCard && ideaCandidates.length === 0}
          />
        }
      />

      {/* Seed + import + capability */}
      <div className="mt-5 rounded-3xl border border-stone-200/90 bg-white/90 p-3 shadow-[0_1px_0_rgba(0,0,0,0.03)] backdrop-blur dark:border-white/[0.08] dark:bg-[#12151a]/90">
        <textarea
          aria-label={t("research.idea.seedPlaceholder")}
          value={seed}
          onChange={e => {
            cancelPending()
            setOverrideFor(null)
            setSeed(e.target.value)
          }}
          rows={5}
          placeholder={t("research.idea.seedPlaceholder")}
          className="w-full resize-y rounded-2xl border border-stone-200 bg-[#fafaf8] px-4 py-3 text-sm outline-none ring-indigo-700/30 placeholder:text-stone-600 focus:ring-2 dark:border-white/10 dark:bg-black/20 dark:text-white/90 dark:placeholder:text-white/60"
        />
        {(documents.length > TEXT_LIMITS.proposal ||
          composedImportText.length > TEXT_LIMITS.proposal) && (
          <p
            role="status"
            className="mt-1 text-xs leading-5 text-amber-800 dark:text-amber-200"
          >
            {t("research.idea.contextLimit", { limit: TEXT_LIMITS.proposal })}
          </p>
        )}

        {files.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {files.map((f, i) => (
              <span
                key={`${f.name}-${i}`}
                className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white px-2.5 py-1 text-[11px] text-stone-600 dark:border-white/10 dark:bg-white/5 dark:text-white/55"
              >
                {f.name}
                <button
                  aria-label={t("research.idea.removeFile", { name: f.name })}
                  type="button"
                  onClick={() => {
                    cancelPending()
                    setFiles(prev => prev.filter((_, j) => j !== i))
                  }}
                  className="rounded-full p-0.5 hover:bg-rose-500/10 hover:text-rose-700 dark:hover:text-rose-300"
                >
                  <IconX size={12} />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={() => {
                cancelPending()
                setFiles([])
              }}
              className="text-[11px] text-stone-600 hover:text-stone-900 dark:text-white/65 dark:hover:text-white"
            >
              {t("research.idea.clearFiles")}
            </button>
          </div>
        ) : null}

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-dashed border-stone-300 px-3 text-xs text-stone-600 dark:border-white/15 dark:text-white/55"
          >
            <IconFileUpload size={14} />
            {t("research.idea.upload")}
          </button>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept={RESEARCH_DOC_ACCEPT}
            className="hidden"
            onChange={e => onPickFiles(e.target.files)}
          />
          <button
            type="button"
            onClick={importFromLiterature}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-stone-300 px-3 text-xs text-stone-600 dark:border-white/15 dark:text-white/55"
          >
            {t("research.idea.importLiterature")}
            {litGaps.length > 0 ? (
              <span className="rounded-md bg-indigo-700/10 px-1.5 py-0.5 text-[10px] text-indigo-800 dark:bg-indigo-400/10 dark:text-indigo-200">
                {litGaps.length}
              </span>
            ) : null}
          </button>
          <label className="inline-flex h-9 items-center gap-1.5 text-[11px] text-stone-600 dark:text-white/65">
            {t("research.idea.importType")}
            <select
              value={importPaperType}
              onChange={e =>
                setImportPaperType(e.target.value as IdeaPaperType)
              }
              className="rounded-lg border border-stone-200 bg-white px-2 py-1 text-xs outline-none dark:border-white/10 dark:bg-black/20 dark:text-white/70"
            >
              {(
                [
                  "novel_problem",
                  "novel_method",
                  "new_setting",
                  "other"
                ] as IdeaPaperType[]
              ).map(pt => (
                <option key={pt} value={pt}>
                  {t(PAPER_TYPE_KEYS[pt])}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-2.5 flex flex-col gap-2.5 border-t border-stone-100 pt-2.5 dark:border-white/[0.05]">
          <div className="text-[10px] font-medium uppercase tracking-wide text-stone-600 dark:text-white/65">
            {t("research.idea.capabilityTitle")}
          </div>
          <div className="grid gap-2 pane-sm:grid-cols-3">
            <label className="block text-[11px] text-stone-600 dark:text-white/65">
              {t("research.idea.hoursPerWeek")}
              <input
                type="number"
                min={1}
                max={80}
                value={capability.hoursPerWeek ?? ""}
                onChange={e =>
                  changeCapability({
                    hoursPerWeek: Number(e.target.value) || undefined
                  })
                }
                className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-700/30 dark:border-white/10 dark:bg-black/20 dark:text-white/85"
              />
            </label>
            <label className="block text-[11px] text-stone-600 dark:text-white/65">
              {t("research.idea.deadlineWeeks")}
              <input
                type="number"
                min={1}
                max={104}
                value={capability.deadlineWeeks ?? ""}
                onChange={e =>
                  changeCapability({
                    deadlineWeeks: Number(e.target.value) || undefined
                  })
                }
                className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-700/30 dark:border-white/10 dark:bg-black/20 dark:text-white/85"
              />
            </label>
            <label className="block text-[11px] text-stone-600 dark:text-white/65">
              {t("research.idea.compute")}
              <input
                value={capability.compute || ""}
                onChange={e => changeCapability({ compute: e.target.value })}
                placeholder={t("research.idea.computePlaceholder")}
                className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-700/30 dark:border-white/10 dark:bg-black/20 dark:text-white/85"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={ideaLoading || !composedImportText}
              onClick={() => {
                if (addImportedCandidate())
                  toast.success(t("research.idea.toastAddedCandidate"))
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 text-xs font-medium text-stone-700 disabled:opacity-50 dark:border-white/15 dark:bg-white/5 dark:text-white/70"
            >
              {t("research.idea.addCandidate")}
            </button>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={ideaLoading}
                onClick={() => runPhase("brainstorm")}
                className="inline-flex h-9 items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-medium text-stone-800 transition hover:bg-stone-50 disabled:opacity-50 dark:border-white/15 dark:bg-white/5 dark:text-white/80"
              >
                {ideaLoading ? (
                  <IconLoader2 size={15} className="animate-spin" />
                ) : (
                  <IconSparkles size={15} />
                )}
                {t("research.idea.brainstorm")}
              </button>
              <button
                type="button"
                disabled={ideaLoading || !composedImportText}
                onClick={() => runPhase("evaluate", true)}
                className="inline-flex h-9 items-center gap-2 rounded-xl bg-stone-900 px-4 text-sm font-medium text-white transition hover:bg-stone-800 disabled:opacity-50 dark:bg-indigo-400 dark:text-stone-950 dark:hover:bg-indigo-300"
              >
                {ideaLoading ? (
                  <IconLoader2 size={15} className="animate-spin" />
                ) : (
                  <IconScale size={15} />
                )}
                {t("research.idea.evaluateDirect")}
              </button>
              <button
                type="button"
                disabled={ideaLoading || !selected}
                onClick={() => runPhase("evaluate")}
                className="inline-flex h-9 items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-medium text-stone-800 transition hover:bg-stone-50 disabled:opacity-50 dark:border-white/15 dark:bg-white/5 dark:text-white/80"
              >
                <IconScale size={15} />
                {t("research.idea.evaluate")}
              </button>
            </div>
          </div>
          <p className="text-[10px] leading-relaxed text-stone-600 dark:text-white/65">
            {t("research.idea.importHint")}
          </p>
        </div>
      </div>

      {ideaError ? (
        <p
          role="alert"
          className="mt-3 text-sm text-rose-600 dark:text-rose-300"
        >
          {ideaError}
        </p>
      ) : null}

      {ideaLoading && !ideaCandidates.length ? (
        <div className="mt-10 flex flex-col items-center gap-3 py-12">
          <div className="size-12 animate-spin rounded-full border-2 border-indigo-700/20 border-t-indigo-700 dark:border-indigo-400/20 dark:border-t-indigo-300" />
          <p className="text-sm text-stone-600 dark:text-white/65">
            {t("research.idea.loading")}
          </p>
        </div>
      ) : null}

      {!ideaCandidates.length && !ideaLoading && !selectedCard ? (
        <p className="mt-10 text-center text-sm text-stone-600 dark:text-white/65">
          {t("research.idea.emptyHint")}
        </p>
      ) : null}

      {/* Two-column: candidates | evaluation */}
      {ideaCandidates.length > 0 || selectedCard ? (
        <div className="mt-6 grid gap-5 pane-lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-stone-800 dark:text-white/85">
                {t("research.idea.candidatesTitle", {
                  count: ideaCandidates.length
                })}
              </h2>
              <span className="text-[10px] uppercase tracking-wide text-stone-600 dark:text-white/65">
                {t("research.idea.phaseA")}
              </span>
            </div>

            <div className="space-y-3">
              {ideaCandidates.map((c, index) => {
                const active = selectedId === c.id
                const comparing = compareIds.includes(c.id)
                return (
                  <div
                    key={c.id}
                    onClick={() => selectCandidate(c.id)}
                    className={`rounded-2xl border p-3.5 transition ${
                      active
                        ? "border-indigo-600/40 bg-indigo-700/[0.06] dark:border-indigo-400/35 dark:bg-indigo-400/5"
                        : "border-stone-200/90 bg-white dark:border-white/[0.07] dark:bg-[#12151a]"
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[10px] text-stone-600 dark:text-white/65">
                            {c.id}
                          </span>
                          <span className="rounded-md bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-600 dark:bg-white/5 dark:text-white/50">
                            {t(PAPER_TYPE_KEYS[c.paperType])}
                          </span>
                          {c.source && c.source !== "brainstorm" ? (
                            <span className="rounded-md bg-indigo-700/10 px-1.5 py-0.5 text-[10px] text-indigo-800 dark:bg-indigo-400/10 dark:text-indigo-200">
                              {t(`research.idea.sources.${c.source}`)}
                            </span>
                          ) : null}
                        </div>
                        <input
                          aria-label={t("research.idea.candidateTitle", {
                            index: index + 1
                          })}
                          value={c.title}
                          onFocus={() => selectCandidate(c.id)}
                          onClick={e => e.stopPropagation()}
                          onChange={e =>
                            updateCandidate(c.id, { title: e.target.value })
                          }
                          className="mt-1.5 w-full bg-transparent text-sm font-medium text-stone-900 outline-none dark:text-white/90"
                        />
                        <textarea
                          aria-label={t("research.idea.candidateSummary", {
                            index: index + 1
                          })}
                          value={c.oneLiner}
                          onFocus={() => selectCandidate(c.id)}
                          rows={2}
                          onClick={e => e.stopPropagation()}
                          onChange={e =>
                            updateCandidate(c.id, {
                              oneLiner: e.target.value
                            })
                          }
                          className="mt-1 w-full resize-none bg-transparent text-xs leading-relaxed text-stone-600 outline-none dark:text-white/55 dark:text-white/65"
                        />
                        {c.inspiration ? (
                          <p className="mt-1 text-[10px] text-stone-600 dark:text-white/65">
                            {t("research.idea.inspiration")}: {c.inspiration}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 flex-col gap-1">
                        <button
                          type="button"
                          title={t("research.idea.compare")}
                          aria-pressed={comparing}
                          onClick={e => {
                            e.stopPropagation()
                            toggleCompare(c.id)
                          }}
                          className={`rounded-lg px-2 py-1 text-[10px] ${
                            comparing
                              ? "bg-indigo-700 text-white dark:bg-indigo-400 dark:text-stone-950"
                              : "bg-stone-100 text-stone-600 dark:bg-white/5 dark:text-white/45 dark:text-white/65"
                          }`}
                        >
                          {t("research.idea.compareShort")}
                        </button>
                        <button
                          type="button"
                          aria-label={t("research.idea.removeCandidate", {
                            index: index + 1
                          })}
                          onClick={e => {
                            e.stopPropagation()
                            removeCandidate(c.id)
                          }}
                          className="min-h-8 min-w-8 rounded-lg p-1.5 text-stone-600 hover:bg-rose-500/10 hover:text-rose-700 dark:text-white/65 dark:hover:text-rose-300"
                        >
                          <IconTrash size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            {compareIds.length >= 2 ? (
              <div className="rounded-2xl border border-dashed border-stone-300 p-3 [container-type:inline-size] dark:border-white/15">
                <div className="mb-2 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wide text-stone-600 dark:text-white/65">
                  {t("research.idea.compareMode")}
                  <button
                    type="button"
                    onClick={mergeCompared}
                    className="rounded-lg bg-stone-100 px-2 py-1 text-stone-700 dark:bg-white/5 dark:text-white/70"
                  >
                    {t("research.idea.merge")}
                  </button>
                </div>
                <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2">
                  {compareIds.map(id => {
                    const c = ideaCandidates.find(x => x.id === id)
                    if (!c) return null
                    return (
                      <div
                        key={id}
                        className="rounded-xl bg-stone-50 p-2.5 dark:bg-white/[0.03]"
                      >
                        <div className="font-mono text-[10px] text-stone-600 dark:text-white/65">
                          {c.id}
                        </div>
                        <div className="mt-0.5 text-xs font-medium text-stone-800 dark:text-white/80">
                          {c.title}
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-stone-600 dark:text-white/65">
                          {c.oneLiner}
                        </p>
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : null}
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-stone-800 dark:text-white/85">
                {t("research.idea.evalTitle")}
              </h2>
              <span className="text-[10px] uppercase tracking-wide text-stone-600 dark:text-white/65">
                {t("research.idea.phaseB")}
              </span>
            </div>

            {!ideaCard ? (
              <div className="rounded-[1.35rem] border border-dashed border-stone-300 bg-white/60 px-5 py-12 text-center dark:border-white/10 dark:bg-[#12151a]/60">
                <IconScale
                  size={28}
                  className="mx-auto mb-3 text-stone-300 dark:text-white/25"
                />
                <p className="text-sm text-stone-600 dark:text-white/65">
                  {t(
                    selectedCard
                      ? "research.idea.incomplete"
                      : "research.idea.evalEmpty"
                  )}
                </p>
              </div>
            ) : (
              <div
                key={ideaCard.createdAt}
                className="rounded-[1.35rem] border border-stone-200/90 bg-white p-5 dark:border-white/[0.07] dark:bg-[#12151a]"
              >
                <div
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${verdictTone(ideaCard.verdict)}`}
                >
                  <IconCheck size={12} />
                  {t(VERDICT_KEYS[ideaCard.verdict])}
                </div>
                <h3 className="mt-3 font-serif text-lg text-stone-900 dark:text-white/95">
                  {ideaCard.title}
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-stone-600 dark:text-white/55">
                  {ideaCard.oneLiner}
                </p>
                <div className="mt-2 text-[11px] text-stone-600 dark:text-white/65">
                  {t(PAPER_TYPE_KEYS[ideaCard.paperType])}
                </div>

                <div className="mt-4">
                  <FiveDimRadar scores={ideaCard.scores} labels={dimLabels} />
                </div>

                <div className="mt-3 space-y-2">
                  {SCORE_KEYS.map(k => (
                    <div
                      key={k}
                      className="rounded-xl px-2.5 py-2 text-xs"
                      style={{ backgroundColor: `${DIM_COLORS[k]}18` }}
                    >
                      <span
                        className="inline-flex items-center gap-1.5 font-semibold"
                        style={{ color: DIM_COLORS[k] }}
                      >
                        <span
                          className="size-1.5 rounded-full"
                          style={{ backgroundColor: DIM_COLORS[k] }}
                        />
                        {dimLabels[k]} · {ideaCard.scores[k].score}/5
                      </span>
                      <p className="mt-0.5 text-stone-600 dark:text-white/50">
                        {ideaCard.scores[k].rationale}
                      </p>
                    </div>
                  ))}
                </div>

                {ideaCard.fatalFlaws.length > 0 ? (
                  <div className="mt-4">
                    <div className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-stone-600 dark:text-white/65">
                      {t("research.idea.fatalFlaws")}
                    </div>
                    <div className="space-y-2">
                      {ideaCard.fatalFlaws.map((f, i) => (
                        <div
                          key={`${f.id}-${i}`}
                          className={`rounded-xl border px-3 py-2 text-xs ${
                            f.severity === "FATAL"
                              ? "border-rose-500/25 bg-rose-500/5 text-rose-900 dark:text-rose-200"
                              : "border-amber-500/25 bg-amber-500/5 text-amber-900 dark:text-amber-200"
                          }`}
                        >
                          <div className="font-mono text-[10px] opacity-70">
                            {f.id} · {f.severity}
                          </div>
                          <p className="mt-0.5">{f.detail}</p>
                          {f.mitigation ? (
                            <p className="mt-1 opacity-80">→ {f.mitigation}</p>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                <div className="mt-4 space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-stone-600 dark:text-white/65">
                    {t("research.idea.rqs")}
                  </div>
                  {ideaCard.researchQuestions.map(q => (
                    <p
                      key={q.id}
                      className="text-xs leading-relaxed text-stone-600 dark:text-white/55"
                    >
                      <span className="font-mono text-stone-600 dark:text-white/65">
                        {q.id}
                      </span>{" "}
                      {q.text}
                    </p>
                  ))}
                  <div className="pt-1 text-[10px] font-semibold uppercase tracking-wide text-stone-600 dark:text-white/65">
                    {t("research.idea.hypotheses")}
                  </div>
                  {ideaCard.hypotheses.map((h, i) => (
                    <p
                      key={i}
                      className="text-xs leading-relaxed text-stone-600 dark:text-white/55"
                    >
                      {h}
                    </p>
                  ))}
                </div>

                {ideaCard.capabilityFit ? (
                  <p className="mt-3 text-xs text-stone-600 dark:text-white/65">
                    <span className="font-medium text-stone-600 dark:text-white/60">
                      {t("research.idea.capabilityFit")}:{" "}
                    </span>
                    {ideaCard.capabilityFit}
                  </p>
                ) : null}

                {ideaCard.venueSuggestion ? (
                  <p className="mt-2 text-xs text-stone-600 dark:text-white/65">
                    <span className="font-medium">
                      {t("research.idea.venue")} ·{" "}
                    </span>
                    {ideaCard.venueSuggestion}
                  </p>
                ) : null}

                {ideaCard.revisionAdvice?.length ? (
                  <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-stone-600 dark:text-white/65">
                    {ideaCard.revisionAdvice.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                ) : null}

                {ideaCard.gates.filter(g => g.severity !== "CLEAR").length >
                0 ? (
                  <div className="mt-4 space-y-1.5">
                    {ideaCard.gates
                      .filter(g => g.severity !== "CLEAR")
                      .map(g => (
                        <div
                          key={g.id}
                          className="flex items-start gap-2 rounded-lg bg-stone-50 px-2.5 py-1.5 text-[11px] dark:bg-white/[0.03]"
                        >
                          <span className="shrink-0 font-mono text-stone-600 dark:text-white/65">
                            {g.severity}
                          </span>
                          <span className="text-stone-600 dark:text-white/55">
                            {g.message}
                            {g.fixHint ? ` — ${g.fixHint}` : ""}
                          </span>
                        </div>
                      ))}
                  </div>
                ) : null}

                <div className="mt-5 flex flex-col gap-2 border-t border-stone-100 pt-4 dark:border-white/[0.05]">
                  {!sentToExperiment &&
                  canAdvanceToExperiment(ideaCard, true) ? (
                    <p className="text-[11px] text-stone-600 dark:text-white/65">
                      {t("research.idea.pending")}
                    </p>
                  ) : null}
                  {!sentToExperiment && canOverride ? (
                    <label className="flex items-center gap-2 text-[11px] text-stone-600 dark:text-white/65">
                      <input
                        type="checkbox"
                        checked={forceConfirm}
                        onChange={e =>
                          setOverrideFor(e.target.checked ? ideaCard : null)
                        }
                        className="rounded border-stone-300"
                      />
                      {t("research.idea.forceConfirm")}
                    </label>
                  ) : null}
                  <button
                    type="button"
                    onClick={sendToExperiment}
                    disabled={
                      ideaLoading ||
                      sentToExperiment ||
                      !canAdvanceToExperiment(ideaCard, forceConfirm)
                    }
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-stone-900 text-sm font-medium text-white transition hover:bg-stone-800 disabled:opacity-40 dark:bg-indigo-400 dark:text-stone-950 dark:hover:bg-indigo-300"
                  >
                    <IconFlask size={16} />
                    {t("research.idea.sendExperiment")}
                    <IconArrowRight size={14} />
                  </button>
                  {sentToExperiment ? (
                    <p className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-300">
                      <IconCheck size={12} />
                      {t("research.idea.handoffReady")}
                    </p>
                  ) : null}
                  {!sentToExperiment && canOverride ? (
                    <p className="text-[11px] text-stone-600 dark:text-white/65">
                      {t("research.idea.gateHint")}
                    </p>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </ModulePageShell>
  )
}
