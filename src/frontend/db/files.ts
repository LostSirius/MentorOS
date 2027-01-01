import { supabase } from "@/lib/supabase/browser-client"
import { Tables, TablesInsert, TablesUpdate } from "@/supabase/types"
import { FILE_NAME_MAX } from "./limits"
import { uploadFile } from "./storage/files"

export const getFileById = async (fileId: string) => {
  const { data: file, error } = await supabase
    .from("files")
    .select("*")
    .eq("id", fileId)
    .single()

  if (!file) {
    throw new Error(error.message)
  }

  return file
}

export const getFileWorkspacesByWorkspaceId = async (workspaceId: string) => {
  const { data: workspace, error } = await supabase
    .from("workspaces")
    .select(
      `
      id,
      name,
      files (*)
    `
    )
    .eq("id", workspaceId)
    .single()

  if (!workspace) {
    throw new Error(error.message)
  }

  return workspace as typeof workspace & { files: Tables<"files">[] }
}

export const getFileWorkspacesByFileId = async (fileId: string) => {
  const { data: file, error } = await supabase
    .from("files")
    .select(
      `
      id,
      name,
      workspaces (*)
    `
    )
    .eq("id", fileId)
    .single()

  if (!file) {
    throw new Error(error.message)
  }

  return file as typeof file & { workspaces: Tables<"workspaces">[] }
}

export async function indexAttachment(
  id: string,
  provider: "openai" | "local"
) {
  const formData = new FormData()
  formData.append("file_id", id)
  formData.append("embeddingsProvider", provider)
  const response = await fetch("/api/retrieval/process", {
    method: "POST",
    body: formData
  })
  if (!response.ok) throw new Error("Indexing failed")
}

// Display names are not storage paths. Keep Unicode and the real suffix so
// citations, downloads and later re-indexing all identify the same document.
export function attachmentName(name: string, original: string) {
  const suffix =
    original.match(/\.(csv|docx|json|md|markdown|pdf|txt)$/i)?.[0] || ""
  const clean = (name || original).replace(/[\\/]/g, "_").trim()
  const stem =
    suffix && clean.toLowerCase().endsWith(suffix.toLowerCase())
      ? clean.slice(0, -suffix.length)
      : clean
  return (
    Array.from(stem || "document")
      .slice(0, FILE_NAME_MAX - suffix.length)
      .join("") + suffix
  )
}

export const createFile = async (
  file: File,
  fileRecord: TablesInsert<"files">,
  workspaceId: string,
  embeddingsProvider: "openai" | "local"
) => {
  const id = crypto.randomUUID()
  const name = attachmentName(fileRecord.name, file.name)
  // An oversized file or failed transfer must not create a phantom attachment.
  const file_path = await uploadFile(file, {
    name,
    user_id: fileRecord.user_id,
    file_id: id
  })
  const { error } = await supabase.rpc("register_file", {
    workspaceId,
    file: { ...fileRecord, id, file_path, name, tokens: 0 }
  })
  if (error) throw new Error(error.message)
  // A saved file remains available for a manual retry after an index failure.
  await indexAttachment(id, embeddingsProvider).catch(() => undefined)
  return getFileById(id)
}

export const createFileBasedOnExtension = createFile

export const createFiles = async (
  files: TablesInsert<"files">[],
  workspace_id: string
) => {
  const { data: createdFiles, error } = await supabase
    .from("files")
    .insert(files)
    .select("*")

  if (error) {
    throw new Error(error.message)
  }

  await createFileWorkspaces(
    createdFiles.map((file: Tables<"files">) => ({
      user_id: file.user_id,
      file_id: file.id,
      workspace_id
    }))
  )

  return createdFiles
}

export const createFileWorkspace = async (item: {
  user_id: string
  file_id: string
  workspace_id: string
}) => {
  const { data: createdFileWorkspace, error } = await supabase
    .from("file_workspaces")
    .insert([item])
    .select("*")
    .single()

  if (error) {
    throw new Error(error.message)
  }

  return createdFileWorkspace
}

export const createFileWorkspaces = async (
  items: { user_id: string; file_id: string; workspace_id: string }[]
) => {
  const { data: createdFileWorkspaces, error } = await supabase
    .from("file_workspaces")
    .insert(items)
    .select("*")

  if (error) throw new Error(error.message)

  return createdFileWorkspaces
}

export const updateFile = async (
  fileId: string,
  file: TablesUpdate<"files">
) => {
  const { data: updatedFile, error } = await supabase
    .from("files")
    .update(file)
    .eq("id", fileId)
    .select("*")
    .single()

  if (error) {
    throw new Error(error.message)
  }

  return updatedFile
}

export const deleteFile = async (fileId: string) => {
  const { error } = await supabase.from("files").delete().eq("id", fileId)

  if (error) {
    throw new Error(error.message)
  }

  return true
}

export const deleteFileWorkspace = async (
  fileId: string,
  workspaceId: string
) => {
  const { error } = await supabase
    .from("file_workspaces")
    .delete()
    .eq("file_id", fileId)
    .eq("workspace_id", workspaceId)

  if (error) throw new Error(error.message)

  return true
}
