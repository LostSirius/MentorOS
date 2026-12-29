/**
 * Session archive: persist an entire research conversation
 * (all module payloads) to localStorage.
 * AI figure images use IndexedDB refs (idb:figure-img:…) — not data URLs.
 */

import type { LiteratureReviewResult } from "@/lib/research-contracts"
import {
  hasResearchInputs,
  researchInputsShape,
  type ResearchInputs
} from "@/lib/research-inputs"
import { hasConfirmedPolish } from "@/lib/research-handoff"
import type { ExperimentRecord } from "@/lib/experiment-types"
import {
  collectFigureImageKeys,
  deleteFigureImages,
  isFigureImageIdbRef,
  mimeFromDataUrl,
  putFigureImageFromDataUrl,
  toFigureImageIdbRef
} from "@/lib/figure-image-store"
import type { FigureSession } from "@/lib/figure-types"
import type { IdeaCandidate, IdeaCard } from "@/lib/idea-types"
import type { OverviewState } from "@/lib/overview-types"
import { RESEARCH_MODULES, type ResearchModuleId } from "@/lib/research-modules"
import type { ReviewSession } from "@/lib/review-types"
import type { WritingSession } from "@/lib/writing-types"
import { migrateMentorOsStorageKeys } from "@/lib/migrate-storage-keys"

export const ARCHIVE_IMPORTED = "mentoros:archive-imported"
export const ARCHIVE_STORAGE_KEY = "mentoros-archives-v1"
export const ARCHIVE_COLLAPSE_KEY = "mentoros-archive-collapsed"
export const ARCHIVE_ACTIVE_KEY = "mentoros-archive-active-id"
export const ARCHIVE_AUTOSAVE_KEY = "mentoros-archive-autosave"

const ARCHIVE_KEY_MIGRATIONS: Array<[string, string]> = [
  ["scholar-canvas-archives-v1", ARCHIVE_STORAGE_KEY],
  ["scholar-canvas-archive-collapsed", ARCHIVE_COLLAPSE_KEY],
  ["scholar-canvas-archive-active-id", ARCHIVE_ACTIVE_KEY],
  ["scholar-canvas-archive-autosave", ARCHIVE_AUTOSAVE_KEY]
]

function ensureArchiveKeysMigrated() {
  migrateMentorOsStorageKeys(ARCHIVE_KEY_MIGRATIONS)
}

/** Call before reading archive keys outside listArchives / loadArchiveAutosave. */
export function ensureResearchArchiveStorageMigrated() {
  if (typeof window === "undefined") return
  ensureArchiveKeysMigrated()
}

export function loadArchiveAutosave(): boolean {
  if (typeof window === "undefined") return false
  try {
    ensureArchiveKeysMigrated()
    return localStorage.getItem(ARCHIVE_AUTOSAVE_KEY) === "1"
  } catch {
    return false
  }
}

export function saveArchiveAutosave(enabled: boolean): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(ARCHIVE_AUTOSAVE_KEY, enabled ? "1" : "0")
  } catch {
    /* ignore */
  }
}

export type ResearchSessionSnapshot = {
  /** In-progress text and controls. Omitted in earlier v1 archives. */
  inputs?: ResearchInputs
  literatureReview: LiteratureReviewResult | null
  ideaCandidates: IdeaCandidate[]
  ideaCard: IdeaCard | null
  experimentRecord: ExperimentRecord | null
  writing: WritingSession | null
  figures: FigureSession | null
  review: ReviewSession | null
  /** Aggregated Material Passport; rebuilt on save from live modules. */
  overview: OverviewState | null
}

export type ResearchArchive = {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  activeModule?: ResearchModuleId
  snapshot: ResearchSessionSnapshot
}

export function emptySnapshot(): ResearchSessionSnapshot {
  return {
    literatureReview: null,
    ideaCandidates: [],
    ideaCard: null,
    experimentRecord: null,
    writing: null,
    figures: null,
    review: null,
    overview: null
  }
}

export class ArchiveConflict extends Error {}

export function hasResearchData(snapshot: ResearchSessionSnapshot): boolean {
  return Boolean(
    hasResearchInputs(snapshot.inputs) ||
    snapshot.overview?.notes?.trim() ||
    snapshot.literatureReview ||
    snapshot.ideaCard ||
    snapshot.ideaCandidates?.length ||
    snapshot.experimentRecord ||
    snapshot.writing?.current ||
    snapshot.writing?.history?.length ||
    snapshot.writing?.comments?.length ||
    snapshot.figures?.figures?.length ||
    snapshot.review?.current ||
    snapshot.review?.history?.length
  )
}

export function listArchives(): ResearchArchive[] {
  if (typeof window === "undefined") return []
  ensureArchiveKeysMigrated()
  const raw = localStorage.getItem(ARCHIVE_STORAGE_KEY)
  if (raw === null) return []
  const invalid = new Error(
    "Cannot read existing research archives. Keep the original data."
  )
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw invalid
  }
  // Returning [] for a damaged store would let the next save erase every
  // session. Allow old snapshots to omit modules added in later versions.
  if (!Array.isArray(parsed)) throw invalid
  const ids = new Set<string>()
  for (const item of parsed) {
    const snap = item?.snapshot
    if (
      typeof item?.id !== "string" ||
      !item.id ||
      ids.has(item.id) ||
      typeof item.title !== "string" ||
      typeof item.updatedAt !== "string" ||
      !snap ||
      typeof snap !== "object" ||
      Array.isArray(snap) ||
      (snap.inputs !== undefined &&
        !researchInputsShape.safeParse(snap.inputs).success) ||
      (snap.ideaCandidates != null && !Array.isArray(snap.ideaCandidates)) ||
      (snap.figures != null && !Array.isArray(snap.figures.figures)) ||
      (snap.writing?.history != null && !Array.isArray(snap.writing.history)) ||
      (snap.review?.history != null && !Array.isArray(snap.review.history))
    )
      throw invalid
    ids.add(item.id)
  }
  return parsed
}

function writeArchives(list: ResearchArchive[]) {
  // localStorage.setItem preserves the old value if quota is exceeded.
  // Never retry by silently stripping an existing archive's image data.
  localStorage.setItem(ARCHIVE_STORAGE_KEY, JSON.stringify(list))
}

async function releaseUnusedImages(
  before: FigureSession | null,
  list: ResearchArchive[],
  live?: FigureSession | null
) {
  const previous = collectFigureImageKeys(before)
  if (!previous.length) return
  const retained = new Set([
    ...list.flatMap(archive =>
      collectFigureImageKeys(archive.snapshot.figures)
    ),
    ...collectFigureImageKeys(live)
  ])
  const unused = previous.filter(key => !retained.has(key))
  if (unused.length) {
    try {
      await deleteFigureImages(unused)
    } catch {
      // A missed cleanup is recoverable. The new archive is already durable.
    }
  }
}

/**
 * Move bulky data: image URLs into IndexedDB; keep http(s) and idb: refs as-is.
 */
export async function persistFiguresForStorage(
  session: FigureSession | null
): Promise<FigureSession | null> {
  if (!session) return null
  const figures = await Promise.all(
    session.figures.map(async fig => {
      const url = fig.imageUrl || ""
      if (!url.startsWith("data:")) return fig
      try {
        const key = await putFigureImageFromDataUrl(url, fig.imageMime)
        return {
          ...fig,
          imageUrl: toFigureImageIdbRef(key),
          imageMime: fig.imageMime || mimeFromDataUrl(url)
        }
      } catch {
        // A small inline image can still fit in localStorage if IndexedDB is
        // unavailable. A quota error leaves the previous archive untouched.
        return fig
      }
    })
  )
  return { ...session, figures }
}

export async function persistSnapshotForStorage(
  snapshot: ResearchSessionSnapshot
): Promise<ResearchSessionSnapshot> {
  return {
    ...snapshot,
    figures: await persistFiguresForStorage(snapshot.figures)
  }
}

export function getArchive(id: string): ResearchArchive | null {
  return listArchives().find(a => a.id === id) || null
}

export async function createArchive(partial?: {
  title?: string
  snapshot?: ResearchSessionSnapshot
  activeModule?: ResearchModuleId
}): Promise<ResearchArchive> {
  listArchives() // Check for a damaged store before staging any images.
  const now = new Date().toISOString()
  const snapshot = await persistSnapshotForStorage(
    partial?.snapshot || emptySnapshot()
  )
  // Other archives may have been saved while the images were being staged.
  const existing = listArchives()
  const archive: ResearchArchive = {
    id: `arc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    title: partial?.title?.trim() || defaultTitle(existing, now),
    createdAt: now,
    updatedAt: now,
    activeModule: partial?.activeModule,
    snapshot
  }
  writeArchives([archive, ...existing])
  return archive
}

type WriteGuard = {
  expected?: string
  current?: () => boolean
}

export async function updateArchive(
  id: string,
  patch: Partial<Pick<ResearchArchive, "title" | "activeModule" | "snapshot">>,
  guard: WriteGuard = {}
): Promise<ResearchArchive | null> {
  const before = getArchive(id)
  if (!before) return null
  if (guard.expected !== undefined && guard.expected !== before.updatedAt)
    throw new ArchiveConflict()

  const snapshot = patch.snapshot
    ? await persistSnapshotForStorage(patch.snapshot)
    : before.snapshot
  // Saving a figure yields to IndexedDB. Merge unrelated archives created in
  // the meantime, never resurrect a deleted archive or overwrite a newer one.
  if (guard.current && !guard.current()) return null
  const list = listArchives()
  const idx = list.findIndex(a => a.id === id)
  if (idx < 0) return null
  const prev = list[idx]
  if (prev.updatedAt !== before.updatedAt) throw new ArchiveConflict()
  const time = Math.max(Date.now(), (Date.parse(prev.updatedAt) || 0) + 1)
  const next: ResearchArchive = {
    ...prev,
    ...patch,
    title: patch.title?.trim() || prev.title,
    snapshot,
    updatedAt: new Date(time).toISOString()
  }
  list[idx] = next
  writeArchives(list)
  void releaseUnusedImages(prev.snapshot.figures, list)
  return next
}

export async function deleteArchive(
  id: string,
  live?: FigureSession | null,
  expected?: string
): Promise<void> {
  const list = listArchives()
  const archive = list.find(item => item.id === id)
  if (!archive) return
  if (expected !== undefined && archive.updatedAt !== expected)
    throw new ArchiveConflict()
  const remaining = list.filter(a => a.id !== id)
  writeArchives(remaining)
  if (localStorage.getItem(ARCHIVE_ACTIVE_KEY) === id) {
    localStorage.removeItem(ARCHIVE_ACTIVE_KEY)
  }
  await releaseUnusedImages(archive.snapshot.figures, remaining, live)
}

export async function renameArchive(
  id: string,
  title: string,
  expected?: string
): Promise<ResearchArchive | null> {
  return updateArchive(id, { title }, { expected })
}

export async function saveSnapshotToArchive(
  id: string,
  snapshot: ResearchSessionSnapshot,
  activeModule?: ResearchModuleId,
  guard?: WriteGuard
): Promise<ResearchArchive | null> {
  return updateArchive(id, { snapshot, activeModule }, guard)
}

/**
 * After image gen: store data URL in IndexedDB and return an idb: ref for session state.
 * Keeps http(s) / existing idb: refs unchanged.
 */
export async function persistSessionFigureImage(
  imageUrl: string | undefined,
  imageMime?: string
): Promise<{ imageUrl?: string; imageMime?: string }> {
  if (!imageUrl) return { imageUrl, imageMime }

  if (isFigureImageIdbRef(imageUrl) || !imageUrl.startsWith("data:")) {
    return { imageUrl, imageMime }
  }

  // The previous image can still belong to an archive or another tab.
  // Reclaim it only after the archive transaction has committed.
  try {
    const key = await putFigureImageFromDataUrl(imageUrl, imageMime)
    return {
      imageUrl: toFigureImageIdbRef(key),
      imageMime: imageMime || mimeFromDataUrl(imageUrl)
    }
  } catch {
    // Keep data URL in-memory; archive save will retry IDB
    return { imageUrl, imageMime }
  }
}

function defaultTitle(archives: ResearchArchive[], createdAt: string): string {
  const zh =
    typeof document !== "undefined" &&
    /^zh\b/i.test(document.documentElement.lang)
  const stamp = new Date(createdAt).toLocaleString(zh ? "zh-CN" : "en", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  })
  const base = `${zh ? "研究会话" : "Session"} ${stamp}`
  const titles = new Set(archives.map(archive => archive.title))
  let title = base
  for (let i = 2; titles.has(title); i++) {
    title = `${base} (${i})`
  }
  return title
}

/** Archive dots locate saved artifacts. See Overview for actual readiness. */
export function moduleProgress(snapshot: ResearchSessionSnapshot): {
  id: ResearchModuleId
  ready: boolean
}[] {
  const writingReady = Boolean(
    snapshot.writing?.current ||
    snapshot.writing?.history?.length ||
    snapshot.writing?.comments?.length
  )
  const readyById: Record<ResearchModuleId, boolean> = {
    overview: Boolean(
      snapshot.overview?.notes?.trim() ||
      (snapshot.overview &&
        Array.isArray(snapshot.overview.passport) &&
        snapshot.overview.passport.length > 0)
    ),
    literature: Boolean(snapshot.literatureReview),
    idea: Boolean(snapshot.ideaCard || snapshot.ideaCandidates?.length),
    experiment: Boolean(snapshot.experimentRecord),
    writing: writingReady,
    figures: Boolean(snapshot.figures?.figures?.length),
    review: Boolean(
      snapshot.review?.current || snapshot.review?.history?.length
    ),
    polish: hasConfirmedPolish(snapshot.writing?.current)
  }
  // Match left-nav order in RESEARCH_MODULES
  return RESEARCH_MODULES.map(m => ({
    id: m.id,
    ready: readyById[m.id]
  }))
}

export function summarizeArchive(archive: ResearchArchive): string {
  const mods = moduleProgress(archive.snapshot)
  const ready = mods.filter(m => m.ready).length
  return `${ready}/${mods.length}`
}
