import { TEXT_LIMITS, textPrefix } from "./research-limits"

export const RESEARCH_DOC_ACCEPT =
  ".pdf,.txt,.md,.markdown,.docx,.rtf,.tex,.bib,.json,.csv,.tsv,.yaml,.yml,.xml,.html,.htm,.log,.out,.ipynb"

export const RESEARCH_EXPERIMENT_ACCEPT =
  ".pdf,.txt,.md,.markdown,.docx,.json,.csv,.tsv,.log,.yaml,.yml,.out,.xml,.html,.htm,.ipynb,.tex"

const TEXTISH_RE =
  /\.(txt|md|markdown|csv|tsv|json|tex|bib|yaml|yml|xml|html?|log|out|rtf|ipynb)$/i

export type ResearchDocument = { text: string; truncated: boolean }
const EMPTY: ResearchDocument = { text: "", truncated: false }

/** Keep a filename or extraction error out of evidence. No OCR is implied. */
export async function readResearchDocument(
  file: File,
  signal?: AbortSignal
): Promise<ResearchDocument> {
  if (signal?.aborted || file.type?.startsWith("image/")) return EMPTY
  try {
    let text = ""
    let truncated = false
    if (TEXTISH_RE.test(file.name)) {
      // A multi-GB log should never be materialized just to read its prefix.
      const maxBytes = (TEXT_LIMITS.document + 1) * 4
      truncated = file.size > maxBytes
      text = await (truncated ? file.slice(0, maxBytes) : file).text()
    } else if (/\.(pdf|docx?)$/i.test(file.name)) {
      const form = new FormData()
      form.append("file", file)
      const response = await fetch("/api/extract-text", {
        method: "POST",
        body: form,
        signal
      })
      if (!response.ok || signal?.aborted) return EMPTY
      const data = await response.json()
      if (typeof data?.text !== "string") return EMPTY
      text = data.text
      truncated = data.truncated === true
    }
    if (signal?.aborted || !text.trim() || text.includes("\u0000")) return EMPTY
    return {
      text: textPrefix(text, TEXT_LIMITS.document),
      truncated: truncated || text.length > TEXT_LIMITS.document
    }
  } catch {
    return EMPTY
  }
}
