/** @jest-environment node */
import { consumeReadableStream } from "@/lib/consume-stream"

function chunks(...parts: Uint8Array[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const part of parts) controller.enqueue(part)
      controller.close()
    }
  })
}

const encode = (text: string) => new TextEncoder().encode(text)

test("Ollama records survive every byte boundary, CRLF and no final newline", async () => {
  const bytes = encode(
    '{"message":{"content":"分词"}}\r\n\n{"message":{"content":"🌏"}}\n{"done":true}'
  )
  for (let i = 0; i <= bytes.length; i++) {
    let text = ""
    await consumeReadableStream(
      chunks(bytes.slice(0, i), bytes.slice(i)),
      part => {
        text += part
      },
      new AbortController().signal,
      "ndjson"
    )
    expect(text).toBe("分词🌏")
  }
})

test("hosted responses preserve line breaks and UTF-8 across chunks", async () => {
  const bytes = encode("A\n你好，世界")
  const output: string[] = []
  await consumeReadableStream(
    chunks(...Array.from(bytes, b => Uint8Array.of(b))),
    chunk => output.push(chunk),
    new AbortController().signal
  )
  expect(output.join("")).toBe("A\n你好，世界")
})

test.each([
  '{"message":',
  '{"error":"offline"}',
  "{}",
  '{"message":{"content":"partial"},"done":false}\n',
  '{"message":{"content":"partial"},"done":true,"done_reason":"length"}',
  '{"done":true}\n{"message":{"content":"extra"}}'
])(
  "does not treat a broken or failed model record as a successful reply",
  async record => {
    const stream = chunks(encode(record))
    await expect(
      consumeReadableStream(
        stream,
        jest.fn(),
        new AbortController().signal,
        "ndjson"
      )
    ).rejects.toThrow()
    expect(stream.locked).toBe(false)
  }
)

test("abort cancels an outstanding read and releases the stream", async () => {
  const cancel = jest.fn()
  const stream = new ReadableStream<Uint8Array>({ cancel })
  const controller = new AbortController()
  const done = consumeReadableStream(stream, jest.fn(), controller.signal)
  controller.abort()
  await expect(done).rejects.toHaveProperty("name", "AbortError")
  expect(cancel).toHaveBeenCalledTimes(1)
  expect(stream.locked).toBe(false)
})

test("does not swallow transport failures after partial text", async () => {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encode("partial"))
    },
    pull(controller) {
      controller.error(new Error("connection lost"))
    }
  })
  const onChunk = jest.fn()
  await expect(
    consumeReadableStream(stream, onChunk, new AbortController().signal)
  ).rejects.toThrow("connection lost")
  expect(onChunk).toHaveBeenCalledWith("partial")
  expect(stream.locked).toBe(false)
})
