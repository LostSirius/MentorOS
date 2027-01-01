import { createParser } from "eventsource-parser"
import { ModelRequestError } from "./model-errors"

export function checkFinishReason(reason: unknown) {
  if (
    reason === "length" ||
    reason === "max_tokens" ||
    reason === "MAX_TOKENS" ||
    reason === "model_context_window_exceeded" ||
    reason === "content_filter"
  ) {
    throw new ModelRequestError(
      502,
      "The selected model did not complete its reply."
    )
  }
}

type Part = { text?: string | null; reason?: string | null; finished?: boolean }

/**
 * Preserve the plain-text endpoint for existing clients. The workspace
 * negotiates newline-delimited records so it can distinguish a final answer
 * from a disconnected or truncated reply, just as it does with Ollama.
 */
export function chatStream<T>(
  request: Request,
  source: AsyncIterable<T>,
  read: (chunk: T) => Part
) {
  const records = request.headers.get("accept") === "application/x-ndjson"
  const encoder = new TextEncoder()
  const iterator = source[Symbol.asyncIterator]()
  const frame = (value: object) => encoder.encode(JSON.stringify(value) + "\n")
  let closed = false
  let confirmed = false
  async function cancel() {
    if (closed) return
    closed = true
    try {
      await iterator.return?.()
    } catch {
      /* Already disconnected. */
    }
  }
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        // One read can span several role, usage or reasoning-only chunks.
        // Keep pulling until there is visible output or a terminal state.
        while (!closed) {
          request.signal.throwIfAborted()
          const next = await iterator.next()
          if (closed) return
          request.signal.throwIfAborted()
          if (next.done) {
            // Some HTTP streams end cleanly at a proxy even when the actual
            // upstream did not send a completion event.
            if (!confirmed) throw new Error("Missing provider completion.")
            closed = true
            if (records) controller.enqueue(frame({ done: true }))
            controller.close()
            return
          }
          const { text, reason, finished } = read(next.value)
          checkFinishReason(reason)
          if (reason) confirmed = true
          if (text) {
            controller.enqueue(
              records
                ? frame({ message: { content: text }, done: false })
                : encoder.encode(text)
            )
          }
          if (finished) {
            // End markers are authoritative even when the server keeps its
            // HTTP connection alive. Release the underlying iterator.
            if (records) controller.enqueue(frame({ done: true }))
            controller.close()
            await cancel()
            return
          }
          if (text) return
        }
      } catch {
        if (closed) return
        // Provider exceptions may include private request or response data.
        if (records && !request.signal.aborted) {
          controller.enqueue(frame({ error: "incomplete" }))
          controller.close()
        } else {
          controller.error(new Error("Incomplete model response."))
        }
        await cancel()
      }
    },
    cancel
  })
  return new Response(stream, {
    headers: {
      "Content-Type": records
        ? "application/x-ndjson"
        : "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      Vary: "Accept"
    }
  })
}

/** Both the SDK's Node response and native fetch expose byte streams.
 * Parse SSE records here so that a real [DONE] remains distinguishable
 * from an early end of the connection, including on legacy gateways. */
export async function* eventData({ body }: { body: unknown }) {
  if (!body || typeof body !== "object" || !(Symbol.asyncIterator in body))
    throw new Error("Missing event stream.")
  const decoder = new TextDecoder("utf-8", { fatal: true })
  const messages: string[] = []
  const parser = createParser(event => {
    if (event.type === "event") messages.push(event.data)
  })
  for await (const chunk of body as AsyncIterable<Uint8Array>) {
    parser.feed(decoder.decode(chunk, { stream: true }))
    for (const message of messages) yield message
    messages.length = 0
  }
  parser.feed(decoder.decode())
  yield* messages
}

export function compatibleStream(
  request: Request,
  response: { body: unknown }
) {
  return chatStream(request, eventData(response), data => {
    if (data.trim() === "[DONE]") return { finished: true }
    const chunk = JSON.parse(data)
    if (chunk.error) throw new Error("Upstream stream failed.")
    const first = chunk.choices?.[0]
    return { text: first?.delta?.content, reason: first?.finish_reason }
  })
}
