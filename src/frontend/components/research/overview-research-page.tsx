"use client"

import { CopilotContext } from "@/context/copilot-context"
import { readResearchDocument } from "@/lib/research-uploads"
import { moduleAccent } from "@/lib/research-module-accents"
import {
  OVERVIEW_PIPELINE,
  buildOverviewState,
  isOverviewState,
  materialName,
  overviewToMarkdown,
  type GapItem,
  type GateSeverity,
  type ModulePipelineStatus,
  type OverviewState
} from "@/lib/overview-types"
import { exportTextArtifact, stampFilename } from "@/lib/research-export"
import type { ResearchModuleId } from "@/lib/research-modules"
import { IconArrowUpRight, IconMap2, IconUpload } from "@tabler/icons-react"
import {
  type Dispatch,
  type FC,
  type SetStateAction,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useSyncExternalStore
} from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import {
  HEADER_ACTION_BTN,
  ModuleExportActions,
  ModulePageHeader
} from "./module-export-actions"
import { ModulePageShell, RESEARCH_FOCUS } from "./module-page-shell"

const noSnapshot = () => undefined
const noSubscription = () => () => {}

function readinessTone(light: OverviewState["readiness"]) {
  if (light === "red") return "bg-rose-700 text-white"
  if (light === "yellow") return "bg-amber-500 text-stone-950"
  return "bg-emerald-700 text-white"
}

function gateTone(sev: GateSeverity) {
  if (sev === "BLOCK")
    return "border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200"
  if (sev === "WARN")
    return "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200"
  if (sev === "CLEAR")
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
  return "border-stone-200 bg-stone-50 text-stone-600 dark:border-white/10 dark:bg-white/5 dark:text-white/55"
}

function statusTone(st: ModulePipelineStatus) {
  if (st === "ready")
    return "border-emerald-600/35 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200"
  if (st === "blocked")
    return "border-rose-600/35 bg-rose-50 text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200"
  if (st === "partial")
    return "border-amber-600/35 bg-amber-50 text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
  return "border-stone-200 bg-stone-50 text-stone-600 dark:border-white/15 dark:bg-white/[0.04] dark:text-white/55"
}

interface OverviewResearchPageProps {
  onNavigate: (id: ResearchModuleId) => void
  notes: string
  onNotesChange: Dispatch<SetStateAction<string>>
}

/** Aggregate Material Passport — no LLM; live modules only. */
export const OverviewResearchPage: FC<OverviewResearchPageProps> = ({
  onNavigate,
  notes,
  onNotesChange
}) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.language?.startsWith("zh") ? "zh" : "en"
  const fileRef = useRef<HTMLInputElement>(null)

  const {
    literatureReview,
    ideaCandidates,
    ideaCard,
    experimentRecord,
    writingSession,
    figureSession,
    reviewSession,
    researchInputs,
    researchSignal
  } = useContext(CopilotContext)

  const inputs = useSyncExternalStore(
    researchInputs?.subscribe ?? noSubscription,
    researchInputs?.snapshot ?? noSnapshot,
    noSnapshot
  )
  // The overview can remain mounted behind another module. Only the fields
  // that change a check should trigger a fresh audit of the manuscript.
  const { polishDraft, reviewManual, reviewManuscript, reviewTruncated } =
    inputs ?? {}
  const summary = useMemo(
    () =>
      buildOverviewState({
        literatureReview,
        ideaCard,
        ideaCandidatesCount: ideaCandidates?.length,
        experimentRecord,
        writingSession,
        figureSession,
        reviewSession,
        locale,
        inputs: { polishDraft, reviewManual, reviewManuscript, reviewTruncated }
      }),
    [
      literatureReview,
      ideaCard,
      ideaCandidates?.length,
      experimentRecord,
      writingSession,
      figureSession,
      reviewSession,
      locale,
      polishDraft,
      reviewManual,
      reviewManuscript,
      reviewTruncated
    ]
  )
  const state = useMemo(() => ({ ...summary, notes }), [summary, notes])

  const exportMd = useCallback(async () => {
    const ok = await exportTextArtifact({
      filename: stampFilename("overview", "md"),
      content: overviewToMarkdown(state),
      mime: "text/markdown;charset=utf-8"
    })
    toast.success(
      ok
        ? t("research.overview.toastExport")
        : t("research.overview.toastExportDownload")
    )
  }, [state, t])

  const exportJson = useCallback(async () => {
    const ok = await exportTextArtifact({
      filename: stampFilename("overview", "json"),
      content: JSON.stringify(state, null, 2),
      mime: "application/json"
    })
    toast.success(
      ok
        ? t("research.overview.toastExportJson")
        : t("research.overview.toastExportDownload")
    )
  }, [state, t])

  const onUpload = async (file: File | null) => {
    if (!file || researchSignal?.aborted) return
    const append = (text: string) =>
      onNotesChange(previous =>
        previous.trim() ? previous + "\n\n" + text : text
      )
    try {
      if (/\.json$/i.test(file.name)) {
        const text = await file.text()
        if (researchSignal?.aborted) return
        const parsed: unknown = JSON.parse(text)
        if (isOverviewState(parsed)) {
          // Imports annotate the notes only. Never import an old readiness light.
          append(
            [
              t("research.overview.importPassportHeader"),
              ...parsed.passport.map(
                p =>
                  "- [" +
                  p.gateSummary +
                  "] " +
                  materialName(p.kind, locale === "zh") +
                  " · " +
                  p.title
              ),
              parsed.notes || ""
            ]
              .filter(Boolean)
              .join("\n")
          )
          toast.success(t("research.overview.toastImportOverview"))
        } else if (
          parsed &&
          typeof parsed === "object" &&
          "passport" in parsed
        ) {
          toast.error(t("research.overview.toastImportFail"))
        } else {
          append(text.slice(0, 12000))
          if (text.length > 12000)
            toast.warning(t("research.overview.importTruncated"))
          else toast.success(t("research.overview.toastImportJson"))
        }
        return
      }
      const { text, truncated } = await readResearchDocument(
        file,
        researchSignal
      )
      if (researchSignal?.aborted) return
      if (!text.trim()) {
        toast.error(t("research.overview.toastImportFail"))
        return
      }
      append(
        "# " + file.name.replace(/[\r\n]/g, " ") + "\n" + text.slice(0, 24000)
      )
      if (truncated || text.length > 24000)
        toast.warning(t("research.overview.importTruncated"))
      else toast.success(t("research.overview.toastImportFile"))
    } catch {
      if (!researchSignal?.aborted)
        toast.error(t("research.overview.toastImportFail"))
    }
  }

  const empty = state.passport.length === 0
  const accent = moduleAccent("overview")
  const hasWork =
    !empty ||
    OVERVIEW_PIPELINE.some(id => state.modules[id]?.status === "partial")
  const next = state.nextActions.flatMap(
    a =>
      state.gaps.find(g => a.moduleId === g.cta && a.label === g.message) ?? []
  )
  const remaining = state.gaps.filter(g => !next.includes(g))
  const issueButton = (g: GapItem) => (
    <li key={g.id} className="min-w-0">
      <button
        type="button"
        onClick={() => onNavigate(g.cta ?? g.moduleId)}
        className={
          RESEARCH_FOCUS +
          " flex h-full w-full items-start gap-2 rounded-xl border px-3 py-2.5 text-left text-sm hover:brightness-95 dark:hover:brightness-110 " +
          gateTone(g.severity)
        }
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-semibold uppercase tracking-wide">
            {t("research.modules." + g.moduleId + ".short")} · {g.severity}
          </span>
          <span className="mt-1 block break-words leading-snug">
            {g.message}
          </span>
        </span>
        <IconArrowUpRight size={15} className="mt-0.5 shrink-0" aria-hidden />
      </button>
    </li>
  )

  return (
    <ModulePageShell>
      <ModulePageHeader
        moduleId="overview"
        badge={
          <div
            className={`mb-2 inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${accent.badge}`}
          >
            <IconMap2 size={12} />
            {t("research.overview.badge")}
          </div>
        }
        title={t("research.overview.title")}
        subtitle={t("research.overview.subtitle")}
        actions={
          <>
            <span
              role="status"
              className={`inline-flex h-8 items-center rounded-lg px-3 text-xs font-semibold ${readinessTone(state.readiness)}`}
            >
              {t(`research.overview.readiness.${state.readiness}`)}
            </span>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className={HEADER_ACTION_BTN}
            >
              <IconUpload aria-hidden size={14} stroke={1.75} />
              {t("research.overview.upload")}
            </button>
            <ModuleExportActions
              onExportMd={exportMd}
              onExportJson={exportJson}
            />
            <input
              ref={fileRef}
              type="file"
              accept=".json,.md,.txt,.pdf,.markdown,text/plain,application/json"
              className="hidden"
              onChange={e => {
                void onUpload(e.target.files?.[0] || null)
                e.target.value = ""
              }}
            />
          </>
        }
      />

      {hasWork && (
        <section className="mt-6" aria-labelledby="overview-next">
          <h2
            id="overview-next"
            className="text-sm font-semibold text-stone-800 dark:text-white/85"
          >
            {t("research.overview.nextTitle")}
          </h2>
          <p className="mt-0.5 text-xs text-stone-600 dark:text-white/60">
            {t(
              state.gaps.length
                ? "research.overview.gapsHint"
                : "research.overview.gapsClear"
            )}
          </p>
          <ul className="mt-3 grid gap-2 pane-sm:grid-cols-2 pane-lg:grid-cols-3">
            {next.map(issueButton)}
          </ul>
          {remaining.length > 0 && (
            <details
              className="mt-2"
              open={remaining.some(g => g.severity === "BLOCK")}
            >
              <summary
                className={
                  RESEARCH_FOCUS +
                  " cursor-pointer py-2 text-xs font-medium text-stone-600 dark:text-white/70"
                }
              >
                {t("research.overview.gapsTitle")} ({remaining.length})
              </summary>
              <ul className="mt-1 grid gap-2 pane-sm:grid-cols-2 pane-lg:grid-cols-3">
                {remaining.map(issueButton)}
              </ul>
            </details>
          )}
        </section>
      )}

      {/* Pipeline */}
      <section className="mt-8">
        <h2 className="text-sm font-semibold text-stone-800 dark:text-white/85">
          {t("research.overview.pipelineTitle")}
        </h2>
        <p className="mt-0.5 text-xs text-stone-600 dark:text-white/70">
          {t("research.overview.pipelineHint")}
        </p>
        <ol className="mt-3 grid grid-cols-2 gap-2 pane-sm:grid-cols-4">
          {OVERVIEW_PIPELINE.map((id, i) => {
            const st = state.modules[id]?.status || "empty"
            const clickable = id !== "overview"
            return (
              <li key={id} className="min-w-0">
                <button
                  type="button"
                  onClick={() => clickable && onNavigate(id)}
                  disabled={!clickable}
                  className={`${RESEARCH_FOCUS} flex w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition ${statusTone(st)} ${clickable ? "cursor-pointer hover:brightness-110" : "cursor-default opacity-90"}`}
                >
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-black/10 text-[11px] font-semibold tabular-nums dark:bg-white/10">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold leading-tight">
                      {t(`research.modules.${id}.short`)}
                    </span>
                    <span className="mt-0.5 block text-[11px] font-medium capitalize leading-tight opacity-80">
                      {t(`research.overview.status.${st}`)}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </section>

      <div
        className={
          "mt-8 grid gap-6 " +
          (state.scores.length ? "pane-lg:grid-cols-2" : "")
        }
      >
        {/* Passport */}
        <section className="min-w-0">
          <div className="flex items-center gap-2">
            <IconMap2 size={16} className="text-teal-700 dark:text-teal-300" />
            <h2 className="text-sm font-semibold text-stone-800 dark:text-white/85">
              {t("research.overview.passportTitle")}
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-stone-600 dark:text-white/70">
            {t("research.overview.passportHint")}
          </p>
          {empty ? (
            <div className="mt-3 rounded-xl border border-dashed border-stone-300 bg-white/60 px-4 py-8 text-center dark:border-white/15 dark:bg-white/[0.03]">
              <p className="text-sm text-stone-600 dark:text-white/55">
                {t("research.overview.emptyPassport")}
              </p>
              <button
                type="button"
                onClick={() => onNavigate("literature")}
                className={
                  RESEARCH_FOCUS +
                  " mt-3 inline-flex rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                }
              >
                {t("research.overview.ctaStartLit")}
              </button>
            </div>
          ) : (
            <ul className="mt-3 space-y-2">
              {state.passport.map(p => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate(p.moduleId)}
                    className={
                      RESEARCH_FOCUS +
                      " flex w-full items-start justify-between gap-3 rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-left hover:border-teal-600/30 dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-teal-400/25"
                    }
                  >
                    <div className="min-w-0">
                      <div className="text-[10px] font-medium uppercase tracking-wide text-stone-600 dark:text-white/65">
                        {materialName(p.kind, locale === "zh")}
                      </div>
                      <div className="truncate text-sm font-medium text-stone-800 dark:text-white/85">
                        {p.title}
                      </div>
                      <div className="mt-0.5 text-[11px] text-stone-600 dark:text-white/65">
                        {p.createdAt ? (
                          <time dateTime={p.createdAt}>
                            {new Date(p.createdAt).toLocaleString(
                              locale === "zh" ? "zh-CN" : "en"
                            )}
                          </time>
                        ) : (
                          t("research.overview.unknownDate")
                        )}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${gateTone(p.gateSummary)}`}
                    >
                      {p.gateSummary}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Scores */}
        {state.scores.length > 0 ? (
          <section>
            <h2 className="text-sm font-semibold text-stone-800 dark:text-white/85">
              {t("research.overview.scoresTitle")}
            </h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {state.scores.map(s => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onNavigate(s.moduleId)}
                  className={
                    RESEARCH_FOCUS +
                    " rounded-lg border border-teal-700/15 bg-teal-50/80 px-3 py-2 text-left transition hover:border-teal-700/30 hover:bg-teal-50 dark:border-teal-400/20 dark:bg-teal-400/10 dark:hover:border-teal-400/35 dark:hover:bg-teal-400/15"
                  }
                >
                  <div className="text-[10px] font-medium uppercase tracking-wide text-teal-800 dark:text-teal-200">
                    {s.label}
                  </div>
                  <div className="mt-0.5 text-sm font-semibold tabular-nums text-stone-900 dark:text-white">
                    {s.value}
                  </div>
                </button>
              ))}
            </div>
          </section>
        ) : null}
      </div>

      {/* Notes */}
      <section className="mt-8">
        <h2 className="text-sm font-semibold text-stone-800 dark:text-white/85">
          {t("research.overview.notesTitle")}
        </h2>
        <textarea
          aria-label={t("research.overview.notesTitle")}
          value={notes}
          onChange={e => onNotesChange(e.target.value)}
          rows={5}
          placeholder={t("research.overview.notesPlaceholder")}
          className={
            RESEARCH_FOCUS +
            " mt-2 w-full resize-y rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm text-stone-800 placeholder:text-stone-500 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85 dark:placeholder:text-white/60"
          }
        />
        <p className="mt-1.5 text-[11px] text-stone-600 dark:text-white/65">
          {t("research.overview.aggregateNote")}
        </p>
      </section>
    </ModulePageShell>
  )
}
