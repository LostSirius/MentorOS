/** Context budgets are shared by the UI and the routes. Count UTF-16 units,
 * and never leave half of a character at the end of a supplied excerpt. */
export const TEXT_LIMITS = {
  document: 40000,
  literatureNotes: 8000,
  literatureAbstract: 4000,
  proposal: 24000,
  figureNotes: 8000,
  figureExcerpt: 4000,
  imagePrompt: 3500
} as const

export function textPrefix(text: string, limit: number): string {
  return text.slice(0, limit).replace(/[\uD800-\uDBFF]$/, "")
}

export function documentContext(files: { name: string; text: string }[]) {
  return files
    .map(
      file =>
        `--- File: ${file.name.replace(/[\r\n]+/g, " ")} ---\n${file.text}`
    )
    .join("\n\n")
}
