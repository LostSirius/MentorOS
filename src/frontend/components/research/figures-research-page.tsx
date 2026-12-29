"use client"

import { TEXT_LIMITS, textPrefix } from "@/lib/research-limits"

import { ChatbotUIContext } from "@/context/context"
import { CopilotContext } from "@/context/copilot-context"
import { useResearchInput } from "@/context/use-research-input"
import { hasAttachedResults } from "@/lib/experiment-types"
import { experimentForHandoff } from "@/lib/research-handoff"
import {
  attachedFigureTables,
  matchesExperimentTable
} from "@/lib/figure-table"
import { resolveModelProvider } from "@/lib/copilot-generator"
import { emitPetEvent } from "@/lib/desktop-pet/events"
import {
  isImageGenConfigured,
  loadImageGenSettings,
  saveImageGenSettings,
  type ImageGenSettings
} from "@/lib/image-gen-settings"
import {
  FIGURE_DELIVERABLES,
  FIGURE_QC_KEYS,
  FIGURE_TYPES,
  editFigure,
  emptyFigureSession,
  emptyFigureSpec,
  isFigureSpec,
  figureToMarkdown,
  figuresSessionToMarkdown,
  qcComplete,
  qcPassedCount,
  upsertFigure,
  type FigureQcKey,
  type FigureSpec
} from "@/lib/figure-types"
import { persistSessionFigureImage } from "@/lib/research-archive"
import { moduleAccent } from "@/lib/research-module-accents"
import { exportTextArtifact, stampFilename } from "@/lib/research-export"
import { useFigureImageUrl } from "@/lib/use-figure-image-url"
import {
  IconChartBar,
  IconCopy,
  IconLoader2,
  IconPlus,
  IconSparkles,
  IconTrash
} from "@tabler/icons-react"
import { FC, useContext, useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { FigureChartPreview } from "./figure-chart-preview"
import { ModuleExportActions, ModulePageHeader } from "./module-export-actions"
import { ModulePageShell } from "./module-page-shell"

function gateTone(sev: string) {
  if (sev === "BLOCK")
    return "border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200"
  if (sev === "WARN")
    return "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200"
  if (sev === "CLEAR")
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
  return "border-stone-200 bg-stone-50 text-stone-600 dark:border-white/10 dark:bg-white/5 dark:text-white/55"
}

/** Figures & visualization: three core paper figures + QC checklist. */
export const FiguresResearchPage: FC = () => {
  const { t, i18n } = useTranslation()
  const locale = i18n.language?.startsWith("zh") ? "zh" : "en"
  const accent = moduleAccent("figures")

  const {
    ideaCard,
    experimentRecord,
    writingSession,
    figureSession: storedSession,
    researchSignal,
    setFigureSession,
    figuresLoading,
    setFiguresLoading,
    figuresError,
    setFiguresError
  } = useContext(CopilotContext)

  const {
    chatSettings,
    models,
    availableHostedModels,
    availableLocalModels,
    availableOpenRouterModels
  } = useContext(ChatbotUIContext)

  const experiment = useMemo(
    () => experimentForHandoff(experimentRecord, ideaCard),
    [experimentRecord, ideaCard]
  )
  const hasExperimentResults = hasAttachedResults(experiment)
  const context = useMemo(
    () => ({
      hasExperimentResults,
      experimentRecord: experiment
    }),
    [hasExperimentResults, experiment]
  )
  const tables = useMemo(() => attachedFigureTables(experiment), [experiment])
  const [tableIndex, setTableIndex] = useState<number>()

  // Refresh provenance on display and export, including after an experiment
  // is edited while this page is closed. Never rewrite the source archive.
  const figureSession = useMemo(
    () => ({
      version: 1 as const,
      activeId: storedSession?.activeId ?? null,
      figures: (storedSession?.figures || []).map(f =>
        emptyFigureSpec(locale, f, context)
      )
    }),
    [storedSession, locale, context]
  )
  const figures = figureSession.figures
  const active =
    figures.find(f => f.id === figureSession.activeId) || figures.at(0)
  const { src: activeImageSrc, status: activeImageStatus } = useFigureImageUrl(
    active?.imageUrl
  )

  // Draft fields are archived before the first generation. Once saved, a
  // figure is its own source of truth and never falls back to another draft.
  const [draftType, setType] = useResearchInput(
    "figureType",
    "motivated_example"
  )
  const [draftClaim, setClaim] = useResearchInput("figureClaim", "")
  const [userNotes, setUserNotes] = useResearchInput("figureNotes", "")
  const [draftDeliverable, setDeliverable] = useResearchInput(
    "figureDeliverable",
    "design"
  )
  const [draftData, setDataPayload] = useResearchInput("figureData", "")
  const [draftTable, setDraftTable] = useResearchInput("figureTable", null)
  const [draftLanguage, setCodeLanguage] = useResearchInput(
    "figureCodeLanguage",
    "python"
  )
  const [draftPrompt, setPromptDraft] = useResearchInput("figurePrompt", "")
  const type = active?.type ?? draftType
  const claim = active?.claim ?? draftClaim
  const activeDeliverable = active?.deliverable ?? draftDeliverable
  const dataPayload = active ? active.dataPayload || "" : draftData
  const dataSource = active ? active.experimentTable : (draftTable ?? undefined)
  const selectedTable =
    tables.length === 1
      ? tables[0]
      : tables.find(table => table.index === (tableIndex ?? dataSource?.index))
  const codeLanguage = active ? active.codeLanguage || "python" : draftLanguage
  const promptDraft = active ? active.promptArtifact || "" : draftPrompt
  const stale =
    dataSource && !matchesExperimentTable(dataSource, dataPayload, experiment)
  const staleMessage =
    locale === "zh"
      ? "原实验或结果表已变更，请重新导入。"
      : "The linked experiment or table changed. Import it again."

  const [imageGen, setImageGen] = useState<ImageGenSettings>(() =>
    loadImageGenSettings()
  )
  const [imageLoading, setImageLoading] = useState(false)
  const busy = figuresLoading || imageLoading
  useEffect(() => {
    setImageGen(loadImageGenSettings())
    setImageLoading(false)
    setTableIndex(undefined)
  }, [researchSignal, active?.id])

  const imageConfigured = isImageGenConfigured(imageGen)
  const persistImageGen = (next: ImageGenSettings) => {
    setImageGen(next)
    saveImageGenSettings(next)
  }

  const selectFigure = (id: string) => {
    if (active?.id === id) return
    setUserNotes("")
    setFiguresError(null)
    setFigureSession(prev => prev && { ...prev, activeId: id })
  }

  const patchActive = (patch: Partial<FigureSpec>) => {
    if (!active) return
    setFigureSession(prev => {
      const current = prev?.figures.find(f => f.id === active.id)
      if (!prev || !current) return prev
      return upsertFigure(
        prev,
        editFigure({ ...current, locale }, patch, context)
      )
    })
  }

  const toggleQc = (key: FigureQcKey) => {
    if (!active) return
    const qc = { ...active.qc, [key]: !active.qc[key] }
    patchActive({ qc })
    if (
      qcComplete(qc) &&
      editFigure(active, { qc }, context).gates.every(
        g => g.severity === "CLEAR"
      )
    ) {
      emitPetEvent({ type: "research-progress", growth: "figures_done" })
    }
  }

  const saveFigure = (figure: FigureSpec) => {
    setFigureSession(prev => upsertFigure(prev || emptyFigureSession(), figure))
    if (!active) {
      setClaim("")
      setDataPayload("")
      setDraftTable(null)
      setPromptDraft("")
    }
  }

  const runDesign = async (mode: "design" | "audit") => {
    if (busy || researchSignal?.aborted) return
    if (!claim.trim()) {
      toast.error(t("research.figures.toastNeedClaim"))
      return
    }
    if (!chatSettings) {
      toast.error(t("research.figures.toastNeedModel"))
      return
    }
    const render = activeDeliverable === "render"
    const usesTable = render || activeDeliverable === "code" || mode === "audit"
    if (usesTable && stale) {
      toast.error(staleMessage)
      return
    }
    if (render && !dataPayload.trim() && !selectedTable) {
      toast.error(t("research.figures.toastNeedData"))
      return
    }
    const fallback = render && !dataPayload.trim() ? selectedTable : undefined
    const experimentTable = fallback
      ? { createdAt: fallback.createdAt, index: fallback.index }
      : dataSource
    setFiguresLoading(true)
    setFiguresError(null)
    try {
      const provider = resolveModelProvider(
        chatSettings.model,
        models,
        availableHostedModels,
        availableLocalModels,
        availableOpenRouterModels
      )
      const res = await fetch("/api/figures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: researchSignal,
        body: JSON.stringify({
          mode,
          deliverable: activeDeliverable,
          type,
          claim: claim.trim(),
          userNotes:
            userNotes ||
            (activeDeliverable === "ai_image" ? promptDraft : undefined),
          dataPayload: usesTable ? (fallback?.text ?? dataPayload) : undefined,
          experimentTable: usesTable ? experimentTable : undefined,
          codeLanguage: activeDeliverable === "code" ? codeLanguage : undefined,
          existing:
            mode === "audit"
              ? active
              : active && {
                  id: active.id,
                  layoutNotes: active.layoutNotes,
                  promptArtifact: active.promptArtifact
                },
          ideaCard: ideaCard || undefined,
          experimentRecord: experiment || undefined,
          writingExcerpt: textPrefix(
            writingSession?.current?.content || "",
            TEXT_LIMITS.figureExcerpt
          ),
          chatSettings,
          provider: provider.provider,
          customModelId: provider.customModelId,
          locale
        })
      })
      const data = await res.json()
      if (researchSignal?.aborted) return
      if (!res.ok || !isFigureSpec(data.figure)) {
        throw new Error(data.message || t("research.figures.toastFail"))
      }
      saveFigure(emptyFigureSpec(locale, data.figure, context))
      toast.success(
        t(
          activeDeliverable === "ai_image"
            ? "research.figures.toastPromptPolished"
            : "research.figures.toastDone"
        )
      )
    } catch (e: unknown) {
      if (researchSignal?.aborted) return
      const msg =
        e instanceof Error ? e.message : t("research.figures.toastFail")
      setFiguresError(msg)
      toast.error(msg)
    } finally {
      if (!researchSignal?.aborted) setFiguresLoading(false)
    }
  }

  /** Generate pixels only through the separately configured image provider. */
  const runAiImage = async () => {
    if (busy || researchSignal?.aborted) return
    if (!imageConfigured) {
      toast.error(t("research.figures.toastNeedImageApi"))
      return
    }
    const prompt = (
      promptDraft || [claim, userNotes].filter(Boolean).join("\n")
    ).trim()
    if (!claim.trim() || prompt.length < 8) {
      toast.error(t("research.figures.toastNeedClaim"))
      return
    }
    if (prompt.length > TEXT_LIMITS.imagePrompt) {
      toast.error(
        t("research.figures.promptTooLong", { limit: TEXT_LIMITS.imagePrompt })
      )
      return
    }
    setImageLoading(true)
    setFiguresError(null)
    try {
      const res = await fetch("/api/figures/image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: researchSignal,
        body: JSON.stringify({ claim: claim.trim(), prompt, imageGen, locale })
      })
      const data = await res.json()
      if (researchSignal?.aborted) return
      if (!res.ok || !data.imageUrl)
        throw new Error(data.message || t("research.figures.toastImageFail"))
      const persisted = await persistSessionFigureImage(
        data.imageUrl,
        data.imageMime
      )
      if (researchSignal?.aborted) return
      saveFigure(
        emptyFigureSpec(
          locale,
          {
            type,
            id: active?.id,
            claim: claim.trim(),
            deliverable: "ai_image",
            promptArtifact: prompt,
            layoutNotes:
              active?.layoutNotes || t("research.figures.aiImageCaption"),
            imageUrl: persisted.imageUrl,
            imageMime: persisted.imageMime
          },
          context
        )
      )
      toast.success(t("research.figures.toastImageDone"))
    } catch (e: unknown) {
      if (researchSignal?.aborted) return
      const msg =
        e instanceof Error ? e.message : t("research.figures.toastImageFail")
      setFiguresError(msg)
      toast.error(msg)
    } finally {
      if (!researchSignal?.aborted) setImageLoading(false)
    }
  }

  const addBlank = () => {
    const figure = emptyFigureSpec(
      locale,
      {
        type,
        deliverable: activeDeliverable,
        codeLanguage,
        ...(active
          ? {}
          : {
              claim,
              dataPayload,
              experimentTable: dataSource,
              promptArtifact: promptDraft
            })
      },
      context
    )
    if (active) setUserNotes("")
    setFiguresError(null)
    saveFigure(figure)
    toast.success(t("research.figures.toastAdded"))
  }

  const removeActive = () => {
    if (!active) return
    // Archived images may still reference this blob. Archive GC owns cleanup.
    setUserNotes("")
    setFiguresError(null)
    setFigureSession(prev => {
      const base = prev || emptyFigureSession()
      const figuresNext = base.figures.filter(f => f.id !== active.id)
      return {
        version: 1,
        figures: figuresNext,
        activeId: figuresNext[0]?.id || null
      }
    })
    toast.success(t("research.figures.toastRemoved"))
  }

  const exportMd = async () => {
    const session = figureSession
    if (!session.figures.length) {
      toast.error(t("research.figures.toastNothingToExport"))
      return
    }
    const md =
      session.figures.length === 1 && active
        ? figureToMarkdown(active)
        : figuresSessionToMarkdown(session)
    const ok = await exportTextArtifact({
      filename: stampFilename("figures", "md"),
      content: md,
      mime: "text/markdown;charset=utf-8"
    })
    if (researchSignal?.aborted) return
    toast.success(
      ok
        ? t("research.figures.toastExport")
        : t("research.figures.toastExportDownload")
    )
  }

  const exportJson = async () => {
    const session = figureSession
    if (!session.figures.length) {
      toast.error(t("research.figures.toastNothingToExport"))
      return
    }
    const ok = await exportTextArtifact({
      filename: stampFilename("figures", "json"),
      content: JSON.stringify(session, null, 2),
      mime: "application/json"
    })
    if (researchSignal?.aborted) return
    toast.success(
      ok
        ? t("research.figures.toastExportJson")
        : t("research.figures.toastExportDownload")
    )
  }

  const importIdeaClaim = () => {
    if (!ideaCard?.oneLiner && !ideaCard?.title) {
      toast.error(t("research.figures.toastNoIdea"))
      return
    }
    const next = ideaCard.oneLiner || ideaCard.title
    if (active) patchActive({ claim: next })
    else setClaim(next)
    toast.success(t("research.figures.toastIdeaImported"))
  }

  const importExpData = () => {
    if (!selectedTable) {
      toast.error(t("research.figures.toastNoExpData"))
      return
    }
    const { text, ...source } = selectedTable
    if (active) patchActive({ dataPayload: text, experimentTable: source })
    else {
      setDataPayload(text)
      setDraftTable(source)
    }
    toast.success(t("research.figures.toastExpDataImported"))
  }

  const copyText = async (text: string, okKey: string) => {
    if (!text.trim()) return
    try {
      await navigator.clipboard.writeText(text)
      if (!researchSignal?.aborted) toast.success(t(okKey))
    } catch {
      if (!researchSignal?.aborted)
        toast.error(t("research.figures.copyFailed"))
    }
  }

  return (
    <ModulePageShell>
      <ModulePageHeader
        moduleId="figures"
        badge={
          <div
            className={`mb-2 inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${accent.badge}`}
          >
            <IconChartBar size={12} />
            {t("research.figures.badge")}
          </div>
        }
        title={t("research.figures.title")}
        subtitle={t("research.figures.subtitle")}
        actions={
          <>
            {active ? (
              <button
                type="button"
                disabled={busy}
                onClick={removeActive}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300/80 bg-white/80 px-3 py-2 text-xs font-medium text-stone-700 dark:border-white/10 dark:bg-white/5 dark:text-white/70"
              >
                <IconTrash size={14} />
                {t("research.figures.remove")}
              </button>
            ) : null}
            <ModuleExportActions
              onExportMd={exportMd}
              onExportJson={exportJson}
              disabled={!figures.length}
            />
          </>
        }
      />

      <fieldset disabled={busy} aria-busy={busy} className="min-w-0">
        {/* Figure list */}
        {figures.length > 0 ? (
          <div className="mt-5 flex flex-wrap gap-1.5">
            {figures.map(f => (
              <button
                key={f.id}
                type="button"
                aria-pressed={active?.id === f.id}
                onClick={() => selectFigure(f.id)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  active?.id === f.id
                    ? "bg-pink-800 text-white dark:bg-pink-400 dark:text-stone-950"
                    : "border border-stone-200 bg-white text-stone-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/55"
                }`}
              >
                {t(`research.figures.types.${f.type}`)}
                {f.claim ? ` · ${f.claim.slice(0, 24)}` : ""}
              </button>
            ))}
          </div>
        ) : null}

        {/* Design controls */}
        <div className="mt-5 space-y-3 rounded-3xl border border-stone-200/90 bg-white/90 p-4 dark:border-white/[0.08] dark:bg-[#12151a]/90">
          <div className="flex flex-wrap gap-1.5">
            {FIGURE_TYPES.map(ft => (
              <button
                key={ft}
                type="button"
                aria-pressed={type === ft}
                onClick={() => {
                  if (type === ft) return
                  if (active) patchActive({ type: ft })
                  else setType(ft)
                }}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  type === ft
                    ? "bg-pink-800 text-white dark:bg-pink-400 dark:text-stone-950"
                    : "border border-stone-200 bg-white text-stone-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/55"
                }`}
              >
                {t(`research.figures.types.${ft}`)}
              </button>
            ))}
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-stone-600 dark:text-white/75">
              {t("research.figures.deliverableLabel")}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {FIGURE_DELIVERABLES.map(d => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={activeDeliverable === d}
                  onClick={() => {
                    if (activeDeliverable === d) return
                    if (active) patchActive({ deliverable: d })
                    else setDeliverable(d)
                  }}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                    activeDeliverable === d
                      ? "bg-stone-900 text-white dark:bg-white dark:text-stone-950"
                      : "border border-stone-200 bg-white text-stone-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/55"
                  }`}
                >
                  {t(`research.figures.deliverables.${d}`)}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-stone-600 dark:text-white/70">
              {t(`research.figures.deliverableHints.${activeDeliverable}`)}
            </p>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-stone-600 dark:text-white/75">
              {t("research.figures.claimLabel")}
            </span>
            <textarea
              value={claim}
              onChange={e => {
                if (active) patchActive({ claim: e.target.value })
                else setClaim(e.target.value)
              }}
              rows={2}
              placeholder={t("research.figures.claimPlaceholder")}
              className="w-full resize-y rounded-2xl border border-stone-200 bg-[#fafaf8] px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-pink-700/50 dark:border-white/10 dark:bg-black/20 dark:text-white/90"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-stone-600 dark:text-white/75">
              {t("research.figures.notesLabel")}
            </span>
            <textarea
              value={userNotes}
              onChange={e => setUserNotes(e.target.value)}
              rows={2}
              placeholder={t("research.figures.notesPlaceholder")}
              className="w-full resize-y rounded-2xl border border-stone-200 bg-[#fafaf8] px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-pink-700/50 dark:border-white/10 dark:bg-black/20 dark:text-white/90"
            />
            {userNotes.trim().length > TEXT_LIMITS.figureNotes && (
              <p
                role="status"
                className="mt-1 text-xs leading-5 text-amber-800 dark:text-amber-200"
              >
                {t("research.figures.contextLimit", {
                  limit: TEXT_LIMITS.figureNotes
                })}
              </p>
            )}
          </label>

          {activeDeliverable === "ai_image" ? (
            <div className="space-y-3 rounded-2xl border border-pink-500/25 bg-pink-500/[0.04] p-3">
              <div className="text-[11px] font-semibold text-pink-900 dark:text-pink-200">
                {t("research.figures.imageApiTitle")}
              </div>
              <p className="text-[11px] text-stone-600 dark:text-white/65">
                {t("research.figures.imageApiHint")}
              </p>
              <div className="grid gap-2 pane-sm:grid-cols-2">
                <label className="block text-[11px] text-stone-600 dark:text-white/55">
                  Base URL
                  <input
                    value={imageGen.baseUrl}
                    onChange={e =>
                      persistImageGen({ ...imageGen, baseUrl: e.target.value })
                    }
                    placeholder="https://api.openai.com/v1"
                    className="mt-1 w-full rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-xs dark:border-white/10 dark:bg-black/20"
                  />
                </label>
                <label className="block text-[11px] text-stone-600 dark:text-white/55">
                  {t("research.figures.modelLabel")}
                  <input
                    value={imageGen.model}
                    onChange={e =>
                      persistImageGen({ ...imageGen, model: e.target.value })
                    }
                    placeholder="dall-e-3"
                    className="mt-1 w-full rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-xs dark:border-white/10 dark:bg-black/20"
                  />
                </label>
                <label className="block text-[11px] text-stone-600 pane-sm:col-span-2 dark:text-white/55">
                  API Key
                  <input
                    type="password"
                    value={imageGen.apiKey}
                    onChange={e =>
                      persistImageGen({ ...imageGen, apiKey: e.target.value })
                    }
                    placeholder="sk-…"
                    className="mt-1 w-full rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-xs dark:border-white/10 dark:bg-black/20"
                    autoComplete="off"
                  />
                </label>
                <label className="block text-[11px] text-stone-600 dark:text-white/55">
                  {t("research.figures.sizeLabel")}
                  <select
                    value={imageGen.size}
                    onChange={e =>
                      persistImageGen({ ...imageGen, size: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-xs dark:border-white/10 dark:bg-black/20"
                  >
                    <option value="1024x1024">1024×1024</option>
                    <option value="1792x1024">1792×1024</option>
                    <option value="1024x1792">1024×1792</option>
                  </select>
                </label>
                <div className="flex items-end text-[11px]">
                  <span
                    className={
                      imageConfigured
                        ? "text-emerald-700 dark:text-emerald-300"
                        : "text-amber-800 dark:text-amber-200"
                    }
                  >
                    {imageConfigured
                      ? t("research.figures.imageApiReady")
                      : t("research.figures.imageApiMissing")}
                  </span>
                </div>
              </div>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-stone-600 dark:text-white/75">
                  {t("research.figures.imagePromptLabel")}
                </span>
                <textarea
                  value={promptDraft}
                  onChange={e => {
                    if (active) patchActive({ promptArtifact: e.target.value })
                    else setPromptDraft(e.target.value)
                  }}
                  rows={4}
                  placeholder={t("research.figures.imagePromptPlaceholder")}
                  className="w-full resize-y rounded-2xl border border-stone-200 bg-[#fafaf8] px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-pink-700/50 dark:border-white/10 dark:bg-black/20 dark:text-white/90"
                />
              </label>
            </div>
          ) : null}

          {activeDeliverable === "render" || activeDeliverable === "code" ? (
            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="figure-table"
                  className="text-xs font-semibold text-stone-600 dark:text-white/80"
                >
                  {t("research.figures.dataLabel")}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {tables.length > 1 && (
                    <select
                      aria-label={t("research.figures.chooseTable")}
                      className="rounded-lg border border-stone-300 bg-white p-1 text-xs dark:border-white/10 dark:bg-stone-900"
                      value={selectedTable?.index ?? ""}
                      onChange={event =>
                        setTableIndex(Number(event.target.value))
                      }
                    >
                      <option value="" disabled>
                        {t("research.figures.chooseTable")}
                      </option>
                      {tables.map(item => (
                        <option key={item.index} value={item.index}>
                          {t("research.figures.tableNumber", {
                            index: item.index
                          })}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={importExpData}
                    disabled={!selectedTable}
                    className="rounded p-1 text-xs font-medium text-pink-700 disabled:opacity-50 dark:text-pink-300"
                  >
                    {t("research.figures.importExpData")}
                  </button>
                </div>
              </div>
              <textarea
                id="figure-table"
                value={dataPayload}
                aria-invalid={!!stale}
                aria-describedby={dataSource ? "figure-source" : undefined}
                onChange={e => {
                  if (active)
                    patchActive({
                      dataPayload: e.target.value,
                      experimentTable: undefined
                    })
                  else {
                    setDataPayload(e.target.value)
                    setDraftTable(null)
                  }
                }}
                rows={5}
                placeholder={t("research.figures.dataPlaceholder")}
                className="w-full resize-y rounded-2xl border border-stone-200 bg-[#fafaf8] px-4 py-3 font-mono text-[12px] outline-none focus:ring-2 focus:ring-pink-700/50 dark:border-white/10 dark:bg-black/20 dark:text-white/90"
              />
              {dataSource && (
                <p
                  id="figure-source"
                  role="status"
                  className="text-xs text-stone-600 dark:text-white/75"
                >
                  {stale
                    ? staleMessage
                    : t("research.figures.tableNumber", {
                        index: dataSource.index
                      })}
                </p>
              )}
            </div>
          ) : null}

          {activeDeliverable === "code" ? (
            <label className="inline-flex items-center gap-1.5 text-xs text-stone-600 dark:text-white/55">
              {t("research.figures.codeLanguage")}
              <select
                value={codeLanguage}
                onChange={e => {
                  if (active) patchActive({ codeLanguage: e.target.value })
                  else setCodeLanguage(e.target.value)
                }}
                className="rounded-lg border border-stone-200 bg-white px-2 py-1 dark:border-white/10 dark:bg-black/20"
              >
                <option value="python">Python / matplotlib</option>
                <option value="plotly">Plotly</option>
                <option value="seaborn">Seaborn</option>
                <option value="tikz">TikZ</option>
                <option value="drawio">draw.io XML</option>
              </select>
            </label>
          ) : null}

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={importIdeaClaim}
                className="rounded-xl border border-stone-300 px-3 py-2 text-xs font-medium text-stone-700 dark:border-white/15 dark:text-white/70"
              >
                {t("research.figures.importIdea")}
              </button>
              <button
                type="button"
                onClick={addBlank}
                className="inline-flex items-center gap-1 rounded-xl border border-stone-300 px-3 py-2 text-xs font-medium text-stone-700 dark:border-white/15 dark:text-white/70"
              >
                <IconPlus size={14} />
                {t("research.figures.addBlank")}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {activeDeliverable === "ai_image" ? (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runDesign("design")}
                    className="inline-flex h-10 items-center gap-2 rounded-xl border border-pink-300 px-4 text-sm font-medium text-pink-900 disabled:opacity-50 dark:border-pink-400/40 dark:text-pink-200"
                  >
                    {figuresLoading ? (
                      <IconLoader2 size={16} className="animate-spin" />
                    ) : null}
                    {t("research.figures.polishPrompt")}
                  </button>
                  <button
                    type="button"
                    disabled={busy || !imageConfigured}
                    onClick={runAiImage}
                    className="inline-flex h-10 items-center gap-2 rounded-xl bg-pink-800 px-4 text-sm font-medium text-white disabled:opacity-50 dark:bg-pink-400 dark:text-stone-950"
                  >
                    {imageLoading ? (
                      <IconLoader2 size={16} className="animate-spin" />
                    ) : (
                      <IconSparkles size={16} />
                    )}
                    {imageLoading
                      ? t("research.figures.imageRunning")
                      : t("research.figures.generateImage")}
                  </button>
                </>
              ) : (
                <>
                  {active?.layoutNotes ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runDesign("audit")}
                      className="inline-flex h-10 items-center gap-2 rounded-xl border border-pink-300 px-4 text-sm font-medium text-pink-900 disabled:opacity-50 dark:border-pink-400/40 dark:text-pink-200"
                    >
                      {figuresLoading ? (
                        <IconLoader2 size={16} className="animate-spin" />
                      ) : null}
                      {t("research.figures.audit")}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runDesign("design")}
                    className="inline-flex h-10 items-center gap-2 rounded-xl bg-pink-800 px-4 text-sm font-medium text-white disabled:opacity-50 dark:bg-pink-400 dark:text-stone-950"
                  >
                    {figuresLoading ? (
                      <IconLoader2 size={16} className="animate-spin" />
                    ) : (
                      <IconSparkles size={16} />
                    )}
                    {figuresLoading
                      ? t("research.figures.running")
                      : t("research.figures.generate")}
                  </button>
                </>
              )}
            </div>
          </div>
          {!hasExperimentResults && !active?.chartSpec ? (
            <p className="text-xs text-stone-600 dark:text-white/70">
              {t("research.figures.noResultsHint")}
            </p>
          ) : null}
        </div>

        {figuresError ? (
          <div
            role="alert"
            className="mt-4 rounded-2xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300"
          >
            {figuresError}
          </div>
        ) : null}

        {!active && !figuresLoading ? (
          <div className="mx-auto mt-10 max-w-lg py-10 text-center text-sm text-stone-600 dark:text-white/65">
            {t("research.figures.emptyHint")}
          </div>
        ) : null}

        {active ? (
          <div className="mt-5 grid gap-4 pane-lg:grid-cols-[minmax(0,1fr)_280px]">
            <div className="space-y-4">
              {activeImageSrc ? (
                <div className="rounded-[1.35rem] border border-stone-200/90 bg-white p-4 dark:border-white/[0.07] dark:bg-[#12151a]">
                  <h2 className="mb-3 text-sm font-semibold text-stone-800 dark:text-white/85">
                    {t("research.figures.aiImageTitle")}
                  </h2>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeImageSrc}
                    alt={active.claim || t("research.figures.aiImageTitle")}
                    className="mx-auto max-h-[480px] w-auto max-w-full rounded-xl border border-stone-100 dark:border-white/10"
                  />
                  <p className="mt-2 text-center text-[10px] text-stone-600 dark:text-white/65">
                    {t("research.figures.aiImageCaption")}
                  </p>
                </div>
              ) : activeImageStatus === "loading" ? (
                <div className="rounded-[1.35rem] border border-dashed border-stone-200/90 bg-stone-50/80 p-4 text-center text-xs text-stone-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/45 dark:text-white/65">
                  {t("research.figures.aiImageLoading")}
                </div>
              ) : activeImageStatus === "missing" ? (
                <div className="rounded-[1.35rem] border border-dashed border-amber-500/30 bg-amber-500/5 p-4 text-center text-xs text-amber-800 dark:text-amber-200">
                  {t("research.figures.aiImageMissing")}
                </div>
              ) : null}

              {!stale && active.chartSpec?.rows?.length ? (
                <div className="rounded-[1.35rem] border border-stone-200/90 bg-white p-4 dark:border-white/[0.07] dark:bg-[#12151a]">
                  <h2 className="mb-3 text-sm font-semibold text-stone-800 dark:text-white/85">
                    {t("research.figures.previewTitle")}
                  </h2>
                  <FigureChartPreview spec={active.chartSpec} />
                </div>
              ) : null}

              {active.codeArtifact ? (
                <div className="rounded-[1.35rem] border border-stone-200/90 bg-white p-4 dark:border-white/[0.07] dark:bg-[#12151a]">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-stone-800 dark:text-white/85">
                      {t("research.figures.codeTitle")}
                      {active.codeLanguage ? (
                        <span className="ml-2 text-[10px] font-normal uppercase tracking-wide text-stone-600 dark:text-white/65">
                          {active.codeLanguage}
                        </span>
                      ) : null}
                    </h2>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          active.codeArtifact || "",
                          "research.figures.toastCopiedCode"
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2 py-1 text-[11px] dark:border-white/10"
                    >
                      <IconCopy size={12} />
                      {t("research.figures.copy")}
                    </button>
                  </div>
                  <pre className="max-h-96 overflow-auto rounded-2xl border border-stone-100 bg-[#fafaf8] p-3 text-[11px] leading-5 dark:border-white/[0.06] dark:bg-black/30 dark:text-white/80">
                    <code>{active.codeArtifact}</code>
                  </pre>
                </div>
              ) : null}

              {active.promptArtifact && activeDeliverable !== "ai_image" ? (
                <div className="rounded-[1.35rem] border border-stone-200/90 bg-white p-4 dark:border-white/[0.07] dark:bg-[#12151a]">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-stone-800 dark:text-white/85">
                      {t("research.figures.promptTitle")}
                    </h2>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          active.promptArtifact || "",
                          "research.figures.toastCopiedPrompt"
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2 py-1 text-[11px] dark:border-white/10"
                    >
                      <IconCopy size={12} />
                      {t("research.figures.copy")}
                    </button>
                  </div>
                  <textarea
                    aria-label={t("research.figures.promptTitle")}
                    value={active.promptArtifact}
                    onChange={e =>
                      patchActive({ promptArtifact: e.target.value })
                    }
                    rows={8}
                    className="w-full resize-y rounded-2xl border border-stone-200 bg-[#fafaf8] px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-pink-700/50 dark:border-white/10 dark:bg-black/20 dark:text-white/90"
                  />
                </div>
              ) : null}

              <div className="rounded-[1.35rem] border border-stone-200/90 bg-white p-4 dark:border-white/[0.07] dark:bg-[#12151a]">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-stone-800 dark:text-white/85">
                    {t("research.figures.layoutTitle")}
                  </h2>
                  <span className="text-[10px] uppercase tracking-wide text-stone-600 dark:text-white/65">
                    {active.paradigm || active.tool
                      ? [active.paradigm, active.tool]
                          .filter(Boolean)
                          .join(" · ")
                      : active.type}
                  </span>
                </div>
                <textarea
                  aria-label={t("research.figures.layoutTitle")}
                  value={active.layoutNotes}
                  onChange={e => patchActive({ layoutNotes: e.target.value })}
                  rows={12}
                  className="w-full resize-y rounded-2xl border border-stone-200 bg-[#fafaf8] px-4 py-3 font-serif text-[14px] leading-7 outline-none focus:ring-2 focus:ring-pink-700/50 dark:border-white/10 dark:bg-black/20 dark:text-white/90"
                />
              </div>

              {active.panelPlan ? (
                <div className="rounded-[1.35rem] border border-stone-200/90 bg-white p-4 dark:border-white/[0.07] dark:bg-[#12151a]">
                  <h2 className="mb-2 text-sm font-semibold text-stone-800 dark:text-white/85">
                    {t("research.figures.panelsTitle")}
                  </h2>
                  <textarea
                    aria-label={t("research.figures.panelsTitle")}
                    value={active.panelPlan}
                    onChange={e => patchActive({ panelPlan: e.target.value })}
                    rows={4}
                    className="w-full resize-y rounded-2xl border border-stone-200 bg-[#fafaf8] px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-pink-700/50 dark:border-white/10 dark:bg-black/20 dark:text-white/90"
                  />
                </div>
              ) : null}

              {active.captionDraft ? (
                <div className="rounded-[1.35rem] border border-stone-200/90 bg-white p-4 dark:border-white/[0.07] dark:bg-[#12151a]">
                  <h2 className="mb-2 text-sm font-semibold text-stone-800 dark:text-white/85">
                    {t("research.figures.captionTitle")}
                  </h2>
                  <textarea
                    aria-label={t("research.figures.captionTitle")}
                    value={active.captionDraft}
                    onChange={e =>
                      patchActive({ captionDraft: e.target.value })
                    }
                    rows={4}
                    className="w-full resize-y rounded-2xl border border-stone-200 bg-[#fafaf8] px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-pink-700/50 dark:border-white/10 dark:bg-black/20 dark:text-white/90"
                  />
                </div>
              ) : null}

              {active.paletteNotes ? (
                <div className="rounded-[1.35rem] border border-stone-200/90 bg-white p-4 dark:border-white/[0.07] dark:bg-[#12151a]">
                  <h2 className="mb-2 text-sm font-semibold text-stone-800 dark:text-white/85">
                    {t("research.figures.paletteTitle")}
                  </h2>
                  <textarea
                    aria-label={t("research.figures.paletteTitle")}
                    value={active.paletteNotes}
                    onChange={e =>
                      patchActive({ paletteNotes: e.target.value })
                    }
                    rows={3}
                    className="w-full resize-y rounded-2xl border border-stone-200 bg-[#fafaf8] px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-pink-700/50 dark:border-white/10 dark:bg-black/20 dark:text-white/90"
                  />
                </div>
              ) : null}
            </div>

            <aside className="space-y-4">
              {active.auditNotes && (
                <div className="rounded-2xl border border-stone-200 bg-white p-4 dark:border-white/10 dark:bg-[#12151a]">
                  <h2 className="mb-2 text-sm font-semibold">
                    {t("research.figures.auditNotes")}
                  </h2>
                  <p className="whitespace-pre-wrap break-words text-xs leading-5">
                    {active.auditNotes}
                  </p>
                </div>
              )}
              <div className="rounded-[1.35rem] border border-stone-200/90 bg-white p-4 dark:border-white/[0.07] dark:bg-[#12151a]">
                <h2 className="mb-1 text-sm font-semibold text-stone-800 dark:text-white/85">
                  {t("research.figures.qcTitle")}
                </h2>
                <p className="mb-3 text-xs text-stone-600 dark:text-white/70">
                  {t("research.figures.qcHint", {
                    passed: qcPassedCount(active.qc),
                    total: FIGURE_QC_KEYS.length
                  })}
                </p>
                <p className="mb-2 text-xs text-stone-600 dark:text-white/75">
                  {t("research.figures.qcAuthorHint")}
                </p>
                <ul className="space-y-1.5">
                  {FIGURE_QC_KEYS.map(key => (
                    <li key={key}>
                      <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-stone-100 px-2.5 py-1.5 text-xs dark:border-white/[0.05]">
                        <input
                          type="checkbox"
                          checked={active.qc[key]}
                          aria-label={t(`research.figures.qc.${key}`)}
                          onChange={() => toggleQc(key)}
                          className="mt-0.5"
                        />
                        <span className="text-stone-700 dark:text-white/70">
                          {t(`research.figures.qc.${key}`)}
                          {active.qcSuggestions?.[key] && !active.qc[key] && (
                            <span className="mt-0.5 block font-medium text-pink-700 dark:text-pink-300">
                              {t("research.figures.qcSuggested")}
                            </span>
                          )}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-[1.35rem] border border-stone-200/90 bg-white p-4 dark:border-white/[0.07] dark:bg-[#12151a]">
                <h2 className="mb-2 text-sm font-semibold text-stone-800 dark:text-white/85">
                  {t("research.figures.gatesTitle")}
                </h2>
                <ul className="space-y-1.5">
                  {active.gates.map((g, i) => (
                    <li
                      key={`${g.id}-${i}`}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs ${gateTone(g.severity)}`}
                    >
                      <span className="font-semibold">{g.severity}</span> ·{" "}
                      {g.message}
                    </li>
                  ))}
                </ul>
              </div>
            </aside>
          </div>
        ) : null}
      </fieldset>
    </ModulePageShell>
  )
}
