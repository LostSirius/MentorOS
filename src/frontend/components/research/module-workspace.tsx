"use client"

import { CopilotContext } from "@/context/copilot-context"
import {
  ARCHIVE_ACTIVE_KEY,
  ARCHIVE_COLLAPSE_KEY,
  ensureResearchArchiveStorageMigrated,
  getArchive,
  type ResearchSessionSnapshot
} from "@/lib/research-archive"
import {
  DEFAULT_RESEARCH_MODULE,
  ResearchModuleId
} from "@/lib/research-modules"
import { buildOverviewState } from "@/lib/overview-types"
import { emptyWritingSession } from "@/lib/writing-types"
import { useTranslation } from "react-i18next"
import { flushWritingProseForSnapshot } from "@/lib/writing-prose-flush"
import { cn } from "@/lib/utils"
import {
  FC,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useState
} from "react"
import { useCompactViewport } from "@/lib/hooks/use-compact-viewport"
import { ArchiveSidebar } from "./archive-sidebar"
import { ExperimentResearchPage } from "./experiment-research-page"
import { FiguresResearchPage } from "./figures-research-page"
import { IdeaResearchPage } from "./idea-research-page"
import { LiteratureResearchPage } from "./literature-research-page"
import { ModuleNav } from "./module-nav"
import { OverviewResearchPage } from "./overview-research-page"
import { PolishResearchPage } from "./polish-research-page"
import { ReviewResearchPage } from "./review-research-page"
import { WritingResearchPage } from "./writing-research-page"

export const ModuleWorkspace: FC = () => {
  const [active, setActive] = useState<ResearchModuleId>(
    DEFAULT_RESEARCH_MODULE
  )
  const [archiveCollapsed, setArchiveCollapsed] = useState(false)
  const compact = useCompactViewport()
  const [mobileArchive, setMobileArchive] = useState(false)
  const archiveOpen = compact && mobileArchive
  const [activeArchiveId, setActiveArchiveId] = useState<string | null>(null)
  /** False until LS hydrate finishes — blocks autosave from wiping archives */
  const [archiveReady, setArchiveReady] = useState(false)
  /** Keep-alive visited modules (except mutual writing/polish — only one hook at a time). */
  const [mounted, setMounted] = useState<Set<ResearchModuleId>>(
    () => new Set([DEFAULT_RESEARCH_MODULE])
  )
  const { i18n } = useTranslation()
  const locale = i18n.language?.startsWith("zh") ? "zh" : "en"
  const {
    literatureReview,
    ideaCandidates,
    ideaCard,
    experimentRecord,
    writingSession,
    figureSession,
    reviewSession,
    overviewNotes,
    setOverviewNotes,
    researchEpoch,
    researchInputs,
    replaceResearchSession: applySnapshot
  } = useContext(CopilotContext)

  const selectModule = useCallback((id: ResearchModuleId) => {
    setMobileArchive(false)
    startTransition(() => {
      setMounted(prev => {
        const next = new Set(prev)
        next.add(id)
        // Writing and Polish both own useWritingWorkspace — never keep both alive.
        if (id === "writing") next.delete("polish")
        if (id === "polish") next.delete("writing")
        return next
      })
      setActive(id)
    })
  }, [])

  const captureSnapshot = useCallback((): ResearchSessionSnapshot => {
    const flushed = flushWritingProseForSnapshot()
    const writingForSnap =
      flushed != null
        ? {
            ...(writingSession || emptyWritingSession()),
            current: flushed
          }
        : writingSession

    const inputs = researchInputs?.snapshot()
    const overview = buildOverviewState({
      inputs,
      literatureReview,
      ideaCard,
      ideaCandidatesCount: ideaCandidates?.length || 0,
      experimentRecord,
      writingSession: writingForSnap,
      figureSession,
      reviewSession,
      locale,
      notes: overviewNotes
    })
    return {
      ...(inputs && Object.keys(inputs).length ? { inputs } : {}),
      literatureReview,
      ideaCandidates,
      ideaCard,
      experimentRecord,
      writing: writingForSnap,
      figures: figureSession,
      review: reviewSession,
      overview
    }
  }, [
    literatureReview,
    ideaCandidates,
    ideaCard,
    experimentRecord,
    writingSession,
    figureSession,
    reviewSession,
    researchInputs,
    locale,
    overviewNotes
  ])

  // Restore collapse + hydrate active archive before enabling autosave
  useEffect(() => {
    try {
      ensureResearchArchiveStorageMigrated()
      setArchiveCollapsed(localStorage.getItem(ARCHIVE_COLLAPSE_KEY) === "1")
      const id = localStorage.getItem(ARCHIVE_ACTIVE_KEY)
      if (id) {
        const archive = getArchive(id)
        if (archive) {
          applySnapshot(archive.snapshot)
          setActiveArchiveId(id)
          if (archive.activeModule) selectModule(archive.activeModule)
        } else {
          localStorage.removeItem(ARCHIVE_ACTIVE_KEY)
          setActiveArchiveId(null)
        }
      }
    } catch {
      /* ignore */
    } finally {
      setArchiveReady(true)
    }
  }, [applySnapshot, selectModule])

  const show = (id: ResearchModuleId) => (active === id ? "block" : "hidden")

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden xl:flex-row">
      <ModuleNav
        active={active}
        onSelect={selectModule}
        archiveOpen={archiveOpen}
        onToggleArchive={() => setMobileArchive(v => !v)}
      />

      <ArchiveSidebar
        compact={compact}
        visible={!compact || archiveOpen}
        collapsed={!compact && archiveCollapsed}
        onCollapsedChange={
          compact ? () => setMobileArchive(false) : setArchiveCollapsed
        }
        activeArchiveId={activeArchiveId}
        inputStore={researchInputs}
        onActiveArchiveChange={setActiveArchiveId}
        captureSnapshot={captureSnapshot}
        applySnapshot={applySnapshot}
        activeModule={active}
        archiveReady={archiveReady}
      />

      <div
        key={researchEpoch}
        className={cn(
          "relative min-h-0 min-w-0 flex-1 overflow-hidden",
          archiveOpen && "hidden"
        )}
      >
        {mounted.has("overview") ? (
          <div className={cn("h-full", show("overview"))}>
            <OverviewResearchPage
              onNavigate={selectModule}
              notes={overviewNotes}
              onNotesChange={setOverviewNotes}
            />
          </div>
        ) : null}
        {mounted.has("literature") ? (
          <div className={cn("h-full", show("literature"))}>
            <LiteratureResearchPage />
          </div>
        ) : null}
        {mounted.has("idea") ? (
          <div className={cn("h-full", show("idea"))}>
            <IdeaResearchPage />
          </div>
        ) : null}
        {mounted.has("experiment") ? (
          <div className={cn("h-full", show("experiment"))}>
            <ExperimentResearchPage />
          </div>
        ) : null}
        {mounted.has("writing") ? (
          <div className={cn("h-full", show("writing"))}>
            <WritingResearchPage />
          </div>
        ) : null}
        {mounted.has("figures") ? (
          <div className={cn("h-full", show("figures"))}>
            <FiguresResearchPage />
          </div>
        ) : null}
        {mounted.has("review") ? (
          <div className={cn("h-full", show("review"))}>
            <ReviewResearchPage />
          </div>
        ) : null}
        {mounted.has("polish") ? (
          <div className={cn("h-full", show("polish"))}>
            <PolishResearchPage />
          </div>
        ) : null}
      </div>
    </div>
  )
}
