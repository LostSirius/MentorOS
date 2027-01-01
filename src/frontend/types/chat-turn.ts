import type { Tables } from "@/supabase/types"
import type { ChatSettings } from "./chat"

// The browser sends only record revisions, not the whole conversation again.
export interface ChatTurn {
  chatId: string
  workspaceId: string
  newChat?: boolean
  settings?: ChatSettings
  expected: [id: string, updated: string | null][]
  action: "append" | "edit" | "regenerate"
  questionId: string
  prompt: string
  reply: string
  model: string
  assistantId: string | null
  imagePaths: string[]
  fileIds: string[]
  sourceIds: string[]
}

export interface SavedTurn {
  chat: Tables<"chats">
  question: Tables<"messages">
  answer: Tables<"messages">
}
