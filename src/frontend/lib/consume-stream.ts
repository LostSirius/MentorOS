export function throwIfAborted(signal: AbortSignal) {
  if (signal.aborted) {
    throw signal.reason ?? new DOMException("Request cancelled", "AbortError")
  }
}

export class IncompleteReplyError extends Error {}

// Network chunks can end inside a UTF-8 character or a JSON record.
export async function consumeReadableStream(
  stream: ReadableStream<Uint8Array>,
  callback: (chunk: string) => void,
  signal: AbortSignal,
  format: "text" | "ndjson" = "text"
): Promise<void> {
  throwIfAborted(signal)
  const reader = stream.getReader()
  const decoder = new TextDecoder("utf-8", { fatal: true })
  const cancel = () => {
    void reader.cancel().catch(() => {})
  }
  signal.addEventListener("abort", cancel, { once: true })
  let pending = ""
  let finished = false

  function emit(text: string, done: boolean) {
    if (format === "text") {
      if (text) callback(text)
      return
    }
    const records = (pending + text).split("\n")
    pending = done ? "" : (records.pop() ?? "")
    for (const line of records) {
      if (!line.trim()) continue
      if (finished) throw new IncompleteReplyError()
      let record
      try {
        record = JSON.parse(line)
      } catch {
        throw new IncompleteReplyError()
      }
      if (!record || record.error || record.done_reason === "length")
        throw new IncompleteReplyError()
      finished = record.done === true
      const content = record.message?.content
      if (typeof content === "string") {
        if (content) callback(content)
      } else if (!finished) {
        throw new IncompleteReplyError()
      }
    }
  }

  try {
    while (true) {
      const { done, value } = await reader.read()
      throwIfAborted(signal)
      emit(decoder.decode(value, { stream: !done }), done)
      if (done) {
        if (format === "ndjson" && !finished) throw new IncompleteReplyError()
        break
      }
    }
  } catch (error) {
    if (!signal.aborted) {
      cancel()
      if (format === "ndjson") throw new IncompleteReplyError()
    }
    throw error
  } finally {
    signal.removeEventListener("abort", cancel)
    reader.releaseLock()
  }
}
