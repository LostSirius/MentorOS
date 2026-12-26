import { throwIfAborted } from "@/lib/consume-stream"
import { ChatbotUIContext } from "@/context/context"
import { ChatDraftContext } from "@/context/chat-draft-context"
import { getAssistantToolsByAssistantId } from "@/db/assistant-tools"
import { getChatById } from "@/db/chats"
import { getMessagesByChatId } from "@/db/messages"
import { getMessageImageFromStorage } from "@/db/storage/message-images"
import { convertBlobToBase64 } from "@/lib/blob-to-b64"
import type { Tables } from "@/supabase/types"
import type { ChatSettings, MessageImage } from "@/types"
import { useContext, useEffect, useReducer, useRef, useState } from "react"

async function loadImage(
  messageId: string,
  path: string,
  signal: AbortSignal
): Promise<MessageImage> {
  let url = ""
  let base64 = ""
  try {
    url = (await getMessageImageFromStorage(path)) || ""
    if (url) {
      const response = await fetch(url, { signal })
      if (response.ok) base64 = await convertBlobToBase64(await response.blob())
    }
  } catch (error) {
    // A missing attachment should not hide the rest of a conversation.
    if (signal.aborted) throw error
  }
  return { messageId, path, url, base64, file: null }
}

export async function loadChatSession(
  workspaceId: string,
  chatId: string,
  signal: AbortSignal
) {
  const [record, rows] = await Promise.all([
    getChatById(chatId),
    getMessagesByChatId(chatId)
  ])
  if (!record || record.workspace_id !== workspaceId) {
    throw new Error("Conversation not found in this workspace")
  }
  throwIfAborted(signal)
  const { files, ...chat } = record
  const items = new Map<string, Tables<"file_items">>()
  const messages = rows.map(({ file_items, ...message }) => {
    for (const item of file_items) items.set(item.id, item)
    return { message, fileItems: file_items.map(item => item.id) }
  })
  const images = await Promise.all(
    rows.flatMap(row =>
      (row.image_paths ?? []).map(path => loadImage(row.id, path, signal))
    )
  )
  return { chat, files, messages, images, items: Array.from(items.values()) }
}

export function useChatSession(workspaceId: string, chatId?: string) {
  const {
    chatRequest,
    loadedChatRoute,
    assistants,
    setSelectedChat,
    setChatSettings,
    setChatMessages,
    setChatImages,
    setChatFileItems,
    setChatFiles,
    setSelectedAssistant,
    setSelectedTools,
    setUseRetrieval,
    setShowFilesDisplay,
    setIsGenerating,
    setFirstTokenReceived,
    setToolInUse,
    setNewMessageImages,
    setNewMessageFiles
  } = useContext(ChatbotUIContext)
  const { setUserInput } = useContext(ChatDraftContext)
  const route = workspaceId + "/" + (chatId ?? "")
  const [ready, setReady] = useState(loadedChatRoute.current)
  const [failure, setFailure] = useState<string | null>(null)
  const [attempt, retry] = useReducer(n => n + 1, 0)
  const currentAssistants = useRef(assistants)
  useEffect(() => {
    currentAssistants.current = assistants
  }, [assistants])

  useEffect(() => {
    setFailure(null)
    // A locale change remounts the route but must keep the same draft and stream.
    if (loadedChatRoute.current === route) {
      setReady(route)
      return
    }
    if (loadedChatRoute.current !== null) {
      chatRequest.current?.abort()
      chatRequest.current = null
      setIsGenerating(false)
      setFirstTokenReceived(false)
      setToolInUse("none")
      setUserInput("")
      setNewMessageFiles([])
      setNewMessageImages([])
    }
    if (!chatId) {
      if (loadedChatRoute.current !== null) {
        setSelectedTools([])
        setSelectedAssistant(null)
        setSelectedChat(null)
        setChatMessages([])
        setChatImages([])
        setChatFiles([])
        setChatFileItems([])
        setShowFilesDisplay(false)
      }
      loadedChatRoute.current = route
      setReady(route)
      return
    }

    const controller = new AbortController()
    const { signal } = controller
    setReady(null)
    async function open(id: string) {
      const result = await loadChatSession(workspaceId, id, signal)
      if (signal.aborted) return
      const { chat, images, items, files, messages } = result
      const assistant = currentAssistants.current.find(
        a => a.id === chat.assistant_id
      )
      const tools = assistant
        ? (await getAssistantToolsByAssistantId(assistant.id)).tools
        : []
      // Commit a complete snapshot only while this route is still current.
      if (signal.aborted) return
      setSelectedAssistant(assistant ?? null)
      setSelectedTools(tools)
      setChatImages(images)
      setChatFileItems(items)
      setChatFiles(
        files.map(({ id, name, type }) => ({ id, name, type, file: null }))
      )
      setShowFilesDisplay(files.length > 0)
      setUseRetrieval(true)
      setChatMessages(messages)
      setSelectedChat(chat)
      setChatSettings({
        model: chat.model as ChatSettings["model"],
        prompt: chat.prompt,
        temperature: chat.temperature,
        contextLength: chat.context_length,
        includeProfileContext: chat.include_profile_context,
        includeWorkspaceInstructions: chat.include_workspace_instructions,
        embeddingsProvider:
          chat.embeddings_provider as ChatSettings["embeddingsProvider"]
      })
      loadedChatRoute.current = route
      setReady(route)
    }
    void open(chatId).catch(() => {
      if (!signal.aborted) setFailure(route)
    })
    return () => controller.abort()
  }, [
    chatId,
    route,
    workspaceId,
    attempt,
    loadedChatRoute,
    chatRequest,
    setIsGenerating,
    setFirstTokenReceived,
    setToolInUse,
    setUserInput,
    setNewMessageFiles,
    setNewMessageImages,
    setChatImages,
    setChatFileItems,
    setChatFiles,
    setSelectedAssistant,
    setSelectedTools,
    setShowFilesDisplay,
    setUseRetrieval,
    setChatMessages,
    setSelectedChat,
    setChatSettings
  ])

  return { loading: ready !== route, failed: failure === route, retry }
}
