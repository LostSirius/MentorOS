import type { FileItemChunk } from "@/types"
import { randomUUID } from "crypto"
import { LOCAL_USER_ID } from "./constants"
import type { LocalDatabase, LocalRow } from "./store"

export type Provider = "local" | "openai"

// Older file items can have serialized vectors instead of number arrays.
function vector(value: unknown): number[] | null {
  if (typeof value === "string") {
    try {
      value = JSON.parse(value)
    } catch {
      return null
    }
  }
  // JSON.stringify(Float32Array) from older SDK clients produces numeric
  // object keys. Only accept a contiguous sequence starting at zero.
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const keys = Object.keys(value)
    if (!keys.every((key, i) => key === String(i))) return null
    value = Object.values(value)
  }
  return Array.isArray(value) && value.length && value.every(Number.isFinite)
    ? value
    : null
}

function norm(values: number[]) {
  return Math.sqrt(values.reduce((sum, x) => sum + x * x, 0))
}

export function validVectors(values: number[][], count: number) {
  if (!count || values.length !== count) return false
  for (const v of values) {
    if (!Array.isArray(v) || !vector(v) || v.length !== values[0].length)
      return false
    const length = norm(v)
    if (!Number.isFinite(length) || !length) return false
  }
  return true
}

export function matchFileItems(
  db: LocalDatabase,
  provider: Provider,
  args: Record<string, unknown>
) {
  const query = vector(args.query_embedding)
  const size = query ? norm(query) : 0
  const count = args.match_count ?? db.file_items.length
  const files = args.file_ids
  if (
    !query ||
    !size ||
    !Number.isFinite(size) ||
    typeof count !== "number" ||
    !Number.isSafeInteger(count) ||
    count < 0 ||
    !Array.isArray(files) ||
    files.some(id => typeof id !== "string")
  ) {
    return { data: null, error: { message: "Invalid file search parameters" } }
  }

  // The local API is single-user. Never include deleted or unselected files.
  const selected = new Set(files)
  const allowed = new Set(
    db.files
      .filter(file => file.user_id === LOCAL_USER_ID && selected.has(file.id))
      .map(file => file.id)
  )
  const matches = []
  const indexed = new Set<string>()
  for (const item of db.file_items) {
    if (!allowed.has(item.file_id) || item.user_id !== LOCAL_USER_ID) continue
    const v = vector(item[provider + "_embedding"])
    if (!v || v.length !== query.length) continue
    const length = norm(v)
    if (!length || !Number.isFinite(length)) continue
    const score = v.reduce(
      (sum, x, i) => sum + (x / length) * (query[i] / size),
      0
    )
    if (!Number.isFinite(score)) continue
    indexed.add(item.file_id)
    const { id, file_id, content, tokens } = item
    matches.push({
      id,
      file_id,
      content,
      tokens,
      similarity: Math.max(-1, Math.min(1, score))
    })
  }
  if (args.require_all_files && files.some(id => !indexed.has(id)))
    return { data: null, error: { message: "A selected file needs indexing." } }
  matches.sort((a, b) => b.similarity - a.similarity)
  return { data: matches.slice(0, count), error: null }
}

// Apply a complete index to a fresh snapshot. File contents may have changed
// while the model was working. Never overwrite a replacement or partial index.
export function replaceFileItems(
  db: LocalDatabase,
  source: LocalRow,
  chunks: FileItemChunk[],
  provider: Provider,
  embeddings: number[][]
) {
  const file = db.files.find(
    f => f.id === source.id && f.user_id === LOCAL_USER_ID
  )
  if (
    !file ||
    file.file_path !== source.file_path ||
    file.updated_at !== source.updated_at ||
    !validVectors(embeddings, chunks.length)
  )
    return false

  const existing = new Map<string, LocalRow[]>()
  const other = db.file_items.filter(item => {
    if (item.file_id !== file.id || item.user_id !== LOCAL_USER_ID) return true
    const group = existing.get(item.content) || []
    group.push(item)
    existing.set(item.content, group)
    return false
  })
  const now = new Date().toISOString()
  const indexed = chunks.map(({ content, tokens }, i) => {
    const previous = existing.get(content)?.pop()
    return {
      id: previous?.id || randomUUID(),
      user_id: LOCAL_USER_ID,
      file_id: file.id,
      created_at: previous?.created_at || now,
      updated_at: now,
      content,
      tokens,
      local_embedding: previous?.local_embedding || null,
      openai_embedding: previous?.openai_embedding || null,
      [provider + "_embedding"]: embeddings[i]
    }
  })
  // Preserve text linked to previous replies without ranking stale chunks.
  const cited = new Set(db.message_file_items.map(link => link.file_item_id))
  for (const group of existing.values()) {
    for (const item of group) {
      if (cited.has(item.id)) {
        other.push({ ...item, local_embedding: null, openai_embedding: null })
      }
    }
  }
  file.tokens = chunks.reduce((sum, chunk) => sum + chunk.tokens, 0)
  file.updated_at = now
  db.file_items = [...other, ...indexed]
  return true
}
