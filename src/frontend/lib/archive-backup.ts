import { z } from "zod"
import { convertBlobToBase64 } from "./blob-to-b64"
import {
  deleteFigureImages,
  figureImageIdbKey,
  getFigureImageRecord,
  mimeFromDataUrl,
  putFigureImageFromDataUrl,
  toFigureImageIdbRef
} from "./figure-image-store"
import {
  createArchive,
  emptySnapshot,
  getArchive,
  listArchives,
  type ResearchSessionSnapshot
} from "./research-archive"
import { RESEARCH_MODULES, type ResearchModuleId } from "./research-modules"

export const BACKUP_LIMIT = 128 * 1024 * 1024
export class MissingArchiveImage extends Error {}
export class OversizeBackup extends Error {}

const format = "mentoros-research-archive"
const text = z.string()
const rows = z.array(z.record(z.unknown()))
const draft = z.object({ content: text }).passthrough()
const review = z.object({ perspectives: rows, checklist: rows }).passthrough()

// Check the containers consumed when opening an archive. Preserve module-specific
// details, including citations, revisions and provenance, without transforming them.
const snapshotShape = z
  .object({
    literatureReview: z
      .object({
        topic: text,
        papers: rows,
        review: z.object({
          abstract: text,
          sections: rows,
          gaps: z.array(text),
          futureDirections: z.array(text)
        })
      })
      .nullable(),
    ideaCandidates: rows,
    ideaCard: z
      .object({
        title: text,
        researchQuestions: rows,
        hypotheses: z.array(text),
        gates: rows
      })
      .nullable(),
    experimentRecord: z
      .object({
        hypotheses: z.array(text),
        baselines: rows,
        metrics: z.array(text),
        gates: rows
      })
      .nullable(),
    writing: z
      .object({
        current: draft.nullable(),
        history: z.array(z.object({ bundle: draft })),
        comments: rows
      })
      .nullable(),
    figures: z
      .object({
        version: z.literal(1),
        activeId: text.nullable(),
        figures: z.array(
          z.object({
            id: text.min(1),
            claim: text,
            layoutNotes: text,
            qc: z.record(z.boolean()),
            gates: rows,
            imageUrl: text.optional(),
            imageMime: text.optional()
          })
        )
      })
      .nullable(),
    review: z
      .object({ current: review.nullable(), history: z.array(review) })
      .nullable(),
    overview: z
      .object({
        notes: text.optional(),
        passport: rows.optional(),
        scores: rows.optional(),
        gaps: rows.optional(),
        nextActions: rows.optional()
      })
      .nullable()
  })
  .strict()

const envelope = z
  .object({
    format: z.literal(format),
    version: z.literal(1),
    title: text.trim().min(1),
    savedAt: text.datetime({ offset: true }),
    activeModule: z
      .custom<ResearchModuleId>(id =>
        RESEARCH_MODULES.some(module => module.id === id)
      )
      .optional(),
    snapshot: z.custom<ResearchSessionSnapshot>(
      s => snapshotShape.safeParse(s).success
    )
  })
  .strict()

export type ArchiveBackup = z.infer<typeof envelope>

function checkImages(backup: ArchiveBackup) {
  for (const figure of backup.snapshot.figures?.figures ?? []) {
    const url = figure.imageUrl
    if (!url) continue
    if (/^https?:\/\//i.test(url)) {
      new URL(url)
      continue
    }
    // A backup cannot refer to another browser's object URLs or database keys.
    if (
      !/^data:image\/(png|jpeg|webp|gif|avif);base64,[A-Za-z0-9+/]+={0,2}$/.test(
        url
      )
    )
      throw new MissingArchiveImage()
    if (!atob(url.slice(url.indexOf(",") + 1)).length)
      throw new MissingArchiveImage()
  }
}

export function parseArchiveBackup(raw: string): ArchiveBackup {
  const backup = envelope.parse(JSON.parse(raw.replace(/^\uFEFF/, "")))
  checkImages(backup)
  return backup
}

export async function exportArchiveBackup(id: string): Promise<Blob> {
  const archive = getArchive(id)
  if (!archive) throw new Error("Archive no longer exists")
  // getArchive returns a fresh JSON value. Never enumerate unrelated site data.
  const snapshot = emptySnapshot()
  for (const field of Object.keys(
    snapshot
  ) as (keyof ResearchSessionSnapshot)[]) {
    if (field in archive.snapshot)
      Object.assign(snapshot, { [field]: archive.snapshot[field] })
  }
  for (const figure of snapshot.figures?.figures ?? []) {
    const key = figureImageIdbKey(figure.imageUrl)
    if (!key) continue
    const record = await getFigureImageRecord(key)
    if (!record?.blob?.size) throw new MissingArchiveImage()
    figure.imageUrl = await convertBlobToBase64(record.blob)
  }
  const backup = envelope.parse({
    format,
    version: 1,
    title: archive.title,
    savedAt: archive.updatedAt,
    activeModule: archive.activeModule,
    snapshot
  })
  checkImages(backup)
  const blob = new Blob([JSON.stringify(backup)], { type: "application/json" })
  if (blob.size > BACKUP_LIMIT) throw new OversizeBackup()
  return blob
}

export async function restoreArchiveCopy(backup: ArchiveBackup, title: string) {
  // Check storage before staging images. No ID or browser image key from the
  // input is reused. createArchive reads the latest list again before writing.
  listArchives()
  const verified = envelope.parse(backup)
  checkImages(verified)
  const snapshot = { ...verified.snapshot }
  const staged: string[] = []
  try {
    if (snapshot.figures) {
      const figures = []
      for (const original of snapshot.figures.figures) {
        if (!original.imageUrl?.startsWith("data:")) {
          figures.push(original)
          continue
        }
        const imageMime = mimeFromDataUrl(original.imageUrl)
        const key = await putFigureImageFromDataUrl(
          original.imageUrl,
          imageMime
        )
        staged.push(key)
        figures.push({
          ...original,
          imageUrl: toFigureImageIdbRef(key),
          imageMime
        })
      }
      snapshot.figures = { ...snapshot.figures, figures }
    }
    return await createArchive({
      title,
      snapshot,
      activeModule: verified.activeModule
    })
  } catch (error) {
    // A failed import must not delete images referenced by a previous archive.
    if (staged.length) await deleteFigureImages(staged).catch(() => undefined)
    throw error
  }
}
