import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import {
  MissingArchiveImage,
  exportArchiveBackup,
  parseArchiveBackup,
  restoreArchiveCopy
} from "@/lib/archive-backup"
import { emptyExperiment } from "@/lib/experiment-types"
import {
  deleteFigureImages,
  getFigureImageRecord,
  putFigureImageFromDataUrl,
  toFigureImageIdbRef
} from "@/lib/figure-image-store"
import { emptyFigureSpec } from "@/lib/figure-types"
import { buildOverviewState } from "@/lib/overview-types"
import {
  ARCHIVE_ACTIVE_KEY,
  ARCHIVE_STORAGE_KEY,
  createArchive,
  emptySnapshot,
  getArchive,
  listArchives
} from "@/lib/research-archive"
import study from "../fixtures/research-study.json"

jest.mock("@/lib/figure-image-store", () => ({
  ...jest.requireActual("@/lib/figure-image-store"),
  getFigureImageRecord: jest.fn(),
  putFigureImageFromDataUrl: jest.fn(),
  deleteFigureImages: jest.fn()
}))

const local = toFigureImageIdbRef("original")
const source = "data:image/png;base64,dGVzdA=="
const remote = "https://example.org/plot.png"
const read = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = reject
    reader.onload = () => resolve(String(reader.result))
    reader.readAsText(file)
  })

function snapshot(...urls: string[]) {
  const figures = urls.map(imageUrl => emptyFigureSpec("zh", { imageUrl }))
  return {
    ...emptySnapshot(),
    experimentRecord: { ...emptyExperiment("zh"), runLogs: ["trial 1"] },
    figures: { version: 1 as const, figures, activeId: figures[0]?.id ?? null }
  }
}

async function fixture(...urls: string[]) {
  const original = await createArchive({
    title: "桥梁观测",
    snapshot: snapshot(...urls),
    activeModule: "figures"
  })
  localStorage.setItem(ARCHIVE_ACTIVE_KEY, original.id)
  const text = await read(await exportArchiveBackup(original.id))
  return { original, text, backup: parseArchiveBackup(text) }
}

beforeEach(() => {
  localStorage.clear()
  jest
    .mocked(getFigureImageRecord)
    .mockReset()
    .mockResolvedValue({
      key: "original",
      blob: new Blob(["test"], { type: "image/png" }),
      mime: "image/png",
      createdAt: new Date().toISOString()
    })
  jest
    .mocked(putFigureImageFromDataUrl)
    .mockReset()
    .mockResolvedValue("new-key")
  jest.mocked(deleteFigureImages).mockReset().mockResolvedValue()
})
afterEach(() => jest.restoreAllMocks())

it("restores the documented example and recomputes the review warning", async () => {
  const file = resolve(__dirname, "../../../../docs/examples/mentoros-demo.json")
  const backup = parseArchiveBackup(readFileSync(file, "utf8"))
  const copy = await restoreArchiveCopy(backup, "Demo")
  const snapshot = getArchive(copy.id)!.snapshot
  expect(snapshot).toEqual(backup.snapshot)
  expect(snapshot.overview?.notes).toContain("模拟")
  expect(snapshot.literatureReview?.papers[0].url).toBe(study.paper.url)
  expect(snapshot.writing?.current?.sources?.[0].url).toBe(study.paper.url)
  expect(snapshot.writing?.current?.content).toBe(study.polish.content)
  expect(snapshot.experimentRecord?.resultTables?.[0]).toBe(study.csv)
  expect(snapshot.figures?.figures[0].chartSpec?.rows).toEqual([
    { format: "Note", fields: 4 },
    { format: "Template", fields: 6 }
  ])

  // Recompute from the materials. A cached overview could hide an obsolete
  // source reference, a missing module or a changed manuscript binding.
  const current = buildOverviewState({
    inputs: snapshot.inputs,
    literatureReview: snapshot.literatureReview,
    ideaCard: snapshot.ideaCard,
    ideaCandidatesCount: snapshot.ideaCandidates.length,
    experimentRecord: snapshot.experimentRecord,
    writingSession: snapshot.writing,
    figureSession: snapshot.figures,
    reviewSession: snapshot.review,
    locale: "zh"
  })
  expect(current.gaps.filter(g => g.severity === "BLOCK")).toEqual([
    expect.objectContaining({
      moduleId: "review",
      id: expect.stringContaining("review-stale")
    })
  ])
})

it("retains only explicit research drafts when copying a v1 archive", async () => {
  const inputs = {
    literatureTopic: "reproducible queries",
    literatureQuestions: ["First?", "Second?"],
    literatureLocked: true,
    ideaCapability: { compute: "CPU", hoursPerWeek: 4 },
    writingMode: "draft_section" as const,
    writingSection: "results",
    polishMode: "revise_scoped" as const,
    polishTarget: "A short section.",
    reviewManual: true,
    reviewManuscript: "Author input"
  }
  const a = await createArchive({ snapshot: { ...emptySnapshot(), inputs } })
  const backup = parseArchiveBackup(await read(await exportArchiveBackup(a.id)))
  const copy = await restoreArchiveCopy(backup, "Saved inputs")
  expect(copy.snapshot.inputs).toEqual(inputs)
  const altered = JSON.parse(JSON.stringify(backup))
  altered.snapshot.inputs.providerConfig = { key: "fixture" }
  expect(() => parseArchiveBackup(JSON.stringify(altered))).toThrow()
  expect(getArchive(a.id)?.snapshot.inputs).toEqual(inputs)
})

it("round-trips only the selected archive and embeds local images", async () => {
  const other = await createArchive({ title: "unrelated session" })
  localStorage.setItem("other-preferences", "unrelated preference")
  const { original, text, backup } = await fixture(local, remote)
  expect(text).not.toContain("unrelated")
  expect(text).not.toContain("idb:")
  expect(text).not.toContain(original.id)
  expect(text).toContain(source)
  expect(parseArchiveBackup("\uFEFF" + text)).toEqual(backup)
  expect(getFigureImageRecord).toHaveBeenCalledTimes(1)
  const copy = await restoreArchiveCopy(backup, "桥梁观测（副本）")
  expect(copy.id).not.toEqual(original.id)
  expect(copy.activeModule).toBe("figures")
  expect(copy.snapshot.experimentRecord?.runLogs).toEqual(["trial 1"])
  expect(copy.snapshot.figures?.figures.map(f => f.imageUrl)).toEqual([
    toFigureImageIdbRef("new-key"),
    remote
  ])
  expect(backup.snapshot.figures?.figures[0].imageUrl).toBe(source)
  expect(getArchive(original.id)).toEqual(original)
  expect(getArchive(other.id)).toEqual(other)
  expect(localStorage.getItem(ARCHIVE_ACTIVE_KEY)).toEqual(original.id)
  expect(listArchives()).toHaveLength(3)
})

it("keeps a concurrent save made while an image is writing", async () => {
  const { backup } = await fixture(local)
  jest.mocked(putFigureImageFromDataUrl).mockImplementationOnce(async () => {
    await createArchive({ title: "new tab" })
    return "copy"
  })
  await restoreArchiveCopy(backup, "copy")
  expect(listArchives().map(a => a.title)).toEqual([
    "copy",
    "new tab",
    "桥梁观测"
  ])
})

it("rejects an incomplete backup when the source image is gone", async () => {
  const original = await createArchive({ snapshot: snapshot(local) })
  jest.mocked(getFigureImageRecord).mockResolvedValueOnce(null)
  await expect(exportArchiveBackup(original.id)).rejects.toThrow(
    MissingArchiveImage
  )
  await expect(exportArchiveBackup("gone")).rejects.toThrow()
  expect(getArchive(original.id)).toEqual(original)
})

it("rejects wrong versions, invalid module state and nonportable references before writing", async () => {
  const { backup } = await fixture(local)
  const bad = [
    null,
    {},
    { ...backup, version: 2 },
    { ...backup, format: "unrelated" },
    { ...backup, activeModule: "missing" },
    { ...backup, snapshot: null },
    {
      ...backup,
      snapshot: { ...backup.snapshot, writing: { history: [null] } }
    },
    { ...backup, snapshot: { ...backup.snapshot, overview: { notes: 42 } } },
    { ...backup, snapshot: { ...backup.snapshot, ideaCandidates: [null] } },
    ...[
      local,
      "blob:one",
      "data:text/plain;base64,dGVzdA==",
      "data:image/png;base64,Z"
    ].map(url => ({ ...backup, snapshot: snapshot(url) }))
  ]
  for (const value of bad)
    expect(() => parseArchiveBackup(JSON.stringify(value))).toThrow()
  expect(() => parseArchiveBackup("{")).toThrow()
  expect(putFigureImageFromDataUrl).not.toHaveBeenCalled()
  expect(listArchives()).toHaveLength(1)
})

it("rejects malformed nested evidence before storing any restored image", async () => {
  const { backup, original } = await fixture(local)
  const current = { content: "Draft", mode: "intro", version: 1 }
  for (const patch of [
    {
      writing: {
        current: { ...current, evidenceMap: { source: "table:1" } },
        history: [],
        comments: []
      }
    },
    {
      writing: {
        current,
        history: [
          {
            bundle: {
              ...current,
              pendingSemanticDiffs: [{ after: "missing original" }]
            }
          }
        ],
        comments: []
      }
    },
    {
      writing: {
        current: { ...current, sources: [{ title: "Partial", authors: 42 }] },
        history: [],
        comments: []
      }
    },
    {
      experimentRecord: {
        ...backup.snapshot.experimentRecord,
        resultTables: [42]
      }
    },
    {
      review: {
        current: { perspectives: [{ strengths: "bad" }], checklist: [] },
        history: []
      }
    }
  ]) {
    const raw = JSON.stringify({
      ...backup,
      snapshot: { ...backup.snapshot, ...patch }
    })
    expect(() => parseArchiveBackup(raw)).toThrow()
    await expect(
      restoreArchiveCopy(JSON.parse(raw), "invalid")
    ).rejects.toThrow()
  }
  expect(putFigureImageFromDataUrl).not.toHaveBeenCalled()
  expect(listArchives()).toEqual([original])
})

it("preserves the text actions and absence of bindings in earlier v1 backups", async () => {
  const { backup } = await fixture(local)
  const snapshot = {
    ...backup.snapshot,
    overview: { notes: "Keep", nextActions: ["Read the original"] },
    writing: {
      current: { version: 1, mode: "intro", content: "Earlier version" },
      comments: [],
      history: []
    }
  }
  const legacy = parseArchiveBackup(JSON.stringify({ ...backup, snapshot }))
  const copy = await restoreArchiveCopy(legacy, "legacy")
  expect(copy.snapshot.writing?.current?.content).toEqual("Earlier version")
  expect(copy.snapshot.overview?.nextActions).toEqual(["Read the original"])
})

it("does not stage images if the existing store is unreadable", async () => {
  const { backup } = await fixture(local)
  localStorage.setItem(ARCHIVE_STORAGE_KEY, "[")
  await expect(restoreArchiveCopy(backup, "copy")).rejects.toThrow()
  expect(putFigureImageFromDataUrl).not.toHaveBeenCalled()
  expect(localStorage.getItem(ARCHIVE_STORAGE_KEY)).toBe("[")
})

it("rolls back staged images if another image cannot be saved", async () => {
  const { backup, original } = await fixture(local, local)
  jest
    .mocked(putFigureImageFromDataUrl)
    .mockResolvedValueOnce("staged")
    .mockRejectedValueOnce(new Error("full"))
  await expect(restoreArchiveCopy(backup, "copy")).rejects.toThrow("full")
  expect(deleteFigureImages).toHaveBeenCalledWith(["staged"])
  expect(listArchives()).toEqual([original])
})

it("leaves the original archive and active selection intact on quota errors", async () => {
  const { backup, original } = await fixture(local)
  const before = localStorage.getItem(ARCHIVE_STORAGE_KEY)
  const write = Storage.prototype.setItem
  jest.spyOn(Storage.prototype, "setItem").mockImplementation(function (
    this: Storage,
    k,
    v
  ) {
    if (k === ARCHIVE_STORAGE_KEY)
      throw new DOMException("full", "QuotaExceededError")
    return write.call(this, k, v)
  })
  await expect(restoreArchiveCopy(backup, "copy")).rejects.toThrow("full")
  expect(localStorage.getItem(ARCHIVE_STORAGE_KEY)).toBe(before)
  expect(localStorage.getItem(ARCHIVE_ACTIVE_KEY)).toBe(original.id)
  expect(deleteFigureImages).toHaveBeenCalledWith(["new-key"])
})
