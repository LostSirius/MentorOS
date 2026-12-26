export function throwIfAborted(signal: AbortSignal) {
  if (signal.aborted) {
    throw signal.reason ?? new DOMException("Request cancelled", "AbortError")
  }
}

// Network chunks can end inside a UTF-8 character or an Ollama JSON record.
export async function consumeReadableStream(
  stream: ReadableStream<Uint8Array>,
  callback: (chunk: string) => void,
  signal: AbortSignal,
  format: "text" | "ollama" = "text"
): Promise<void> {
  throwIfAborted(signal)
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  const cancel = () => {
    void reader.cancel().catch(() => {})
  }
  signal.addEventListener("abort", cancel, { once: true })
  let pending = ""

  function emit(text: string, done: boolean) {
    if (format === "text") {
      if (text) callback(text)
      return
    }
    const records = (pending + text).split("\n")
    pending = done ? "" : (records.pop() ?? "")
    for (const line of records) {
      if (!line.trim()) continue
      const record = JSON.parse(line)
      if (record.error) throw new Error(record.error)
      const content = record.message?.content
      if (typeof content === "string") {
        if (content) callback(content)
      } else if (!record.done) {
        throw new Error("Invalid model response")
      }
    }
  }

  try {
    while (true) {
      const { done, value } = await reader.read()
      throwIfAborted(signal)
      emit(decoder.decode(value, { stream: !done }), done)
      if (done) break
    }
  } catch (error) {
    if (!signal.aborted) cancel()
    throw error
  } finally {
    signal.removeEventListener("abort", cancel)
    reader.releaseLock()
  }
}
