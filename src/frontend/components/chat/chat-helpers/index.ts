// Only used in use-chat-handler.tsx to keep it clean

import { commitChatTurn } from "@/db/messages"
import { uploadMessageImage } from "@/db/storage/message-images"
import {
  buildFinalMessages,
  adaptMessagesForGoogleGemini
} from "@/lib/build-prompt"
import { consumeReadableStream, throwIfAborted } from "@/lib/consume-stream"
import { ollamaUrl } from "@/lib/models/fetch-models"
import { Tables } from "@/supabase/types"
import {
  ChatFile,
  ChatMessage,
  ChatPayload,
  ChatSettings,
  LLM,
  MessageImage
} from "@/types"
import React from "react"
import { v4 as uuidv4 } from "uuid"

export const validateChatSettings = (
  chatSettings: ChatSettings | null,
  modelData: LLM | undefined,
  profile: Tables<"profiles"> | null,
  selectedWorkspace: Tables<"workspaces"> | null,
  messageContent: string
) => {
  if (!chatSettings) {
    throw new Error("Chat settings not found")
  }

  if (!modelData) {
    throw new Error("Model not found")
  }

  if (!profile) {
    throw new Error("Profile not found")
  }

  if (!selectedWorkspace) {
    throw new Error("Workspace not found")
  }

  if (!messageContent) {
    throw new Error("Message content not found")
  }
}

export const handleRetrieval = async (
  userInput: string,
  newMessageFiles: ChatFile[],
  chatFiles: ChatFile[],
  embeddingsProvider: "openai" | "local",
  sourceCount: number,
  signal?: AbortSignal,
  errorLabel?: (status: number) => string
) => {
  const response = await fetch("/api/retrieval/retrieve", {
    signal,
    method: "POST",
    body: JSON.stringify({
      userInput,
      fileIds: [...newMessageFiles, ...chatFiles]
        .map(file => file.id)
        .filter(id => !String(id).startsWith("loading")),
      embeddingsProvider,
      sourceCount
    })
  })

  if (!response.ok) {
    throw new Error(
      errorLabel?.(response.status) || "Unable to retrieve the selected files"
    )
  }

  const { results } = (await response.json()) as {
    results: Tables<"file_items">[]
  }

  return results
}

export const createTempMessages = (
  messageContent: string,
  chatMessages: ChatMessage[],
  chatSettings: ChatSettings,
  b64Images: string[],
  isRegeneration: boolean,
  setChatMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>,
  selectedAssistant: Tables<"assistants"> | null
) => {
  let tempUserChatMessage: ChatMessage = {
    message: {
      chat_id: "",
      assistant_id: null,
      content: messageContent,
      created_at: "",
      id: uuidv4(),
      image_paths: b64Images,
      model: chatSettings.model,
      role: "user",
      sequence_number: chatMessages.length,
      updated_at: "",
      user_id: ""
    },
    fileItems: []
  }

  let tempAssistantChatMessage: ChatMessage = {
    message: {
      chat_id: "",
      assistant_id: selectedAssistant?.id || null,
      content: "",
      created_at: "",
      id: uuidv4(),
      image_paths: [],
      model: chatSettings.model,
      role: "assistant",
      sequence_number: chatMessages.length + 1,
      updated_at: "",
      user_id: ""
    },
    fileItems: []
  }

  let newMessages = []

  if (isRegeneration) {
    const lastMessageIndex = chatMessages.length - 1
    tempAssistantChatMessage = chatMessages[lastMessageIndex]
    newMessages = chatMessages.map((entry, index) =>
      index === lastMessageIndex
        ? { ...entry, message: { ...entry.message, content: "" } }
        : entry
    )
  } else {
    newMessages = [
      ...chatMessages,
      tempUserChatMessage,
      tempAssistantChatMessage
    ]
  }

  setChatMessages(newMessages)

  return {
    tempUserChatMessage,
    tempAssistantChatMessage
  }
}

export const handleLocalChat = async (
  payload: ChatPayload,
  profile: Tables<"profiles">,
  chatSettings: ChatSettings,
  tempAssistantMessage: ChatMessage,
  newAbortController: AbortController,
  setFirstTokenReceived: React.Dispatch<React.SetStateAction<boolean>>,
  setChatMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>,
  setToolInUse: React.Dispatch<React.SetStateAction<string>>
) => {
  const formattedMessages = await buildFinalMessages(
    payload,
    profile,
    [],
    false
  )

  if (!ollamaUrl) throw new Error("Ollama is not configured.")
  const response = await fetchChatResponse(
    ollamaUrl + "/api/chat",
    {
      model: chatSettings.model,
      messages: formattedMessages,
      options: {
        temperature: payload.chatSettings.temperature
      }
    },
    false,
    newAbortController
  )

  return await processResponse(
    response,
    tempAssistantMessage,
    false,
    newAbortController,
    setFirstTokenReceived,
    setChatMessages,
    setToolInUse
  )
}

export const handleHostedChat = async (
  payload: ChatPayload,
  profile: Tables<"profiles">,
  modelData: LLM,
  tempAssistantChatMessage: ChatMessage,
  newAbortController: AbortController,
  chatImages: MessageImage[],
  setFirstTokenReceived: React.Dispatch<React.SetStateAction<boolean>>,
  setChatMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>,
  setToolInUse: React.Dispatch<React.SetStateAction<string>>
) => {
  const provider =
    modelData.provider === "openai" && profile.use_azure_openai
      ? "azure"
      : modelData.provider

  const draftMessages = await buildFinalMessages(
    payload,
    profile,
    chatImages,
    modelData.imageInput
  )

  let formattedMessages: any[] = []
  if (provider === "google") {
    formattedMessages = await adaptMessagesForGoogleGemini(
      payload,
      draftMessages
    )
  } else {
    formattedMessages = draftMessages
  }

  const apiEndpoint =
    provider === "custom" ? "/api/chat/custom" : `/api/chat/${provider}`

  const requestBody: any = {
    chatSettings: payload.chatSettings,
    messages: formattedMessages,
    customModelId: provider === "custom" ? modelData.hostedId : ""
  }

  if (provider === "supervisor-skills" && payload.apiKey) {
    requestBody.apiKey = payload.apiKey
  }

  const response = await fetchChatResponse(
    apiEndpoint,
    requestBody,
    true,
    newAbortController
  )

  return await processResponse(
    response,
    tempAssistantChatMessage,
    true,
    newAbortController,
    setFirstTokenReceived,
    setChatMessages,
    setToolInUse
  )
}

export const fetchChatResponse = async (
  url: string,
  body: object,
  isHosted: boolean,
  controller: AbortController
) => {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(isHosted ? { Accept: "application/x-ndjson" } : {})
    },
    body: JSON.stringify(body),
    signal: controller.signal
  })
  if (response.status === 404 && !isHosted) {
    throw new Error("Model not found. Check your Ollama installation.")
  }
  return response
}

export const processResponse = async (
  response: Response,
  lastChatMessage: ChatMessage,
  isHosted: boolean,
  controller: AbortController,
  setFirstTokenReceived: React.Dispatch<React.SetStateAction<boolean>>,
  setChatMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>,
  setToolInUse: React.Dispatch<React.SetStateAction<string>>
) => {
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    throw new Error(
      error?.message || "Model request failed (" + response.status + ")"
    )
  }
  if (!response.body) throw new Error("Response body is missing")

  let fullText = ""
  await consumeReadableStream(
    response.body,
    chunk => {
      if (!fullText) {
        setFirstTokenReceived(true)
        setToolInUse("none")
      }
      fullText += chunk
      const content = fullText
      setChatMessages(prev =>
        prev.map(entry =>
          entry.message.id === lastChatMessage.message.id
            ? { ...entry, message: { ...entry.message, content } }
            : entry
        )
      )
    },
    controller.signal,
    !isHosted ||
      response.headers.get("content-type")?.startsWith("application/x-ndjson")
      ? "ndjson"
      : "text"
  )
  if (!fullText.trim()) throw new Error("The model returned an empty reply")
  return fullText
}

// Only commit a completed turn. Edits keep the original question ID and image
// paths. Pending attachments always belong to the next new message.
export async function saveChatTurn({
  chat,
  workspace,
  settings,
  history,
  editIndex,
  regenerate,
  prompt,
  reply,
  images,
  files,
  sources,
  assistant,
  signal
}: {
  chat: Tables<"chats"> | null
  workspace: Tables<"workspaces">
  settings: ChatSettings
  history: ChatMessage[]
  editIndex?: number
  regenerate: boolean
  prompt: string
  reply: string
  images: MessageImage[]
  files: ChatFile[]
  sources: Tables<"file_items">[]
  assistant: Tables<"assistants"> | null
  signal: AbortSignal
}) {
  const chatId = chat?.id ?? uuidv4()
  const prior = regenerate ? history.length - 2 : editIndex
  const questionId = prior === undefined ? uuidv4() : history[prior].message.id
  const savedImages = await Promise.all(
    images.map(async image => {
      if (!image.file) throw new Error("Missing image attachment")
      const path = [workspace.user_id, chatId, questionId, uuidv4()].join("/")
      await uploadMessageImage(path, image.file)
      return { ...image, messageId: questionId, path }
    })
  )
  throwIfAborted(signal)
  const saved = await commitChatTurn({
    chatId,
    workspaceId: workspace.id,
    newChat: !chat,
    settings,
    expected: history.map(({ message }) => [
      message.id,
      message.updated_at ?? null
    ]),
    action: regenerate
      ? "regenerate"
      : editIndex === undefined
        ? "append"
        : "edit",
    questionId,
    prompt,
    reply,
    model: settings.model,
    assistantId: assistant?.id ?? null,
    imagePaths: savedImages.map(image => image.path),
    fileIds: files.map(file => file.id),
    sourceIds: sources.map(item => item.id)
  })
  const messages: ChatMessage[] = [
    ...history.slice(0, prior ?? history.length),
    {
      message: saved.question,
      fileItems: prior === undefined ? [] : history[prior].fileItems
    },
    { message: saved.answer, fileItems: sources.map(item => item.id) }
  ]
  return { chat: saved.chat, messages, savedImages }
}
