import { randomUUID } from "crypto"
import type { ChatTurn } from "@/types/chat-turn"
import { applyChatTurn } from "./chat-turn"
import { matchFileItems } from "./file-items"
import { releasePreviousImages } from "./uploads"
import { LOCAL_USER_ID, RELATION_MAP, LocalTable } from "./constants"
import { LocalDatabase, LocalRow, readDb, writeDb } from "./store"

export type QueryFilter = {
  column: string
  value: any
  op?: "eq" | "neq" | "gte"
}

export type QueryRequest = {
  table: LocalTable
  action: "select" | "insert" | "update" | "delete" | "rpc" | "upsert"
  filters?: QueryFilter[]
  data?: any
  select?: string
  order?: { column: string; ascending: boolean }
  single?: boolean
  maybeSingle?: boolean
  rpcName?: string
  rpcArgs?: Record<string, any>
  onConflict?: string
}

function parseNestedRelations(select?: string): string[] {
  if (!select || select.trim() === "*") return []
  const relations: string[] = []
  const re = /(\w+)\s*\(\s*\*\s*\)/g
  let match: RegExpExecArray | null
  while ((match = re.exec(select))) {
    relations.push(match[1])
  }
  return relations
}

function applyFilters(rows: LocalRow[], filters: QueryFilter[] = []) {
  return rows.filter(row =>
    filters.every(f => {
      const v = row[f.column]
      if (f.op === "neq") return v !== f.value
      if (f.op === "gte") return v >= f.value
      return v === f.value
    })
  )
}

function attachRelations(
  db: LocalDatabase,
  table: LocalTable,
  rows: LocalRow[],
  relations: string[]
) {
  if (!relations.length) return rows
  const tableMap = RELATION_MAP[table] || {}

  // Resolve each junction once for the whole selection. Iterating the foreign
  // table last preserves row order, including when a link is duplicated.
  const result = rows.map(row => ({ ...row }))
  for (const rel of relations) {
    const cfg = tableMap[rel]
    const targets = new Map<string, LocalRow[]>()
    for (const row of result) {
      const linked: LocalRow[] = []
      row[rel] = linked
      targets.set(row.id, linked)
    }
    if (!cfg || !targets.size) continue
    const owners = new Map<string, Set<LocalRow[]>>()
    for (const link of db[cfg.junction]) {
      const target = targets.get(link[cfg.localKey])
      if (!target) continue
      const foreignId = link[cfg.foreignKey]
      const lists = owners.get(foreignId) ?? new Set<LocalRow[]>()
      lists.add(target)
      owners.set(foreignId, lists)
    }
    for (const foreign of db[cfg.foreignTable]) {
      owners.get(foreign.id)?.forEach(list => list.push(foreign))
    }
  }
  return result
}

function runRpc(db: LocalDatabase, name: string, args: Record<string, any>) {
  if (name === "register_file") {
    const { file, workspaceId } = args
    if (
      !file ||
      typeof file.id !== "string" ||
      !file.id ||
      file.user_id !== LOCAL_USER_ID ||
      file.file_path !== LOCAL_USER_ID + "/" + file.id ||
      !db.workspaces.some(
        w => w.id === workspaceId && w.user_id === LOCAL_USER_ID
      ) ||
      db.files.some(row => row.id === file.id)
    )
      return {
        data: null,
        error: { message: "Cannot register this attachment." }
      }
    const created_at = new Date().toISOString()
    db.files.push({ ...file, created_at, updated_at: null })
    db.file_workspaces.push({
      user_id: LOCAL_USER_ID,
      workspace_id: workspaceId,
      file_id: file.id,
      created_at,
      updated_at: null
    })
    writeDb(db)
    return { data: file.id, error: null }
  }
  if (name === "match_file_items_local" || name === "match_file_items_openai") {
    const provider = name === "match_file_items_local" ? "local" : "openai"
    return matchFileItems(db, provider, args)
  }
  if (name === "commit_chat_turn") {
    const result = applyChatTurn(db, args as ChatTurn)
    if (!result.error) writeDb(db)
    return result
  }
  if (name === "delete_messages_including_and_after") {
    const { p_user_id, p_chat_id, p_sequence_number } = args
    db.messages = db.messages.filter(
      m =>
        !(
          m.user_id === p_user_id &&
          m.chat_id === p_chat_id &&
          m.sequence_number >= p_sequence_number
        )
    )
    writeDb(db)
    return { data: null, error: null }
  }
  return { data: null, error: { message: `Unknown RPC: ${name}` } }
}

export function executeQuery(req: QueryRequest): { data: any; error: any } {
  const db = readDb()

  if (req.action === "rpc") {
    return runRpc(db, req.rpcName || "", req.rpcArgs || {})
  }

  const table = req.table
  if (!db[table]) {
    return { data: null, error: { message: `Unknown table: ${table}` } }
  }

  try {
    if (req.action === "select") {
      let rows = applyFilters(db[table], req.filters)
      if (req.order) {
        const { column, ascending } = req.order
        rows = [...rows].sort((a, b) => {
          const av = a[column]
          const bv = b[column]
          if (av === bv) return 0
          if (av == null) return 1
          if (bv == null) return -1
          return ascending ? (av > bv ? 1 : -1) : av < bv ? 1 : -1
        })
      }
      const relations = parseNestedRelations(req.select)
      rows = attachRelations(db, table, rows, relations)

      if (req.single || req.maybeSingle) {
        if (!rows.length) {
          if (req.maybeSingle) return { data: null, error: null }
          return { data: null, error: { message: "Row not found" } }
        }
        return { data: rows[0], error: null }
      }
      return { data: rows, error: null }
    }

    if (req.action === "insert") {
      const items = Array.isArray(req.data) ? req.data : [req.data]
      const created = items.map(item => {
        const row = {
          ...item,
          id: item.id || randomUUID(),
          created_at: item.created_at || new Date().toISOString(),
          updated_at: item.updated_at ?? null
        }
        // Composite PK tables may not have id
        if (
          [
            "chat_files",
            "message_file_items",
            "collection_files",
            "assistant_files",
            "assistant_tools",
            "assistant_collections",
            "file_workspaces",
            "assistant_workspaces",
            "collection_workspaces",
            "prompt_workspaces",
            "preset_workspaces",
            "tool_workspaces",
            "model_workspaces"
          ].includes(table) &&
          !item.id
        ) {
          delete row.id
        }
        db[table].push(row)
        return row
      })
      writeDb(db)
      if (req.single) return { data: created[0], error: null }
      return { data: created, error: null }
    }

    if (req.action === "update") {
      const filters = req.filters || []
      const priorImages = new Set<string>()
      let updated: LocalRow | null = null
      db[table] = db[table].map(row => {
        const match = filters.every(f => row[f.column] === f.value)
        if (!match) return row
        if (
          typeof req.data?.image_path === "string" &&
          req.data.image_path &&
          typeof row.image_path === "string" &&
          row.image_path.startsWith(row.user_id + "/") &&
          row.image_path !== req.data.image_path
        )
          priorImages.add(row.image_path)
        updated = {
          ...row,
          ...req.data,
          updated_at: new Date().toISOString()
        }
        return updated as LocalRow
      })
      if (!updated) return { data: null, error: { message: "Row not found" } }
      writeDb(db)
      releasePreviousImages(table, db[table], priorImages, req.data?.image_path)
      return { data: updated, error: null }
    }

    if (req.action === "delete") {
      const filters = req.filters || []
      db[table] = db[table].filter(
        row => !filters.every(f => row[f.column] === f.value)
      )
      writeDb(db)
      return { data: null, error: null }
    }

    if (req.action === "upsert") {
      const items = Array.isArray(req.data) ? req.data : [req.data]
      const conflictKeys = (req.onConflict || "id")
        .split(",")
        .map(s => s.trim())
        .filter(Boolean)
      const results: LocalRow[] = []

      for (const item of items) {
        const idx = db[table].findIndex(row =>
          conflictKeys.every(k => row[k] === item[k])
        )
        if (idx >= 0) {
          const updated = {
            ...db[table][idx],
            ...item,
            updated_at: new Date().toISOString()
          }
          db[table][idx] = updated
          results.push(updated)
        } else {
          const row = {
            ...item,
            id: item.id || randomUUID(),
            created_at: item.created_at || new Date().toISOString(),
            updated_at: item.updated_at ?? null
          }
          if (
            [
              "chat_files",
              "message_file_items",
              "collection_files",
              "assistant_files",
              "assistant_tools",
              "assistant_collections",
              "file_workspaces",
              "assistant_workspaces",
              "collection_workspaces",
              "prompt_workspaces",
              "preset_workspaces",
              "tool_workspaces",
              "model_workspaces"
            ].includes(table) &&
            !item.id
          ) {
            delete row.id
          }
          db[table].push(row)
          results.push(row)
        }
      }
      writeDb(db)
      if (req.single) return { data: results[0], error: null }
      return { data: results, error: null }
    }

    return { data: null, error: { message: `Unknown action: ${req.action}` } }
  } catch (e: any) {
    return { data: null, error: { message: e.message || "Query failed" } }
  }
}
