/**
 * Decode one model response. Never regex-rewrite content inside a JSON string
 * (LaTeX, Markdown fences, quotations and braces can be part of the draft).
 * The domain-specific normalizer still has to validate the object's fields.
 */
export function parseModelObject(text: string): Record<string, unknown> {
  const invalid = () => new Error("Expected a single complete JSON object")
  if (typeof text !== "string") throw invalid()

  let body = text.trim()
  while (/^<think>/i.test(body)) {
    const close = body.search(/<\/think>/i)
    if (close < 0) throw invalid()
    body = body.slice(close + "</think>".length).trimStart()
  }

  // Accept a fenced object or a short textual preamble. Never salvage a
  // nested object from an array, a truncated object, or multiple answers.
  const begin = body.indexOf("{")
  if (begin < 0 || body.slice(0, begin).includes("[")) throw invalid()
  let depth = 0
  let quoted = false
  let escaped = false
  for (let i = begin; i < body.length; i++) {
    const char = body[i]
    if (quoted) {
      if (escaped) escaped = false
      else if (char === "\\") escaped = true
      else if (char === '"') quoted = false
      continue
    }
    if (char === '"') quoted = true
    else if (char === "{") depth++
    else if (char === "}" && --depth === 0) {
      if (/[{}[\]]/.test(body.slice(i + 1))) throw invalid()
      try {
        return JSON.parse(body.slice(begin, i + 1)) as Record<string, unknown>
      } catch {
        // JSON.parse messages can contain unpublished manuscript excerpts.
        throw invalid()
      }
    }
  }
  throw invalid()
}
