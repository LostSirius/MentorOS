import { randomUUID } from "crypto"
import fs from "fs"
import path from "path"
import { LOCAL_TABLES, LocalTable } from "./constants"
import { ensureSeedData } from "./seed"

export type LocalRow = Record<string, any>
export type LocalDatabase = Record<LocalTable, LocalRow[]>

const DATA_DIR = path.join(process.cwd(), "data")
const DB_PATH = path.join(DATA_DIR, "local-db.json")

function emptyDb(): LocalDatabase {
  return Object.fromEntries(
    LOCAL_TABLES.map(t => [t, []])
  ) as unknown as LocalDatabase
}

export function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true })
  }
  const uploads = path.join(DATA_DIR, "uploads")
  if (!fs.existsSync(uploads)) {
    fs.mkdirSync(uploads, { recursive: true })
  }
}

export function readDb(): LocalDatabase {
  ensureDataDir()
  let raw: string
  try {
    raw = fs.readFileSync(DB_PATH, "utf8")
  } catch (error) {
    // Only a missing file means first use. A locked or unreadable file is user data.
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw new Error("Cannot read local-db.json. Check file access and retry.")
    }
    const seeded = ensureSeedData(emptyDb())
    writeDb(seeded)
    return seeded
  }

  const invalid = new Error(
    "Cannot load local-db.json. Keep a copy and restore a valid backup."
  )
  let db: LocalDatabase
  try {
    db = JSON.parse(raw)
  } catch {
    // A parser error can include a fragment of a private record.
    throw invalid
  }
  if (!db || typeof db !== "object" || !LOCAL_TABLES.some(t => t in db)) {
    throw invalid
  }
  for (const table of LOCAL_TABLES) {
    // Older databases may predate a table, but never discard a malformed one.
    if (!(table in db)) db[table] = []
    const rows = db[table]
    if (
      !Array.isArray(rows) ||
      rows.some(row => !row || typeof row !== "object" || Array.isArray(row))
    ) {
      throw invalid
    }
  }
  return ensureSeedData(db)
}

export function writeDb(db: LocalDatabase) {
  ensureDataDir()
  writeAtomic(DB_PATH, JSON.stringify(db, null, 2))
}

export function writeAtomic(target: string, payload: string | Buffer) {
  const temp = path.join(
    path.dirname(target),
    ".pending-" + randomUUID() + ".tmp"
  )
  const fd = fs.openSync(temp, "wx", 0o600)
  try {
    try {
      fs.writeFileSync(fd, payload)
      fs.fsyncSync(fd)
    } finally {
      fs.closeSync(fd)
    }
    // Both paths are in the same directory. Never truncate the working copy.
    fs.renameSync(temp, target)
  } catch (error) {
    try {
      fs.unlinkSync(temp)
    } catch {
      // Keep the original write error if cleanup also fails.
    }
    throw error
  }
}

export function getUploadsRoot() {
  ensureDataDir()
  return path.join(DATA_DIR, "uploads")
}
