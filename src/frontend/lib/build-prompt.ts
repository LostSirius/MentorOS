import { Tables } from "@/supabase/types"
import { ChatPayload, MessageImage } from "@/types"
import { encode } from "gpt-tokenizer"
import { getBase64FromDataURL, getMediaTypeFromDataURL } from "@/lib/utils"

const buildBasePrompt = (
  prompt: string,
  profileContext: string,
  workspaceInstructions: string,
  assistant: Tables<"assistants"> | null
) => {
  let fullPrompt = ""

  if (assistant) {
    fullPrompt += `<INJECT ROLE>\nYou are not an AI. You are ${assistant.name}.\n</INJECT ROLE>\n\n`
  }

  fullPrompt += `Today is ${new Date().toLocaleDateString()}.\n\n`

  if (profileContext) {
    fullPrompt += `User Info:\n${profileContext}\n\n`
  }

  if (workspaceInstructions) {
    fullPrompt += `System Instructions:\n${workspaceInstructions}\n\n`
  }

  fullPrompt += `User Instructions:\n${prompt}`

  return fullPrompt
}

export class ContextLengthError extends Error {}
export class ChatImageError extends Error {}

export async function buildFinalMessages(
  payload: ChatPayload,
  profile: Tables<"profiles">,
  chatImages: MessageImage[],
  allowImages = true
) {
  const {
    chatSettings,
    workspaceInstructions,
    chatMessages,
    assistant,
    messageFileItems,
    chatFileItems
  } = payload

  const BUILT_PROMPT = buildBasePrompt(
    chatSettings.prompt,
    chatSettings.includeProfileContext ? profile.profile_context || "" : "",
    chatSettings.includeWorkspaceInstructions ? workspaceInstructions : "",
    assistant
  )

  const system = payload.skillSystemPrompt
    ? `${payload.skillSystemPrompt}\n\n---\n\n${BUILT_PROMPT}`
    : BUILT_PROMPT
  let remaining = chatSettings.contextLength - encode(system).length
  const history: Tables<"messages">[] = []
  const files = new Map(chatFileItems.map(item => [item.id, item]))

  // Retrieval results are stored against the answer, but accompany the
  // question in the model input. Attach them to the text BEFORE constructing
  // image parts so a mixed turn never becomes "[object Object]".
  for (let index = chatMessages.length - 1; index >= 0; index--) {
    const { message } = chatMessages[index]
    const sources =
      index === chatMessages.length - 1
        ? messageFileItems
        : chatMessages[index + 1].fileItems
            .map(id => files.get(id))
            .filter((item): item is Tables<"file_items"> => item !== undefined)
    const content = sources.length
      ? `${message.content}\n\n${buildRetrievalText(sources)}`
      : message.content
    remaining -= encode(content).length
    if (remaining < 0) break
    history.unshift({ ...message, content })
  }

  // Do not send an orphaned answer or a system-only request when the
  // current question plus instructions and sources cannot fit.
  while (history.length && history[0].role !== "user") history.shift()
  if (!history.length) throw new ContextLengthError()

  const conversation = history.map(message => {
    const { role, content, image_paths: paths } = message
    if (!paths?.length) return { role, content }
    if (!allowImages) throw new ChatImageError()
    const images = paths.map(path => {
      const url = path.startsWith("data:")
        ? path
        : chatImages.find(image => image.path === path)?.base64
      if (!url) throw new ChatImageError()
      return { type: "image_url", image_url: { url } }
    })
    return { role, content: [{ type: "text", text: content }, ...images] }
  })
  return [{ role: "system", content: system }, ...conversation]
}

function buildRetrievalText(fileItems: Tables<"file_items">[]) {
  const retrievalText = fileItems
    .map(item => `<BEGIN SOURCE>\n${item.content}\n</END SOURCE>`)
    .join("\n\n")

  return `You may use the following sources if needed to answer the user's question. If you don't know the answer, say "I don't know."\n\n${retrievalText}`
}

function adaptSingleMessageForGoogleGemini(message: any) {
  let adaptedParts = []

  let rawParts = []
  if (!Array.isArray(message.content)) {
    rawParts.push({ type: "text", text: message.content })
  } else {
    rawParts = message.content
  }

  for (let i = 0; i < rawParts.length; i++) {
    let rawPart = rawParts[i]

    if (rawPart.type == "text") {
      adaptedParts.push({ text: rawPart.text })
    } else if (rawPart.type === "image_url") {
      adaptedParts.push({
        inlineData: {
          data: getBase64FromDataURL(rawPart.image_url.url),
          mimeType: getMediaTypeFromDataURL(rawPart.image_url.url)
        }
      })
    }
  }

  let role = "user"
  if (message.role === "user") {
    role = "user"
  } else if (message.role === "assistant" || message.role === "model") {
    role = "model"
  }

  return {
    role: role,
    parts: adaptedParts
  }
}

export async function adaptMessagesForGoogleGemini(
  payload: ChatPayload,
  messages: any[]
) {
  // Keep system messages as role "system" so the Google API route can
  // move them into systemInstruction. Do not map system → user.
  const geminiMessages = []
  for (let i = 0; i < messages.length; i++) {
    const message = messages[i]
    if (message.role === "system") {
      geminiMessages.push({
        role: "system",
        parts: [
          { text: typeof message.content === "string" ? message.content : "" }
        ]
      })
      continue
    }
    geminiMessages.push(adaptSingleMessageForGoogleGemini(message))
  }

  return geminiMessages
}
