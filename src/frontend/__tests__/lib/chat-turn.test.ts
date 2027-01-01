/** @jest-environment node */
import type { ChatTurn } from "@/types/chat-turn"
import { LOCAL_USER_ID, LOCAL_WORKSPACE_ID } from "@/lib/local/constants"
import { executeQuery } from "@/lib/local/engine"
import { readDb, writeDb, type LocalDatabase } from "@/lib/local/store"

jest.mock("@/lib/local/store", () => ({
  readDb: jest.fn(),
  writeDb: jest.fn()
}))

describe("one local transaction per chat turn", () => {
  const turn: ChatTurn = {
    chatId: "chat-1",
    workspaceId: LOCAL_WORKSPACE_ID,
    settings: {
      model: "gpt-4o",
      prompt: "",
      temperature: 0,
      contextLength: 4096,
      includeProfileContext: false,
      includeWorkspaceInstructions: false,
      embeddingsProvider: "openai"
    },
    expected: [],
    action: "append",
    questionId: "first",
    prompt: "hello",
    reply: "reply",
    model: "gpt-4o",
    assistantId: null,
    imagePaths: ["photo"],
    fileIds: ["doc", "doc"],
    sourceIds: ["a", "a"]
  }
  let disk: LocalDatabase
  const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value))
  const run = (args: ChatTurn) =>
    executeQuery({
      table: "messages",
      action: "rpc",
      rpcName: "commit_chat_turn",
      rpcArgs: args
    })
  const next = (patch: Partial<ChatTurn> = {}): ChatTurn => ({
    ...turn,
    settings: undefined,
    imagePaths: [],
    fileIds: [],
    sourceIds: ["b"],
    questionId: "second",
    prompt: "next",
    reply: "next answer",
    expected: disk.messages
      .filter(row => row.chat_id === turn.chatId)
      .map(row => [row.id, row.updated_at ?? null]),
    ...patch
  })

  beforeEach(() => {
    jest.clearAllMocks()
    disk = {
      workspaces: [{ id: LOCAL_WORKSPACE_ID, user_id: LOCAL_USER_ID }],
      chats: [],
      messages: [],
      chat_files: [],
      message_file_items: []
    } as unknown as LocalDatabase
    jest.mocked(readDb).mockImplementation(() => copy(disk))
    jest.mocked(writeDb).mockImplementation(db => {
      disk = copy(db)
    })
  })

  it("saves the chat, both messages, distinct source and file links in a single write", () => {
    const { data, error } = run(turn)
    expect(error).toBeNull()
    expect(writeDb).toHaveBeenCalledTimes(1)
    expect(disk.chats).toEqual([data.chat])
    expect(data.chat).toMatchObject({
      temperature: 0,
      include_profile_context: false
    })
    expect(disk.messages).toEqual([data.question, data.answer])
    expect(data.question.image_paths).toEqual(["photo"])
    expect(disk.chat_files).toHaveLength(1)
    expect(disk.message_file_items).toEqual([
      expect.objectContaining({
        message_id: data.answer.id,
        file_item_id: "a"
      })
    ])
  })

  it("replaces only the selected suffix and its references, keeping images and other chats", () => {
    run(turn)
    run(next())
    run({
      ...turn,
      chatId: "other",
      questionId: "third",
      sourceIds: ["other-source"]
    })
    const other = copy(disk.messages.slice(-2))
    const { data, error } = run(
      next({
        action: "edit",
        questionId: "first",
        prompt: "edited",
        sourceIds: ["new"]
      })
    )
    expect(error).toBeNull()
    expect(disk.messages).toEqual([...other, data.question, data.answer])
    expect(data.question).toMatchObject({
      id: "first",
      content: "edited",
      image_paths: ["photo"]
    })
    expect(data.answer.sequence_number).toBe(1)
    expect(disk.message_file_items.map(link => link.file_item_id)).toEqual([
      "other-source",
      "new"
    ])
    expect(writeDb).toHaveBeenCalledTimes(4)
  })

  it("commits the selected model and retrieval provider only with a successful turn", () => {
    run(turn)
    const request = next({
      newChat: false,
      model: "fixture-v2",
      settings: {
        ...turn.settings!,
        model: "fixture-v2",
        temperature: 0.3,
        contextLength: 8192,
        embeddingsProvider: "local"
      }
    })
    expect(run({ ...request, reply: "" }).error).toBeTruthy()
    expect(disk.chats[0].model).toBe(turn.model)
    expect(run(request).error).toBeNull()
    expect(disk.chats[0]).toMatchObject({
      model: "fixture-v2",
      temperature: 0.3,
      context_length: 8192,
      embeddings_provider: "local",
      name: turn.prompt
    })
    expect(disk.messages.map(row => row.model)).toEqual([
      turn.model,
      turn.model,
      "fixture-v2",
      "fixture-v2"
    ])
    expect(
      run({ ...request, chatId: "deleted", expected: [] }).error?.code
    ).toBe("CHAT_CHANGED")
    expect(writeDb).toHaveBeenCalledTimes(2)
  })

  it("rejects concurrent appends, stale edits, and stale retries without modifying the file", () => {
    run(turn)
    const stale = next({ action: "edit", questionId: "first" })
    const append = next()
    run(append)
    const regenerate = next({ action: "regenerate", reply: "new reply" })
    expect(run(regenerate).data.answer.content).toBe("new reply")
    const before = copy(disk)
    for (const request of [stale, append, regenerate, turn]) {
      expect(run(request).error?.code).toBe("CHAT_CHANGED")
    }
    expect(writeDb).toHaveBeenCalledTimes(3)
    expect(disk).toEqual(before)
  })

  it.each([
    { action: "edit", questionId: "missing" },
    { action: "edit", questionId: "first", imagePaths: ["other"] },
    { workspaceId: "wrong" },
    { chatId: "deleted", expected: [] },
    { action: "regenerate", questionId: "first", prompt: "different" },
    { reply: "  " },
    { prompt: "" },
    { fileIds: [3] },
    { questionId: "first" }
  ])("never commits an invalid turn %j", patch => {
    run(turn)
    expect(run(next(patch as Partial<ChatTurn>)).error).toBeTruthy()
    expect(writeDb).toHaveBeenCalledTimes(1)
  })

  it("does not expose partial changes on a storage failure", () => {
    run(turn)
    const before = copy(disk)
    jest.mocked(writeDb).mockImplementationOnce(() => {
      throw new Error("Disk full")
    })
    expect(() => run(next({ action: "edit", questionId: "first" }))).toThrow(
      "Disk full"
    )
    expect(disk).toEqual(before)
  })
})
