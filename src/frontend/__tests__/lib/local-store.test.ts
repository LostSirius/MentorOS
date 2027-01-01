/** @jest-environment node */
import fs from "fs"
import os from "os"
import path from "path"

describe("single-user storage", () => {
  let root: string
  let file: string
  let store: typeof import("../../lib/local/store")

  let uploads: typeof import("../../lib/local/uploads")
  let engine: typeof import("../../lib/local/engine")

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "mentoros-store-"))
    const cwd = jest.spyOn(process, "cwd").mockReturnValue(root)
    try {
      jest.isolateModules(() => {
        store = require("../../lib/local/store")
        uploads = require("../../lib/local/uploads")
        engine = require("../../lib/local/engine")
      })
    } finally {
      cwd.mockRestore()
    }
    file = path.join(root, "data", "local-db.json")
    expect(store.getUploadsRoot()).toBe(path.join(root, "data", "uploads"))
  })

  afterEach(() => {
    jest.restoreAllMocks()
    fs.rmSync(root, { recursive: true, force: true })
  })

  it("initializes a missing file once and retains older tables", () => {
    const initial = store.readDb()
    expect(initial.workspaces).toHaveLength(1)
    expect(initial.profiles).toHaveLength(1)
    fs.writeFileSync(file, JSON.stringify({ chats: [{ id: "saved" }] }))
    const db = store.readDb()
    expect(db.chats).toEqual([{ id: "saved" }])
    expect(db.files).toEqual([])
    store.writeDb(db)
    expect(store.readDb()).toEqual(db)
  })

  it.each([
    ["truncated JSON", '{"chats":[{"id":"important"}'],
    ["array root", "[]"],
    ["null root", "null"],
    ["unrelated object", '{"note":"keep me"}'],
    ["malformed table", '{"chats":{"id":"keep"}}'],
    ["malformed row", '{"messages":[null]}']
  ])("reports %s without resetting or leaking its contents", (_, raw) => {
    fs.writeFileSync(file, raw)
    expect(() => store.readDb()).toThrow(/local-db\.json/)
    expect(fs.readFileSync(file, "utf8")).toBe(raw)
  })

  it("propagates a read error without trying to reinitialize", () => {
    store.readDb()
    const before = fs.readFileSync(file)
    const write = jest.spyOn(fs, "writeFileSync")
    jest.spyOn(fs, "readFileSync").mockImplementationOnce(() => {
      throw Object.assign(new Error("file busy"), { code: "EBUSY" })
    })
    expect(() => store.readDb()).toThrow()
    expect(write).not.toHaveBeenCalled()
    expect(fs.readFileSync(file)).toEqual(before)
  })

  it("registers a file and its workspace link together, rejecting duplicates and stale workspaces", () => {
    const workspace = store.readDb().workspaces[0]
    const record = {
      id: "sample",
      name: "实验 记录.txt",
      file_path: workspace.user_id + "/sample",
      user_id: workspace.user_id
    }
    const add = (workspaceId: string) =>
      engine.executeQuery({
        table: "messages",
        action: "rpc",
        rpcName: "register_file",
        rpcArgs: { workspaceId, file: record }
      })
    expect(add("gone").error).toBeTruthy()
    expect(store.readDb().files).toHaveLength(0)
    expect(add(workspace.id).error).toBeNull()
    expect(add(workspace.id).error).toBeTruthy()
    expect(store.readDb().files).toEqual([expect.objectContaining(record)])
    expect(store.readDb().file_workspaces).toEqual([
      expect.objectContaining({
        workspace_id: workspace.id,
        file_id: record.id
      })
    ])
  })

  it("keeps the original attachment after a failed replacement", () => {
    const name = "user/实验 记录.txt"
    uploads.saveUpload("files", name, Buffer.from("before"))
    jest.spyOn(fs, "renameSync").mockImplementationOnce(() => {
      throw new Error("file in use")
    })
    expect(() =>
      uploads.saveUpload("files", name, Buffer.from("after"))
    ).toThrow()
    expect(uploads.readUpload("files", name)?.toString()).toBe("before")
    expect(
      fs.readdirSync(path.join(store.getUploadsRoot(), "files", "user"))
    ).toEqual(["实验 记录.txt"])
  })

  it("rejects incomplete storage requests before changing the first file", () => {
    uploads.saveUpload("files", "user/sample", Buffer.from("A"))
    expect(() => uploads.removeUploads("files", ["user/sample", ""])).toThrow()
    expect(() => uploads.readUpload("unknown", "user/sample")).toThrow()
    expect(uploads.readUpload("files", "user/sample")?.toString()).toBe("A")
    uploads.removeUploads("files", ["user/sample"])
    expect(uploads.readUpload("files", "user/sample")).toBeNull()
  })

  it("only releases an old image after a new image and its record have been saved", () => {
    const db = store.readDb()
    const profile = db.profiles[0]
    const before = profile.user_id + "/old"
    const after = profile.user_id + "/new"
    profile.image_path = before
    store.writeDb(db)
    uploads.saveUpload("profile_images", before, Buffer.from("first"))
    uploads.saveUpload("profile_images", after, Buffer.from("second"))
    const update = () =>
      engine.executeQuery({
        table: "profiles",
        action: "update",
        filters: [{ column: "id", value: profile.id, op: "eq" }],
        data: { image_path: after }
      })
    jest.spyOn(fs, "renameSync").mockImplementationOnce(() => {
      throw new Error("database busy")
    })
    expect(update().error).toBeTruthy()
    expect(store.readDb().profiles[0].image_path).toBe(before)
    expect(uploads.readUpload("profile_images", before)?.toString()).toBe(
      "first"
    )
    expect(update().error).toBeNull()
    expect(uploads.readUpload("profile_images", before)).toBeNull()
    expect(uploads.readUpload("profile_images", after)?.toString()).toBe(
      "second"
    )
  })

  it("preserves the last full save if replacement fails", () => {
    const db = store.readDb()
    const before = fs.readFileSync(file)
    db.chats.push({ id: "new" })
    jest.spyOn(fs, "renameSync").mockImplementationOnce(() => {
      throw new Error("disk busy")
    })
    expect(() => store.writeDb(db)).toThrow("disk busy")
    expect(fs.readFileSync(file)).toEqual(before)
    expect(fs.readdirSync(path.dirname(file)).sort()).toEqual([
      "local-db.json",
      "uploads"
    ])
  })
})
