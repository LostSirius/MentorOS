import fs from "fs"
import path from "path"
import { getUploadsRoot, writeAtomic, type LocalRow } from "./store"

const buckets = new Set([
  "files",
  "message_images",
  "profile_images",
  "workspace_images",
  "assistant_images"
])

export class InvalidUpload extends Error {
  constructor() {
    super("Invalid upload location.")
  }
}

// Use the same storage rules for the HTTP route and server-side file readers.
function resolveUpload(bucket: unknown, relative: unknown) {
  if (
    typeof bucket !== "string" ||
    !buckets.has(bucket) ||
    typeof relative !== "string"
  )
    throw new InvalidUpload()
  const parts = relative.split(/[\\/]/)
  if (parts.some(p => !p || /[:\0]|[. ]$/.test(p))) throw new InvalidUpload()

  const root = getUploadsRoot()
  if (fs.lstatSync(root).isSymbolicLink()) throw new InvalidUpload()
  let full = root
  for (const part of [bucket, ...parts]) {
    full = path.join(full, part)
    const stat = fs.lstatSync(full, { throwIfNoEntry: false })
    if (stat?.isSymbolicLink()) throw new InvalidUpload()
  }
  return full
}

export function readUpload(bucket: unknown, relative: unknown) {
  try {
    return fs.readFileSync(resolveUpload(bucket, relative))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null
    throw error
  }
}

export function saveUpload(bucket: unknown, relative: unknown, bytes: Buffer) {
  const full = resolveUpload(bucket, relative)
  fs.mkdirSync(path.dirname(full), { recursive: true })
  writeAtomic(full, bytes)
}

export function removeUploads(bucket: unknown, paths: unknown) {
  if (!Array.isArray(paths)) throw new InvalidUpload()
  // Validate the entire selection before removing the first item.
  const files = new Set(paths.map(p => resolveUpload(bucket, p)))
  for (const file of files) {
    if (fs.existsSync(file)) fs.unlinkSync(file)
  }
}

export function releasePreviousImages(
  table: string,
  rows: LocalRow[],
  prior: Set<string>,
  replacement: unknown
) {
  if (!prior.size) return
  const bucket =
    table === "profiles"
      ? "profile_images"
      : table === "assistants"
        ? "assistant_images"
        : table === "workspaces"
          ? "workspace_images"
          : null
  if (!bucket) return
  try {
    if (!fs.statSync(resolveUpload(bucket, replacement)).isFile()) return
  } catch {
    return
  }
  for (const row of rows) prior.delete(row.image_path)
  for (const file of prior) {
    try {
      removeUploads(bucket, [file])
    } catch {
      // The database has committed. A locked old file must not undo that save.
    }
  }
}
