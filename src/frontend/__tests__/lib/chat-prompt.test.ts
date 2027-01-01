/** @jest-environment node */
import {
  adaptMessagesForGoogleGemini,
  buildFinalMessages,
  ChatImageError,
  ContextLengthError
} from "@/lib/build-prompt"
import type { Tables } from "@/supabase/types"
import type { ChatMessage, ChatPayload } from "@/types"

const profile = { profile_context: "Research notes" } as Tables<"profiles">
const image = "data:image/png;base64,QUJD"
const turn = (
  content: string,
  role = "user",
  images: string[] = [],
  fileItems: string[] = []
): ChatMessage => ({
  message: { role, content, image_paths: images } as Tables<"messages">,
  fileItems
})
const source = {
  id: "source",
  content: "Verified source"
} as Tables<"file_items">
const payload = (chatMessages: ChatMessage[]): ChatPayload => ({
  chatMessages,
  assistant: null,
  chatFileItems: [],
  messageFileItems: [],
  workspaceInstructions: "",
  chatSettings: {
    contextLength: 4096,
    temperature: 0,
    model: "fixture",
    includeProfileContext: true,
    includeWorkspaceInstructions: true,
    embeddingsProvider: "local",
    prompt: "Example"
  }
})

it("preserves the question, image and retrieved text together for a single turn", async () => {
  const request = payload([turn("Describe the image", "user", [image])])
  request.messageFileItems = [source]
  const messages = await buildFinalMessages(request, profile, [])
  expect(messages[1].content).toEqual([
    {
      type: "text",
      text: expect.stringMatching(/Describe the image[\s\S]+Verified source/)
    },
    { type: "image_url", image_url: { url: image } }
  ])
  expect(JSON.stringify(messages)).not.toContain("[object Object]")
  const gemini = await adaptMessagesForGoogleGemini(request, messages)
  expect(gemini[1].parts).toContainEqual({
    inlineData: { data: "QUJD", mimeType: "image/png" }
  })
  expect(request.chatMessages[0].message.content).toBe("Describe the image")
})

it("recovers a past image and only binds its own earlier citations", async () => {
  const request = payload([
    turn("Earlier", "user", ["attachment"]),
    turn("Response", "assistant", [], [source.id, "gone"]),
    turn("Follow up")
  ])
  request.chatFileItems = [source]
  const images = [{ path: "attachment", base64: image }] as Parameters<
    typeof buildFinalMessages
  >[2]
  const messages = await buildFinalMessages(request, profile, images)
  expect(JSON.stringify(messages[1])).toContain(image)
  expect(JSON.stringify(messages[1])).toContain("Verified source")
  expect(messages.at(-1)?.content).toBe("Follow up")
  await expect(buildFinalMessages(request, profile, [])).rejects.toThrow(
    ChatImageError
  )
  await expect(
    buildFinalMessages(request, profile, images, false)
  ).rejects.toThrow(ChatImageError)
})

it.each(["question", "sources", "instructions", "skill"])(
  "rejects an overlong %s without dropping the actual question",
  async kind => {
    const large = "word ".repeat(140)
    const data = payload([turn(kind === "question" ? large : "Question")])
    data.chatSettings.contextLength = 96
    if (kind === "sources")
      data.messageFileItems = [{ ...source, content: large }]
    if (kind === "instructions") data.workspaceInstructions = large
    if (kind === "skill") data.skillSystemPrompt = large
    await expect(buildFinalMessages(data, profile, [])).rejects.toThrow(
      ContextLengthError
    )
  }
)

it("trims complete rounds while retaining the latest question", async () => {
  const data = payload([
    turn("word ".repeat(160)),
    turn("Orphan", "assistant"),
    turn("Latest")
  ])
  data.chatSettings.contextLength = 85
  const messages = await buildFinalMessages(data, profile, [])
  expect(messages.map(m => m.role)).toEqual(["system", "user"])
  expect(messages.at(-1)?.content).toBe("Latest")
})
