/** Preserve original rows and tabs. A shorter fence in a log is just text. */
export function literalBlock(text: string): string {
  let width = 3
  for (const match of text.matchAll(/`+/g)) {
    width = Math.max(width, match[0].length + 1)
  }
  const fence = "`".repeat(width)
  return fence + "text\n" + text + (text.endsWith("\n") ? "" : "\n") + fence
}

/** Provider metadata must remain text even when it looks like a link or HTML. */
export function quoteMetadata(text: string): string {
  return text.replace(/[\r\n]+/g, " ").replace(/[\\`*_{}[\]()<>!#|~]/g, "\\$&")
}
