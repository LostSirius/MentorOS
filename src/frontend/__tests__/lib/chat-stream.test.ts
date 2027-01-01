/** @jest-environment node */
import {
  consumeReadableStream,
  IncompleteReplyError
} from "@/lib/consume-stream"
import { chatStream, compatibleStream } from "@/lib/server/chat-stream"

const request = (records = true) =>
  new Request("http://localhost/api/chat/openai", {
    headers: { Accept: records ? "application/x-ndjson" : "text/plain" }
  })
function reply(reason = "stop") {
  const chunks: unknown[] = [
    { choices: [] },
    { choices: [{ delta: {} }] },
    { choices: [{ delta: { content: "A\n中文🌏" } }] },
    { choices: [] }
  ]
  if (reason && reason !== "[DONE]")
    chunks.push({ choices: [{ delta: {}, finish_reason: reason }] })
  const events = chunks
    .map(value => "data: " + JSON.stringify(value) + "\r\n\r\n")
    .join("")
  const bytes = new TextEncoder().encode(
    events + (reason === "[DONE]" ? "data: [DONE]\n\n" : "")
  )
  return new Response(
    new ReadableStream({
      start(controller) {
        for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
        controller.close()
      }
    })
  )
}
async function read(res: Response, output: string[]) {
  await consumeReadableStream(
    res.body!,
    text => output.push(text),
    new AbortController().signal,
    "ndjson"
  )
}

it("returns the same unaltered text to both workspace and legacy clients", async () => {
  const legacy = compatibleStream(request(false), reply())
  expect(await legacy.text()).toBe("A\n中文🌏")
  const current = compatibleStream(request(), reply())
  const output: string[] = []
  await read(current, output)
  expect(output).toEqual(["A\n中文🌏"])
})

it("recognizes a gateway's standalone [DONE] across byte boundaries", async () => {
  const output: string[] = []
  await read(compatibleStream(request(), reply("[DONE]")), output)
  expect(output).toEqual(["A\n中文🌏"])
})

it("releases the upstream connection at [DONE] without waiting for EOF", async () => {
  const cancel = jest.fn()
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(
        new TextEncoder().encode(
          'data: {"choices":[{"delta":{"content":"Complete"}}]}\n\ndata: [DONE]\n\n'
        )
      )
    },
    cancel
  })
  const output: string[] = []
  await read(compatibleStream(request(), { body }), output)
  expect(output).toEqual(["Complete"])
  await new Promise(resolve => setImmediate(resolve))
  expect(cancel).toHaveBeenCalledTimes(1)
})

it.each([
  "",
  "length",
  "max_tokens",
  "model_context_window_exceeded",
  "MAX_TOKENS",
  "content_filter"
])("does not acknowledge %s as a finished reply", async reason => {
  const output: string[] = []
  await expect(
    read(compatibleStream(request(), reply(reason)), output)
  ).rejects.toBeInstanceOf(IncompleteReplyError)
  expect(output).toEqual(["A\n中文🌏"])
})

it("drops a provider exception after the first token and releases a cancelled iterator", async () => {
  async function* failure() {
    yield "visible"
    throw new Error("PRIVATE_PROVIDER_TEXT")
  }
  const response = chatStream(request(), failure(), text => ({ text }))
  const wire = await response.text()
  expect(wire).toContain("visible")
  expect(wire).toContain("incomplete")
  expect(wire).not.toContain("PRIVATE")
  const closed = jest.fn()
  async function* pending() {
    try {
      yield "a"
      yield "b"
      yield "c"
    } finally {
      closed()
    }
  }
  const stream = chatStream(request(), pending(), text => ({
    text
  })).body!.getReader()
  await stream.read()
  await stream.cancel()
  expect(closed).toHaveBeenCalledTimes(1)
})
