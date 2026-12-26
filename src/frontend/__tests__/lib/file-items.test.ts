/** @jest-environment node */
import { LOCAL_USER_ID } from "@/lib/local/constants"
import { executeQuery } from "@/lib/local/engine"
import { replaceFileItems, validVectors } from "@/lib/local/file-items"
import { readDb, writeDb, type LocalDatabase } from "@/lib/local/store"

jest.mock("@/lib/local/store", () => ({
  readDb: jest.fn(),
  writeDb: jest.fn()
}))

const user_id = LOCAL_USER_ID
const file = {
  id: "a",
  user_id,
  file_path: "a.txt",
  updated_at: "before",
  tokens: 9
}
const item = {
  id: "first",
  user_id,
  file_id: "a",
  content: "A",
  tokens: 1,
  local_embedding: [1, 1],
  openai_embedding: [0, 1]
}
function snapshot() {
  return {
    files: [
      { ...file },
      { ...file, id: "b" },
      { ...file, id: "foreign", user_id: "other" }
    ],
    file_items: [
      { ...item },
      {
        ...item,
        id: "second",
        content: "B",
        local_embedding: "[0,2]",
        openai_embedding: [1, 0]
      },
      { ...item, id: "other", file_id: "b", local_embedding: [0, 1] },
      { ...item, id: "deleted", file_id: "gone" },
      { ...item, id: "private", file_id: "foreign" },
      { ...item, id: "wrong-user", user_id: "other" }
    ],
    message_file_items: [{ message_id: "msg", file_item_id: "first" }]
  } as unknown as LocalDatabase
}

function search(rpcName: string, overrides: Record<string, unknown> = {}) {
  return executeQuery({
    table: "messages",
    action: "rpc",
    rpcName,
    rpcArgs: {
      file_ids: ["a", "a", "foreign", "gone"],
      query_embedding: [0, 3],
      match_count: 2,
      ...overrides
    }
  })
}

describe("local file search", () => {
  let db: LocalDatabase
  beforeEach(() => {
    jest.clearAllMocks()
    db = snapshot()
    jest.mocked(readDb).mockReturnValue(db)
  })

  it("matches the SQL cosine ordering and only returns the requested public fields", () => {
    const { data, error } = search("match_file_items_local")
    expect(error).toBeNull()
    expect(data).toHaveLength(2)
    expect(data[0]).toEqual({
      id: "second",
      file_id: "a",
      content: "B",
      tokens: 1,
      similarity: 1
    })
    expect(data[1].id).toBe("first")
    expect(data[1].similarity).toBeCloseTo(Math.SQRT1_2)
    expect(writeDb).not.toHaveBeenCalled()
  })

  it("respects provider, count, selection and stable ties", () => {
    expect(
      search("match_file_items_openai", { match_count: 1 }).data
    ).toMatchObject([{ id: "first" }])
    expect(search("match_file_items_local", { file_ids: [] }).data).toEqual([])
    expect(
      search("match_file_items_local", { file_ids: ["a", "b"] }).data
    ).toMatchObject([{ id: "second" }, { id: "other" }])
    expect(search("match_file_items_local", { match_count: 0 }).data).toEqual(
      []
    )
  })

  it("can still read a typed array that was saved as a numeric object", () => {
    db.file_items[1].openai_embedding = JSON.parse(
      JSON.stringify(new Float32Array([0, 5]))
    )
    expect(search("match_file_items_openai").data[1].similarity).toBe(1)
    db.file_items[1].openai_embedding = { "0": 1, "2": 2 }
    expect(search("match_file_items_openai").data).toHaveLength(1)
  })

  it("skips unusable records and rejects invalid searches", () => {
    for (const v of [null, "broken", "[0,0]", [1], [1, Infinity], [false, 2]]) {
      db.file_items[1].local_embedding = v
      expect(search("match_file_items_local").data).toMatchObject([
        { id: "first" }
      ])
    }
    for (const args of [
      { query_embedding: [0, 0] },
      { query_embedding: null },
      { match_count: -1 },
      { file_ids: "a" }
    ]) {
      expect(search("match_file_items_local", args).error).toBeTruthy()
    }
  })

  it("keeps repeated indexing idempotent, retaining existing citations and other providers", () => {
    const chunks = [
      { content: "B", tokens: 3 },
      { content: "C", tokens: 5 }
    ]
    const vectors = [
      [1, 0],
      [0, 1]
    ]
    expect(replaceFileItems(db, file, chunks, "local", vectors)).toBe(true)
    expect(db.files[0].tokens).toBe(8)
    const previous = db.file_items.map(x => x.id)
    expect(
      replaceFileItems(db, { ...db.files[0] }, chunks, "local", vectors)
    ).toBe(true)
    expect(db.file_items.map(x => x.id)).toEqual(previous)
    expect(db.file_items.find(i => i.id === "first")).toMatchObject({
      content: "A",
      openai_embedding: null,
      local_embedding: null
    })
    expect(db.file_items.find(i => i.id === "second")).toMatchObject({
      content: "B",
      openai_embedding: [1, 0],
      local_embedding: [1, 0]
    })
    expect(search("match_file_items_local").data).toMatchObject([
      { content: "C" },
      { content: "B" }
    ])
  })

  it("does not change a newer file or accept incomplete, empty or inconsistent vectors", () => {
    const before = JSON.stringify(db)
    const chunks = [{ content: "A", tokens: 2 }]
    expect(
      replaceFileItems(db, { ...file, updated_at: "stale" }, chunks, "local", [
        [1, 1]
      ])
    ).toBe(false)
    expect(replaceFileItems(db, file, chunks, "local", [])).toBe(false)
    expect(replaceFileItems(db, file, chunks, "local", [[0, 0]])).toBe(false)
    expect(validVectors([[1], [1, 2]], 2)).toBe(false)
    expect(validVectors(new Array(2), 2)).toBe(false)
    expect(JSON.stringify(db)).toBe(before)
  })
})
