import { act, renderHook, waitFor } from "@testing-library/react"
import { ChatbotUIContext } from "@/context/context"
import {
  loadChatSession,
  useChatSession
} from "@/components/chat/chat-hooks/use-chat-session"
import { getWorkspaceById } from "@/db/workspaces"
import { executeQuery } from "@/lib/local/engine"
import { readDb } from "@/lib/local/store"
import { useContext } from "react"

jest.mock("@/lib/local/store", () => ({ readDb: jest.fn() }))

const savedFetch = global.fetch
const request = jest.fn()
const session = { current: null as string | null }
const controller = { current: null as AbortController | null }
const show = jest.fn()
const tools = jest.fn()
const selected = jest.fn()
const images = jest.fn()
const onSave = jest.fn()
const records = {
  workspaces: [{ id: "home" }],
  assistants: [{ id: "assistant" }],
  assistant_workspaces: [{ workspace_id: "home", assistant_id: "assistant" }],
  assistant_tools: [{ assistant_id: "assistant", tool_id: "tool" }],
  tools: [{ id: "tool" }],
  chats: [
    { id: "a", workspace_id: "home", assistant_id: "assistant" },
    { id: "b", workspace_id: "home" }
  ],
  chat_files: [{ chat_id: "a", file_id: "doc" }],
  files: [{ id: "doc", name: "test.txt" }],
  messages: [
    { chat_id: "a", id: "m2", sequence_number: 1 },
    { chat_id: "b", id: "m3", sequence_number: 0 },
    { chat_id: "a", id: "m1", sequence_number: 0 }
  ],
  message_file_items: [
    { message_id: "m1", file_item_id: "f2" },
    { message_id: "m1", file_item_id: "f2" },
    { message_id: "m1", file_item_id: "f1" },
    { message_id: "m2", file_item_id: "f2" },
    { message_id: "m3", file_item_id: "f3" }
  ],
  file_items: [{ id: "f1" }, { id: "f2" }, { id: "f3" }]
}
function wrapper({ children }: { children: React.ReactNode }) {
  const defaults = useContext(ChatbotUIContext)
  return (
    <ChatbotUIContext.Provider
      value={{
        ...defaults,
        loadedChatRoute: session,
        chatRequest: controller,
        assistants: records.assistants as typeof defaults.assistants,
        setSelectedChat: selected,
        setChatMessages: show,
        setSelectedTools: tools,
        setChatImages: images,
        setChatSettings: onSave
      }}
    >
      {children}
    </ChatbotUIContext.Provider>
  )
}

let waitForA: Promise<void> | null
beforeEach(() => {
  jest.clearAllMocks()
  session.current = null
  controller.current = null
  waitForA = null
  ;(readDb as jest.Mock).mockReturnValue(
    new Proxy(records, {
      get: (target, name: keyof typeof records) => target[name] || []
    })
  )
  global.fetch = request.mockImplementation(async (_url, init) => {
    const body = JSON.parse(init.body)
    if (
      body.table === "messages" &&
      body.filters[0].value === "a" &&
      waitForA
    ) {
      await waitForA
    }
    return { ok: true, json: async () => executeQuery(body) }
  })
})
afterEach(() => {
  global.fetch = savedFetch
})

test("one workspace query resolves collections and assistants without editing source rows", async () => {
  const ws = await getWorkspaceById("home")
  expect(request).toHaveBeenCalledTimes(1)
  expect(ws.assistants).toEqual(records.assistants)
  expect(ws.models).toEqual([])
  expect(records.workspaces[0]).not.toHaveProperty("assistants")
})

test("chat history takes two reads and preserves message order and unique file links", async () => {
  const data = await loadChatSession("home", "a", new AbortController().signal)
  expect(request).toHaveBeenCalledTimes(2)
  expect(data.messages.map(row => [row.message.id, row.fileItems])).toEqual([
    ["m1", ["f1", "f2"]],
    ["m2", ["f2"]]
  ])
  expect(data.items.map(item => item.id)).toEqual(["f1", "f2"])
  expect(data.messages[0].message).not.toHaveProperty("file_items")
  expect(data.chat).not.toHaveProperty("files")
  expect(data.files[0].id).toBe("doc")
})

test("rejects a conversation belonging to a different workspace", async () => {
  await expect(
    loadChatSession("other", "a", new AbortController().signal)
  ).rejects.toThrow()
})

test("switching to B before A resolves never applies A's attachments or messages", async () => {
  let finish!: () => void
  waitForA = new Promise(resolve => {
    finish = resolve
  })
  const { result, rerender } = renderHook(id => useChatSession("home", id), {
    wrapper,
    initialProps: "a"
  })
  expect(result.current.loading).toBe(true)
  rerender("b")
  await waitFor(() => expect(result.current.loading).toBe(false))
  await act(async () => {
    finish()
    await waitForA
  })
  expect(selected).toHaveBeenCalledTimes(1)
  expect(selected).toHaveBeenCalledWith(records.chats[1])
  expect(show).toHaveBeenCalledTimes(1)
  expect(show.mock.calls[0][0][0].message.id).toBe("m3")
  expect(tools).toHaveBeenCalledWith([])
  expect(onSave).toHaveBeenCalledTimes(1)
})

test("warm remount leaves the active stream alone, switching routes cancels it", async () => {
  const pending = new AbortController()
  controller.current = pending
  session.current = "home/a"
  const { rerender, result } = renderHook(id => useChatSession("home", id), {
    wrapper,
    initialProps: "a"
  })
  expect(request).not.toHaveBeenCalled()
  expect(pending.signal.aborted).toBe(false)
  rerender("b")
  expect(pending.signal.aborted).toBe(true)
  await waitFor(() => expect(result.current.loading).toBe(false))
})

test("a rejected read can be retried without a partially applied session", async () => {
  request.mockRejectedValueOnce(new Error("offline"))
  const { result } = renderHook(() => useChatSession("home", "a"), { wrapper })
  await waitFor(() => expect(result.current.failed).toBe(true))
  expect(images).not.toHaveBeenCalled()
  expect(show).not.toHaveBeenCalled()
  act(() => result.current.retry())
  await waitFor(() => expect(result.current.loading).toBe(false))
  expect(result.current.failed).toBe(false)
  expect(tools).toHaveBeenCalledWith(records.tools)
})
