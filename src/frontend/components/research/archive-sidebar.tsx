"use client"

import {
  ArchiveConflict,
  hasResearchData,
  createArchive,
  deleteArchive,
  emptySnapshot,
  getArchive,
  listArchives,
  loadArchiveAutosave,
  moduleProgress,
  renameArchive,
  saveArchiveAutosave,
  saveSnapshotToArchive,
  summarizeArchive,
  type ResearchArchive,
  type ResearchSessionSnapshot,
  ARCHIVE_ACTIVE_KEY,
  ARCHIVE_COLLAPSE_KEY,
  ARCHIVE_STORAGE_KEY,
  ARCHIVE_IMPORTED
} from "@/lib/research-archive"
import type { ResearchModuleId } from "@/lib/research-modules"
import type { ResearchInputStore } from "@/lib/research-inputs"
import { cn } from "@/lib/utils"
import {
  IconArchive,
  IconArrowsMaximize,
  IconArrowsMinimize,
  IconSearch,
  IconX,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconDeviceFloppy,
  IconPlus,
  IconTrash,
  IconPencil
} from "@tabler/icons-react"
import { FC, useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { RESEARCH_FOCUS } from "./module-page-shell"

const AUTOSAVE_DEBOUNCE_MS = 1800
const ARCHIVE_ICON_BUTTON = cn(
  RESEARCH_FOCUS,
  "inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-stone-600 dark:text-stone-300 xl:size-8"
)

interface ArchiveSidebarProps {
  compact: boolean
  library?: boolean
  onLibraryChange?: (open: boolean) => void
  visible: boolean
  collapsed: boolean
  onCollapsedChange: (v: boolean) => void
  activeArchiveId: string | null
  inputStore?: ResearchInputStore
  onActiveArchiveChange: (id: string | null) => void
  captureSnapshot: () => ResearchSessionSnapshot
  applySnapshot: (snapshot: ResearchSessionSnapshot) => void
  activeModule: ResearchModuleId
  /** False until active archive is hydrated from localStorage */
  archiveReady: boolean
}

export const ArchiveSidebar: FC<ArchiveSidebarProps> = ({
  compact,
  library = false,
  onLibraryChange,
  visible,
  collapsed,
  onCollapsedChange,
  activeArchiveId,
  inputStore,
  onActiveArchiveChange,
  captureSnapshot,
  applySnapshot,
  activeModule,
  archiveReady
}) => {
  const { t, i18n } = useTranslation()
  const [archives, setArchives] = useState<ResearchArchive[]>([])
  const [query, setQuery] = useState("")
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState("")
  const renameButton = useRef<HTMLButtonElement>(null)
  const cancelRename = useRef(false)
  const newButton = useRef<HTMLButtonElement>(null)
  const collapseButton = useRef<HTMLButtonElement>(null)
  const [autosave, setAutosave] = useState(false)
  const [inputRevision, setInputRevision] = useState(0)
  useEffect(() => {
    if (autosave && activeArchiveId) {
      return inputStore?.subscribe(() => setInputRevision(n => n + 1))
    }
  }, [autosave, activeArchiveId, inputStore])
  const [autosaveHint, setAutosaveHint] = useState<"idle" | "saving" | "saved">(
    "idle"
  )
  /** Increment to cancel pending/in-flight autosaves */
  const autosaveGen = useRef(0)
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [storageError, setStorageError] = useState(false)
  const actionPending = useRef(false)
  const [resume, setResume] = useState(0)
  const version = useRef<{ id: string; updatedAt: string } | null>(null)
  const track = useCallback((archive: ResearchArchive) => {
    version.current = { id: archive.id, updatedAt: archive.updatedAt }
  }, [])
  const refresh = useCallback(() => {
    try {
      const list = listArchives()
      setArchives(list)
      setStorageError(false)
      return list
    } catch {
      setStorageError(true)
      return []
    }
  }, [])

  useEffect(() => {
    const list = refresh()
    const current = list.find(entry => entry.id === activeArchiveId)
    if (current && version.current?.id !== activeArchiveId) track(current)
    setAutosave(loadArchiveAutosave())
  }, [activeArchiveId, refresh, track])

  // Import adds a copy. Refresh the list without switching away from a live draft
  // or replacing the active archive's version used for conflict detection.
  useEffect(() => {
    const syncList = () => {
      refresh()
    }
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === ARCHIVE_STORAGE_KEY) refresh()
    }
    window.addEventListener(ARCHIVE_IMPORTED, syncList)
    window.addEventListener("storage", onStorage)
    return () => {
      window.removeEventListener(ARCHIVE_IMPORTED, syncList)
      window.removeEventListener("storage", onStorage)
    }
  }, [refresh])

  const pauseAutosave = useCallback(() => {
    autosaveGen.current += 1
    if (autosaveTimer.current) {
      clearTimeout(autosaveTimer.current)
      autosaveTimer.current = null
    }
    setAutosaveHint("idle")
  }, [])

  const persistAutosave = (enabled: boolean) => {
    setAutosave(enabled)
    saveArchiveAutosave(enabled)
    if (!enabled) pauseAutosave()
  }

  const reportError = useCallback(
    (error: unknown) => {
      if (error instanceof ArchiveConflict) {
        // Detach the local draft so the next manual save creates a separate copy.
        version.current = null
        onActiveArchiveChange(null)
        try {
          localStorage.removeItem(ARCHIVE_ACTIVE_KEY)
        } catch {
          /* Storage may be disabled. */
        }
        refresh()
        toast.error(t("research.archive.conflict"))
      } else {
        setStorageError(true)
        toast.error(t("research.archive.writeFailed"))
      }
    },
    [onActiveArchiveChange, refresh, t]
  )

  // Cancel both pending timers and saves still staging images in IndexedDB.
  useEffect(() => {
    if (!archiveReady || !autosave || !activeArchiveId) return
    const gen = ++autosaveGen.current
    const current = () => gen === autosaveGen.current
    setAutosaveHint("idle")
    autosaveTimer.current = setTimeout(async () => {
      if (!current() || actionPending.current) return
      setAutosaveHint("saving")
      try {
        const updated = await saveSnapshotToArchive(
          activeArchiveId,
          captureSnapshot(),
          activeModule,
          { expected: version.current?.updatedAt, current }
        )
        if (!current()) return
        if (!updated) throw new ArchiveConflict()
        track(updated)
        refresh()
        setAutosaveHint("saved")
        autosaveTimer.current = setTimeout(() => {
          if (current()) setAutosaveHint("idle")
        }, 1600)
      } catch (error) {
        if (current()) {
          setAutosaveHint("idle")
          reportError(error)
        }
      }
    }, AUTOSAVE_DEBOUNCE_MS)
    return () => {
      autosaveGen.current++
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current)
    }
  }, [
    archiveReady,
    autosave,
    activeArchiveId,
    inputRevision,
    captureSnapshot,
    activeModule,
    refresh,
    reportError,
    track,
    resume
  ])

  const persistCollapse = (v: boolean) => {
    if (v) {
      setQuery("")
      onLibraryChange?.(false)
    }
    if (compact && v)
      document.getElementById("research-archive-toggle")?.focus()
    onCollapsedChange(v)
    if (compact) return
    try {
      localStorage.setItem(ARCHIVE_COLLAPSE_KEY, v ? "1" : "0")
    } catch {
      /* ignore */
    }
  }

  const setActive = (id: string | null) => {
    onActiveArchiveChange(id)
    try {
      if (id) localStorage.setItem(ARCHIVE_ACTIVE_KEY, id)
      else localStorage.removeItem(ARCHIVE_ACTIVE_KEY)
    } catch {
      /* ignore */
    }
  }

  const runAction = async (action: () => Promise<void>) => {
    if (actionPending.current || !archiveReady) return
    actionPending.current = true
    pauseAutosave()
    try {
      await action()
    } catch (error) {
      reportError(error)
    } finally {
      actionPending.current = false
      if (autosave) setResume(n => n + 1)
    }
  }

  const saveCurrent = async (snapshot: ResearchSessionSnapshot) => {
    const saved = activeArchiveId
      ? await saveSnapshotToArchive(activeArchiveId, snapshot, activeModule, {
          expected: version.current?.updatedAt
        })
      : await createArchive({ snapshot, activeModule })
    if (!saved) throw new ArchiveConflict()
    track(saved)
    setActive(saved.id)
    refresh()
  }

  const announceSave = (message: string) => {
    // Stacked top toasts can cover the archive toggle on the compact rail.
    toast.success(message, {
      id: "research-archive-saved",
      position: compact ? "bottom-center" : "top-center"
    })
  }

  const handleNew = () =>
    runAction(async () => {
      const snap = captureSnapshot()
      const hasData = hasResearchData(snap)
      if (hasData) await saveCurrent(snap)
      const archive = await createArchive({ activeModule })
      setQuery("")
      track(archive)
      applySnapshot(emptySnapshot())
      refresh()
      setActive(archive.id)
      announceSave(
        t(
          hasData
            ? "research.archive.toastCreatedSaved"
            : "research.archive.toastCreated"
        )
      )
    })

  const handleSave = () =>
    runAction(async () => {
      await saveCurrent(captureSnapshot())
      announceSave(t("research.archive.toastSaved"))
    })

  const handleLoad = (id: string) => {
    if (editingId) return
    void runAction(async () => {
      const archive = getArchive(id)
      if (!archive) {
        toast.error(t("research.archive.toastMissing"))
        refresh()
        return
      }
      const snap = captureSnapshot()
      const prior = archives.find(item => item.id === activeArchiveId)
      // The overview is derived at capture time. Only its notes are authored.
      const authored = ({ overview, ...rest }: ResearchSessionSnapshot) =>
        JSON.stringify({ ...rest, notes: overview?.notes ?? "" })
      const dirty =
        hasResearchData(snap) &&
        (!prior || authored(prior.snapshot) !== authored(snap))
      if (dirty) {
        if (autosave && activeArchiveId && activeArchiveId !== id)
          await saveCurrent(snap)
        else if (!window.confirm(t("research.archive.confirmReplace"))) return
      }
      track(archive)
      applySnapshot(archive.snapshot)
      setActive(id)
      if (compact) persistCollapse(true)
      if (library) {
        setQuery("")
        onLibraryChange?.(false)
      }
      refresh()
      announceSave(
        t("research.archive.toastLoaded", {
          title: archive.title,
          interpolation: { escapeValue: false }
        })
      )
    })
  }

  const handleDelete = (id: string, trigger: HTMLButtonElement) => {
    if (!window.confirm(t("research.archive.confirmDelete"))) return
    void runAction(async () => {
      const expected = archives.find(a => a.id === id)?.updatedAt
      await deleteArchive(id, captureSnapshot().figures, expected)
      if (activeArchiveId === id) {
        version.current = null
        setActive(null)
      }
      if (editingId === id) setEditingId(null)
      // Keep keyboard navigation near the deleted row if focus is still here.
      if (trigger === document.activeElement) {
        const row = trigger.closest("li")
        const adjacent = row?.nextElementSibling ?? row?.previousElementSibling
        const target = adjacent?.querySelector("button") ?? newButton.current
        target?.focus()
      }
      refresh()
      announceSave(t("research.archive.toastDeleted"))
    })
  }

  const startRename = (archive: ResearchArchive) => {
    cancelRename.current = false
    setEditingId(archive.id)
    setEditTitle(archive.title)
  }

  const commitRename = () => {
    if (!editingId) return
    if (cancelRename.current) {
      setEditingId(null)
      return
    }
    void runAction(async () => {
      const archive = archives.find(a => a.id === editingId)
      const renamed = await renameArchive(
        editingId,
        editTitle.trim() || archive?.title || t("research.archive.title"),
        archive?.updatedAt
      )
      if (!renamed) throw new ArchiveConflict()
      if (renamed.id === activeArchiveId) track(renamed)
      // Keep the row and its keyboard focus visible after an in-place rename.
      if (
        query &&
        !renamed.title
          .toLocaleLowerCase()
          .includes(query.trim().toLocaleLowerCase())
      )
        setQuery("")
      setEditingId(null)
      refresh()
    })
  }

  const collapseLabel = t(
    collapsed ? "research.archive.expand" : "research.archive.collapse"
  )
  const autosaveStatus =
    autosave && activeArchiveId && autosaveHint !== "idle"
      ? t(
          autosaveHint === "saving"
            ? "research.archive.autosaveSaving"
            : "research.archive.autosaveSaved"
        )
      : ""

  const canSearch = (compact || library || archives.length >= 4) && !collapsed
  const filter = canSearch ? query.trim().toLocaleLowerCase() : ""
  const entries = filter
    ? archives.filter(entry => entry.title.toLocaleLowerCase().includes(filter))
    : archives
  const libraryLabel = t(
    library ? "research.ui.restoreNav" : "research.ui.fullLibrary"
  )
  const dateFormat = new Intl.DateTimeFormat(i18n.language, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  })
  return (
    <aside
      id="research-archives"
      hidden={!visible}
      aria-label={t("research.archive.title")}
      onKeyDown={event => {
        if (
          collapsed ||
          event.key !== "Escape" ||
          event.nativeEvent.isComposing
        )
          return
        event.preventDefault()
        event.stopPropagation()
        if (!compact) collapseButton.current?.focus()
        persistCollapse(true)
      }}
      className={cn(
        "archive-section flex min-h-0 flex-col overflow-hidden",
        compact ? "w-full flex-1" : collapsed ? "shrink-0" : "flex-1",
        !visible && "hidden"
      )}
    >
      <div
        className={cn(
          "archive-heading flex shrink-0 items-center",
          collapsed ? "justify-center" : "gap-1"
        )}
      >
        {!collapsed && (
          <>
            <IconArchive
              className="archive-icon"
              aria-hidden="true"
              size={17}
            />
            <span
              className="min-w-0 flex-1 text-sm font-semibold"
              title={t("research.archive.subtitle")}
            >
              {t("research.archive.title")}
            </span>
            {!compact && onLibraryChange && (
              <button
                type="button"
                title={libraryLabel}
                aria-label={libraryLabel}
                aria-pressed={library}
                onClick={() => {
                  setQuery("")
                  onLibraryChange(!library)
                }}
                className={ARCHIVE_ICON_BUTTON}
              >
                {library ? (
                  <IconArrowsMinimize size={16} />
                ) : (
                  <IconArrowsMaximize size={16} />
                )}
              </button>
            )}
          </>
        )}
        <button
          ref={collapseButton}
          type="button"
          title={collapseLabel}
          aria-label={collapseLabel}
          aria-expanded={!collapsed}
          aria-controls="research-archive-content"
          onClick={() => persistCollapse(!collapsed)}
          className={cn(
            ARCHIVE_ICON_BUTTON,
            "hover:bg-stone-100 hover:text-teal-700 dark:hover:bg-white/[0.06] dark:hover:text-teal-300",
            collapsed && "flex-col gap-3 py-2 xl:h-auto"
          )}
        >
          {collapsed ? (
            <>
              <IconArchive aria-hidden="true" size={19} />
              <IconChevronRight aria-hidden="true" size={14} />
            </>
          ) : compact ? (
            <IconX aria-hidden="true" size={18} />
          ) : (
            <IconChevronLeft aria-hidden="true" size={18} />
          )}
        </button>
      </div>

      <div
        id="research-archive-content"
        hidden={collapsed}
        className={cn(
          "min-h-0 flex-1 flex-col overflow-y-auto",
          collapsed ? "hidden" : "flex"
        )}
      >
        {storageError && (
          <p
            role="alert"
            className="mx-2 my-1 rounded-md bg-amber-500/10 p-2 text-xs text-amber-800 dark:text-amber-200"
          >
            {t("research.archive.storageError")}
          </p>
        )}
        <div className="archive-actions flex shrink-0 gap-2">
          <button
            ref={newButton}
            type="button"
            onClick={handleNew}
            className={cn(
              RESEARCH_FOCUS,
              "inline-flex min-h-10 flex-1 items-center justify-center gap-1 rounded-lg border border-stone-300 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-white/25 dark:text-stone-200 dark:hover:bg-white/[0.04] xl:min-h-8"
            )}
          >
            <IconPlus aria-hidden="true" size={15} />
            {t("research.archive.new")}
          </button>
          <button
            type="button"
            onClick={handleSave}
            className={cn(
              RESEARCH_FOCUS,
              "inline-flex min-h-10 flex-1 items-center justify-center gap-1 rounded-lg bg-stone-900 text-xs font-medium text-white dark:bg-teal-500 dark:text-stone-950 xl:min-h-8"
            )}
          >
            <IconDeviceFloppy aria-hidden="true" size={15} />
            {t("research.archive.save")}
          </button>
        </div>

        <div className="archive-auto flex shrink-0 items-center justify-between gap-2">
          <span className="min-w-0 flex-1">
            <label
              htmlFor="research-autosave"
              className="block cursor-pointer text-xs font-medium text-stone-800 dark:text-white/90"
            >
              {t("research.archive.autosave")}
            </label>
            <span
              id="research-autosave-hint"
              className="grid text-xs text-stone-600 dark:text-stone-300"
            >
              <span
                className={cn(
                  "col-start-1 row-start-1",
                  autosaveStatus && "invisible"
                )}
              >
                {!autosave
                  ? t("research.archive.autosaveOff")
                  : !activeArchiveId
                    ? t("research.archive.autosaveNeedActive")
                    : t("research.archive.autosaveOn")}
              </span>
              <span
                role="status"
                aria-atomic="true"
                className="col-start-1 row-start-1"
              >
                {autosaveStatus}
              </span>
            </span>
          </span>
          <button
            id="research-autosave"
            type="button"
            role="switch"
            aria-checked={autosave}
            aria-describedby="research-autosave-hint"
            onClick={() => persistAutosave(!autosave)}
            className={cn(
              RESEARCH_FOCUS,
              "inline-flex size-11 shrink-0 items-center justify-center rounded-lg"
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "block h-6 w-11 rounded-full p-0.5 transition-colors motion-reduce:transition-none",
                autosave ? "bg-teal-700 dark:bg-teal-600" : "bg-stone-500"
              )}
            >
              <span
                className={cn(
                  "block size-5 rounded-full bg-white shadow-sm transition-transform motion-reduce:transition-none",
                  autosave && "translate-x-5"
                )}
              />
            </span>
          </button>
        </div>

        {canSearch && archives.length > 0 && (
          <div className="archive-search">
            <IconSearch size={16} aria-hidden="true" />
            <input
              type="search"
              aria-label={t("research.ui.searchArchive")}
              placeholder={t("research.ui.searchArchive")}
              value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Escape" && query && !e.nativeEvent.isComposing) {
                  e.stopPropagation()
                  e.preventDefault()
                  setQuery("")
                }
              }}
            />
          </div>
        )}
        <div className="archive-list min-h-24 flex-1 scroll-py-2 overflow-y-auto">
          {entries.length === 0 ? (
            <div className="archive-empty">
              <IconArchive size={23} aria-hidden="true" stroke={1.5} />
              <p>
                {t(
                  archives.length
                    ? "research.ui.noMatch"
                    : "research.archive.empty"
                )}
              </p>
              {archives.length > 0 && (
                <button
                  type="button"
                  className="underline"
                  onClick={() => setQuery("")}
                >
                  {t("research.ui.clearSearch")}
                </button>
              )}
            </div>
          ) : (
            <ul className="space-y-2">
              {entries.map(archive => {
                const active = archive.id === activeArchiveId
                const progress = summarizeArchive(archive)
                const dots = moduleProgress(archive.snapshot)
                const savedModules = dots
                  .filter(dot => dot.ready)
                  .map(dot => t(`research.modules.${dot.id}.label`))
                  .join(", ")
                const renameLabel = `${t("research.archive.rename")} · ${archive.title}`
                return (
                  <li
                    key={archive.id}
                    className={cn(
                      "rounded-xl border p-2 transition",
                      active
                        ? "border-teal-600/35 bg-teal-700/[0.07] dark:border-teal-400/30 dark:bg-teal-400/10"
                        : "dark:hover:border-white/12 border-stone-200/80 bg-white hover:border-stone-300 dark:border-white/[0.06] dark:bg-white/[0.02]"
                    )}
                  >
                    {editingId === archive.id ? (
                      <input
                        autoFocus
                        aria-label={renameLabel}
                        value={editTitle}
                        onChange={e => setEditTitle(e.target.value)}
                        onBlur={commitRename}
                        onKeyDown={e => {
                          if (
                            e.nativeEvent.isComposing ||
                            (e.key !== "Enter" && e.key !== "Escape")
                          )
                            return
                          e.preventDefault()
                          e.stopPropagation()
                          // Use the same blur path for keyboard and pointer edits.
                          cancelRename.current = e.key === "Escape"
                          renameButton.current?.focus()
                        }}
                        className={cn(
                          RESEARCH_FOCUS,
                          "mb-1.5 w-full rounded-lg border border-stone-400 bg-[#fafaf8] px-2 py-1.5 text-sm text-stone-900 dark:border-white/40 dark:bg-black/20 dark:text-white/90"
                        )}
                      />
                    ) : (
                      <button
                        type="button"
                        aria-current={active ? "true" : undefined}
                        onClick={() => handleLoad(archive.id)}
                        className={cn(
                          RESEARCH_FOCUS,
                          "w-full cursor-pointer rounded-md text-left"
                        )}
                      >
                        <span className="flex items-center gap-1.5 text-sm font-medium text-stone-800 dark:text-white/90">
                          <span className="truncate" title={archive.title}>
                            {archive.title}
                          </span>
                          {active && (
                            <IconCheck
                              aria-hidden="true"
                              size={16}
                              className="shrink-0 text-teal-800 dark:text-teal-300"
                            />
                          )}
                        </span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-stone-600 dark:text-stone-300">
                          <span>
                            <span className="sr-only">
                              {t("research.archive.hasData")}{" "}
                            </span>
                            {progress}
                            {savedModules && (
                              <span className="sr-only"> {savedModules}</span>
                            )}
                          </span>
                          <span aria-hidden="true">·</span>
                          <time dateTime={archive.updatedAt}>
                            {Number.isFinite(Date.parse(archive.updatedAt)) &&
                              dateFormat.format(new Date(archive.updatedAt))}
                          </time>
                        </span>
                        <span
                          aria-hidden="true"
                          className="archive-progress mt-1.5 flex gap-1"
                        >
                          {dots.map(d => (
                            <span
                              key={d.id}
                              title={t(`research.modules.${d.id}.label`)}
                              className={cn(
                                "inline-block size-2 rounded-full",
                                d.ready
                                  ? "bg-teal-700 dark:bg-teal-300"
                                  : "border border-stone-500 dark:border-stone-400"
                              )}
                            />
                          ))}
                        </span>
                      </button>
                    )}
                    <div className="archive-row-actions mt-1.5 flex items-center justify-end gap-1">
                      <button
                        ref={
                          editingId === archive.id ? renameButton : undefined
                        }
                        type="button"
                        aria-label={renameLabel}
                        title={t("research.archive.rename")}
                        onClick={() => startRename(archive)}
                        className={cn(
                          ARCHIVE_ICON_BUTTON,
                          "hover:bg-stone-100 hover:text-stone-800 dark:hover:bg-white/10 dark:hover:text-white"
                        )}
                      >
                        <IconPencil aria-hidden="true" size={16} />
                      </button>
                      <button
                        type="button"
                        aria-label={`${t("research.archive.delete")} · ${archive.title}`}
                        title={t("research.archive.delete")}
                        onClick={event =>
                          handleDelete(archive.id, event.currentTarget)
                        }
                        className={cn(
                          ARCHIVE_ICON_BUTTON,
                          "hover:bg-rose-500/10 hover:text-rose-700 dark:hover:text-rose-300"
                        )}
                      >
                        <IconTrash aria-hidden="true" size={16} />
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </aside>
  )
}
