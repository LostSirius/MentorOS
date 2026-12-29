import type { RetrievedPaper } from "./literature-selection"

export function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

export function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function sentences(text: string): string[] {
  return text
    .replace(/\b(et al|e\.g|i\.e)\./gi, "$1")
    .split(/(?<=[。！？!?])|(?<=\.)\s+|\n+/u)
    .map(sentence => sentence.trim())
    .filter(Boolean)
}

function citationIds(text: string): string[] {
  return Array.from(text.matchAll(/\[(P[1-9]\d*)\]/g), match => match[1])
}

export function hasJointCitation(text: string) {
  return sentences(text).some(
    sentence => new Set(citationIds(sentence)).size >= 2
  )
}

// The UI builds links and bibliographic records itself. A model has no reason
// to inject URLs, Markdown links, alternative identifiers or author-year refs.
const externalCitation =
  /(?:\b(?:https?:|www\.|doi:|arxiv:|javascript:|data:|10\.\d{4,9}\/)|\]\s*\(|example\.(?:com|net|org)|\b(?:john|jane) doe\b|\([^)]{1,80},\s*(?:19|20)\d{2}\))/i

/** Syntax and scope checks, not a claim that the abstract entails the prose. */
export function literatureCitationChecks(papers: RetrievedPaper[]) {
  const evidence = new Map(papers.map(p => [p.id, p]))
  const issues = new Set<"citation" | "quantity" | "metadata">()
  // A contradictory model card also taints generated prose that cites it.
  // The retrieved record itself remains available for manual inspection.
  const refused = new Set<string>()

  function reject(issue: "citation" | "quantity" | "metadata") {
    issues.add(issue)
    return ""
  }

  function label(raw: unknown): string {
    if (typeof raw !== "string" || !raw.trim()) return ""
    if (
      externalCitation.test(raw) ||
      /[[\]<>%％\n]|(?:\bP\d+\b)/i.test(raw) ||
      raw.length > 160
    ) {
      return reject("citation")
    }
    return raw.trim()
  }

  function prose(raw: unknown, scope?: string[]): string {
    if (typeof raw !== "string" || !raw.trim()) return ""
    const text = raw.trim()
    if (externalCitation.test(text)) return reject("citation")
    for (const sentence of sentences(text)) {
      const ids = citationIds(sentence)
      const stripped = sentence.replace(/\[P[1-9]\d*\]/g, "").trim()
      if (
        !ids.length ||
        /[[\]【】]|\bP\d+\b/i.test(stripped) ||
        !/[\p{L}]/u.test(stripped)
      ) {
        return reject("citation")
      }
      const cited: RetrievedPaper[] = []
      for (const id of ids) {
        const paper = evidence.get(id)
        if (!paper || (scope && !scope.includes(id))) return reject("citation")
        if (refused.has(id)) return reject("metadata")
        // Metadata-only records receive a server-rendered bibliographic entry.
        // They cannot justify a model-authored result, limitation or method.
        if (paper.evidenceLevel !== "L2" || !paper.abstract)
          return reject("metadata")
        cited.push(paper)
      }
      for (const [, surname] of stripped.matchAll(
        /([\p{L}\p{M}'-]+)\s+et al\b/giu
      )) {
        const known = cited.some(p =>
          p.authors.some(name =>
            name
              .toLowerCase()
              .split(/[\s,]+/)
              .includes(surname.toLowerCase())
          )
        )
        if (!known) return reject("metadata")
      }
      if (/[%％‰]|百分之|千分之|\bp\s*[<=>]/i.test(stripped))
        return reject("quantity")
      const tokens = stripped
        .normalize("NFKC")
        .matchAll(/[a-zA-Z0-9_-]+(?:\.\d+)?/g)
      for (const match of tokens) {
        const token = match[0]
        if (!/\d/.test(token)) continue
        const prefix = match.input.slice(0, match.index)
        const suffix = match.input.slice(match.index + token.length)
        const year =
          cited.some(p => String(p.year) === token) &&
          (/^(?:年|\)|）)/.test(suffix) ||
            /\b(?:in|since|during|from|by|until)\s+$/i.test(prefix))
        const namedTerm =
          /[a-z]/i.test(token) &&
          cited.some(p =>
            (p.title + " " + p.abstract)
              .toLowerCase()
              .includes(token.toLowerCase())
          )
        if (!year && !namedTerm) return reject("quantity")
      }
    }
    return text
  }

  function paperDetails(raw: unknown) {
    const entries = new Map<string, Record<string, unknown>>()
    for (const item of list(raw).map(asObject)) {
      const id = typeof item.id === "string" ? item.id : ""
      const paper = evidence.get(id)
      if (
        !paper ||
        entries.has(id) ||
        refused.has(id) ||
        (item.title != null && item.title !== paper.title) ||
        (item.url != null && item.url !== paper.url) ||
        (item.year != null && item.year !== paper.year) ||
        (item.authors != null &&
          JSON.stringify(item.authors) !== JSON.stringify(paper.authors))
      ) {
        entries.delete(id)
        refused.add(id)
        issues.add("metadata")
        continue
      }
      entries.set(id, item)
    }
    return entries
  }

  return { issues, label, prose, paperDetails }
}
