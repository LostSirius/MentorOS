import { randomUUID } from "crypto"
import type { ChatTurn } from "@/types/chat-turn"
import { LOCAL_USER_ID } from "./constants"
import type { LocalDatabase } from "./store"

const conflict = () => ({
  data: null,
  error: {
    code: "CHAT_CHANGED",
    message: "Conversation changed. Reload before retrying."
  }
})

const invalid = () => ({
  data: null,
  error: { code: "INVALID_TURN", message: "Invalid chat turn." }
})

const text = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0

const strings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(text)

// Runs synchronously between readDb and writeDb. Validate every precondition
// before touching the snapshot, including changes made by another tab.
export function applyChatTurn(db: LocalDatabase, turn: ChatTurn) {
  const { chatId, workspaceId, expected, action, questionId, settings } = turn
  if (
    !text(chatId) ||
    !text(workspaceId) ||
    !text(questionId) ||
    !text(turn.prompt) ||
    !text(turn.reply) ||
    !text(turn.model) ||
    (turn.newChat !== undefined && typeof turn.newChat !== "boolean") ||
    !Array.isArray(expected) ||
    !strings(turn.imagePaths) ||
    !strings(turn.fileIds) ||
    !strings(turn.sourceIds) ||
    !(turn.assistantId === null || text(turn.assistantId)) ||
    !["append", "edit", "regenerate"].includes(action)
  )
    return invalid()

  const user_id = LOCAL_USER_ID
  const existing = db.chats.find(row => row.id === chatId)
  if (!db.workspaces.some(w => w.id === workspaceId && w.user_id === user_id))
    return conflict()
  // Older clients supplied settings only for the first turn. An explicit
  // creation flag lets a later successful turn save changes without
  // recreating a conversation deleted in another tab.
  const creating = turn.newChat ?? !!settings
  if (creating) {
    if (existing || !settings || action !== "append" || expected.length)
      return conflict()
  } else if (
    !existing ||
    existing.user_id !== user_id ||
    existing.workspace_id !== workspaceId
  ) {
    return conflict()
  }
  if (settings) {
    if (
      settings.model !== turn.model ||
      typeof settings.prompt !== "string" ||
      !Number.isFinite(settings.temperature) ||
      !Number.isFinite(settings.contextLength) ||
      typeof settings.includeProfileContext !== "boolean" ||
      typeof settings.includeWorkspaceInstructions !== "boolean" ||
      !["local", "openai"].includes(settings.embeddingsProvider)
    )
      return invalid()
  }
  const history = db.messages
    .filter(row => row.chat_id === chatId)
    .sort((a, b) => a.sequence_number - b.sequence_number)
  if (
    history.length !== expected.length ||
    history.some(
      (row, i) =>
        row.user_id !== user_id ||
        !text(row.id) ||
        row.id !== expected[i]?.[0] ||
        (row.updated_at ?? null) !== expected[i]?.[1] ||
        !Number.isSafeInteger(row.sequence_number)
    )
  )
    return conflict()

  const index = history.findIndex(row => row.id === questionId)
  const previous = history[index]
  const last = history[history.length - 1]
  if (action === "append") {
    if (db.messages.some(row => row.id === questionId)) return conflict()
  } else {
    if (
      previous?.role !== "user" ||
      turn.imagePaths.length ||
      turn.fileIds.length
    )
      return invalid()
    if (
      action === "regenerate" &&
      (index !== history.length - 2 ||
        last?.role !== "assistant" ||
        previous.content !== turn.prompt)
    )
      return conflict()
  }

  const now = new Date().toISOString()
  const chat: LocalDatabase["chats"][number] = existing ?? {
    id: chatId,
    user_id,
    workspace_id: workspaceId,
    created_at: now,
    folder_id: null,
    assistant_id: turn.assistantId,
    sharing: "private",
    model: turn.model,
    name: turn.prompt.slice(0, 100),
    prompt: settings!.prompt,
    context_length: settings!.contextLength,
    temperature: settings!.temperature,
    include_profile_context: settings!.includeProfileContext,
    include_workspace_instructions: settings!.includeWorkspaceInstructions,
    embeddings_provider: settings!.embeddingsProvider
  }
  const base = {
    chat_id: chatId,
    user_id,
    created_at: now,
    updated_at: null,
    model: turn.model,
    image_paths: []
  }
  const question =
    action === "append"
      ? {
          ...base,
          id: questionId,
          role: "user",
          assistant_id: null,
          content: turn.prompt,
          sequence_number: last ? last.sequence_number + 1 : 0,
          image_paths: turn.imagePaths
        }
      : action === "edit"
        ? {
            ...previous,
            content: turn.prompt,
            model: turn.model,
            updated_at: now
          }
        : previous
  const answer = {
    ...base,
    id: randomUUID(),
    role: "assistant",
    assistant_id: turn.assistantId,
    content: turn.reply,
    sequence_number: question.sequence_number + 1
  }

  // Keep the original question ID and its images on edit. Replacing an answer
  // gives it a new revision even if two writes share a clock tick.
  const removed = new Set(
    history
      .slice(action === "append" ? history.length : index + 1)
      .map(row => row.id)
  )
  db.messages = db.messages.filter(
    row =>
      row.chat_id !== chatId || (!removed.has(row.id) && row.id !== questionId)
  )
  db.messages.push(question, answer)
  db.message_file_items = db.message_file_items.filter(
    row => !removed.has(row.message_id)
  )
  const link = { user_id, created_at: now, updated_at: null }
  for (const file_item_id of new Set(turn.sourceIds)) {
    db.message_file_items.push({ ...link, message_id: answer.id, file_item_id })
  }
  const linked = new Set(
    db.chat_files.filter(row => row.chat_id === chatId).map(row => row.file_id)
  )
  for (const file_id of new Set(turn.fileIds)) {
    if (!linked.has(file_id))
      db.chat_files.push({ ...link, chat_id: chatId, file_id })
  }
  chat.updated_at = now
  if (existing && settings) {
    chat.model = settings.model
    chat.prompt = settings.prompt
    chat.context_length = settings.contextLength
    chat.temperature = settings.temperature
    chat.include_profile_context = settings.includeProfileContext
    chat.include_workspace_instructions = settings.includeWorkspaceInstructions
    chat.embeddings_provider = settings.embeddingsProvider
  }
  if (!existing) db.chats.push(chat)
  return { data: { chat, question, answer }, error: null }
}
