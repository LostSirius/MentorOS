import { supabase } from "@/lib/supabase/browser-client"
import { Tables, TablesInsert } from "@/supabase/types"

// Only detach the file from future turns. The underlying document and past
// message citations remain in the workspace.
export async function detachChatFile(chatId: string, fileId: string) {
  const { error } = await supabase
    .from("chat_files")
    .delete()
    .eq("chat_id", chatId)
    .eq("file_id", fileId)
  if (error) throw new Error(error.message)
}

export const getChatFilesByChatId = async (chatId: string) => {
  const { data: chatFiles, error } = await supabase
    .from("chats")
    .select(
      `
      id, 
      name, 
      files (*)
    `
    )
    .eq("id", chatId)
    .single()

  if (!chatFiles) {
    throw new Error(error.message)
  }

  return chatFiles as typeof chatFiles & { files: Tables<"files">[] }
}

export const createChatFile = async (chatFile: TablesInsert<"chat_files">) => {
  const { data: createdChatFile, error } = await supabase
    .from("chat_files")
    .insert(chatFile)
    .select("*")

  if (!createdChatFile) {
    throw new Error(error.message)
  }

  return createdChatFile
}

export const createChatFiles = async (
  chatFiles: TablesInsert<"chat_files">[]
) => {
  const { data: createdChatFiles, error } = await supabase
    .from("chat_files")
    .insert(chatFiles)
    .select("*")

  if (!createdChatFiles) {
    throw new Error(error.message)
  }

  return createdChatFiles
}
