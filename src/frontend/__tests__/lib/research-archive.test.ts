import {
  ARCHIVE_STORAGE_KEY,
  ArchiveConflict,
  createArchive,
  deleteArchive,
  emptySnapshot,
  hasResearchData,
  listArchives,
  moduleProgress,
  persistSessionFigureImage,
  renameArchive,
  saveSnapshotToArchive
} from "@/lib/research-archive"
import { emptyFigureSpec } from "@/lib/figure-types"
import {
  deleteFigureImages,
  putFigureImageFromDataUrl,
  toFigureImageIdbRef
} from "@/lib/figure-image-store"

jest.mock("@/lib/figure-image-store", () => ({
  ...jest.requireActual("@/lib/figure-image-store"),
  deleteFigureImages: jest.fn(),
  putFigureImageFromDataUrl: jest.fn()
}))

const withImage = (url: string) => {
  const fig = { ...emptyFigureSpec("en"), imageUrl: url }
  return {
    ...emptySnapshot(),
    figures: { version: 1 as const, activeId: fig.id, figures: [fig] }
  }
}
const raw = () => localStorage.getItem(ARCHIVE_STORAGE_KEY)
const data = "data:image/png;base64,c2FtcGxl"
const old = toFigureImageIdbRef("old")

describe("research archive safety", () => {
  beforeEach(() => {
    localStorage.clear()
    jest.mocked(deleteFigureImages).mockReset().mockResolvedValue()
    jest.mocked(putFigureImageFromDataUrl).mockReset().mockResolvedValue("new")
  })
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it("disambiguates automatic titles in the active language", async () => {
    const previous = document.documentElement.lang
    jest.useFakeTimers().setSystemTime(new Date("2026-03-14T10:00:00Z"))
    try {
      document.documentElement.lang = "zh-CN"
      const first = await createArchive()
      const second = await createArchive()
      const third = await createArchive()
      expect(first.title).toMatch(/^研究会话 /)
      expect(second.title).toBe(first.title + " (2)")
      expect(third.title).toBe(first.title + " (3)")
      const named = await createArchive({ title: first.title })
      expect(named.title).toBe(first.title)
      document.documentElement.lang = "en"
      expect((await createArchive()).title).toMatch(/^Session /)
    } finally {
      document.documentElement.lang = previous
      jest.useRealTimers()
    }
  })

  it("counts notes, comments and historical reviews without a main document", () => {
    expect(hasResearchData(emptySnapshot())).toBe(false)
    for (const [module, value] of [
      ["overview", { notes: "my only note" }],
      ["writing", { comments: [{}] }],
      ["review", { history: [{}] }]
    ] as const) {
      const snapshot = { ...emptySnapshot(), [module]: value }
      expect(hasResearchData(snapshot)).toBe(true)
      expect(moduleProgress(snapshot).find(m => m.id === module)?.ready).toBe(
        true
      )
    }
  })

  it.each([
    "",
    "null",
    "{}",
    "[{",
    "[null]",
    '[{"id":"lost","title":"draft"}]'
  ])(
    "does not overwrite an unreadable or incomplete archive %s",
    async broken => {
      localStorage.setItem(ARCHIVE_STORAGE_KEY, broken)
      await expect(createArchive()).rejects.toThrow()
      await expect(deleteArchive("lost")).rejects.toThrow()
      expect(raw()).toBe(broken)
    }
  )

  it("does not delete a shared image, including when re-generating but not saving", async () => {
    const a = await createArchive({ snapshot: withImage(old) })
    const b = await createArchive({ snapshot: withImage(old) })
    await persistSessionFigureImage(data)
    await deleteArchive(a.id)
    expect(deleteFigureImages).not.toHaveBeenCalled()
    await saveSnapshotToArchive(b.id, withImage(data))
    expect(deleteFigureImages).toHaveBeenCalledWith(["old"])
    expect(raw()).toContain(toFigureImageIdbRef("new"))
  })

  it("retains inline images if IndexedDB is unavailable", async () => {
    jest
      .mocked(putFigureImageFromDataUrl)
      .mockRejectedValueOnce(new Error("unavailable"))
    await createArchive({ snapshot: withImage(data) })
    expect(raw()).toContain(data)
  })

  it("keeps the last snapshot and its images if localStorage refuses the write", async () => {
    const a = await createArchive({ snapshot: withImage(old) })
    const previous = raw()
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota")
    })
    await expect(saveSnapshotToArchive(a.id, emptySnapshot())).rejects.toThrow(
      "quota"
    )
    await expect(deleteArchive(a.id)).rejects.toThrow("quota")
    expect(raw()).toBe(previous)
    expect(deleteFigureImages).not.toHaveBeenCalled()
  })

  it("merges unrelated changes while awaiting a figure and respects cancellations", async () => {
    const a = await createArchive({ title: "first" })
    let finish!: (key: string) => void
    jest.mocked(putFigureImageFromDataUrl).mockReturnValueOnce(
      new Promise(resolve => {
        finish = resolve
      })
    )
    const pending = saveSnapshotToArchive(a.id, withImage(data))
    const b = await createArchive({ title: "second" })
    finish("new")
    await pending
    expect(listArchives().map(item => item.id)).toEqual([b.id, a.id])
    const previous = raw()
    expect(
      await saveSnapshotToArchive(a.id, emptySnapshot(), "overview", {
        current: () => false
      })
    ).toBeNull()
    expect(raw()).toBe(previous)
  })

  it("rejects changes from an older tab and never resurrects deleted records", async () => {
    const a = await createArchive()
    await renameArchive(a.id, "other tab")
    await expect(
      saveSnapshotToArchive(a.id, emptySnapshot(), "writing", {
        expected: a.updatedAt
      })
    ).rejects.toBeInstanceOf(ArchiveConflict)
    expect(listArchives()[0].title).toBe("other tab")
    const pending = saveSnapshotToArchive(a.id, withImage(data))
    await deleteArchive(a.id)
    expect(await pending).toBeNull()
    expect(listArchives()).toEqual([])
  })
})
