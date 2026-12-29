/** Normalize retrieved records before assigning any session-local [P#] IDs. */
export type ScholarlySource =
  | "semantic-scholar"
  | "openalex"
  | "crossref"
  | "europe-pmc"
  | "pubmed"
  | "doaj"
  | "dblp"
  | "arxiv"

export type ScholarlyPaper = {
  key: string
  title: string
  authors: string[]
  year: number
  summary: string
  url: string
  published: string
  venue?: string
  citationCount?: number
  source: ScholarlySource
  sources?: ScholarlySource[]
  externalIds?: Record<string, string>
  metadataConflicts?: string[]
}

export function publicationYear(value: unknown): number {
  const match = String(value ?? "")
    .trim()
    .match(/^([1-9]\d{3})(?:[\s/年.-]|$)/)
  return match ? Number(match[1]) : 0
}

export function normalizeTitle(title: string): string {
  return title
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}+#]+/gu, " ")
    .trim()
}

/** DOI spelling is retained for display. Only the identity comparison folds case. */
function doiValue(value: string | undefined): string {
  if (typeof value !== "string") return ""
  const raw = value.trim().replace(/^doi:\s*/i, "")
  let doi = raw
  if (/^https?:\/\/(?:dx\.)?doi\.org\//i.test(raw)) {
    try {
      doi = decodeURIComponent(new URL(raw).pathname.slice(1))
    } catch {
      return ""
    }
  }
  return /^10\.\d{4,9}\/[^\s\\<>"?#]+$/i.test(doi) ? doi : ""
}

function paperUrl(raw: string): string {
  if (!/^https?:\/\//i.test(raw) || /[\s\\]/.test(raw)) return ""
  try {
    const url = new URL(raw)
    const host = url.hostname.replace(/\.$/, "")
    if (
      !host.includes(".") ||
      /(?:^|\.)(?:example\.(?:com|org|net)|localhost|test|example|invalid)$/i.test(
        host
      ) ||
      /^(?:\d+\.){3}\d+$/.test(host) ||
      url.username ||
      url.password ||
      (/^(?:dx\.)?doi\.org$/i.test(host) && !doiValue(raw))
    )
      return ""
    return url.href
  } catch {
    return ""
  }
}

/** Citation services can return JATS formatting, including an empty <sup/>
 * before the final full stop. Keep mathematical comparisons and tag contents. */
function cleanTitle(title: string) {
  return title
    .replace(
      /<\/?(?:jats:)?(?:sup|sub|italic|bold|i|b|em|strong|sc|title)\b[^>]*>/gi,
      ""
    )
    .replace(/&(?:amp|#38|#x26);/gi, "&")
    .replace(/\s+/g, " ")
    .trim()
}

function normalizeRecord(raw: ScholarlyPaper): ScholarlyPaper | null {
  const title = typeof raw.title === "string" ? cleanTitle(raw.title) : ""
  if (
    !normalizeTitle(title) ||
    /^(?:untitled|unknown|n\/a|\[object Object\])$/i.test(title)
  )
    return null
  const supplied = doiValue(raw.externalIds?.DOI)
  const linked = doiValue(raw.url)
  if (supplied && linked && supplied.toLowerCase() !== linked.toLowerCase())
    return null
  const doi = supplied || linked
  const url = doi
    ? paperUrl("https://doi.org/" + doi.replace(/%/g, "%25"))
    : paperUrl(raw.url)
  if (!url) return null

  const authors = (Array.isArray(raw.authors) ? raw.authors : [])
    .filter((name): name is string => typeof name === "string")
    .map(name => name.trim())
    .filter(name => name && !/^(?:unknown|n\/a)$/i.test(name))
  if (
    authors.some(name =>
      /^(?:(?:john|jane) doe|doe,?\s*(?:john|jane|j\.?))$/i.test(name)
    )
  ) {
    return null
  }

  const externalIds = Object.fromEntries(
    Object.entries(raw.externalIds ?? {}).filter(
      ([key, value]) =>
        key !== "DOI" && typeof value === "string" && value.trim()
    )
  )
  if (doi) externalIds.DOI = doi
  const summary = typeof raw.summary === "string" ? raw.summary.trim() : ""
  const unavailable =
    /^(?:(?:no abstract(?: (?:available|provided|found))?)|(?:abstract )?(?:unavailable|not (?:available|provided))|n\/a|none|null|\[object Object\]|not specified in the retrieved abstract|未在检索摘要中说明|暂无摘要|无摘要)[.。]?$/i
  return {
    ...raw,
    title,
    url,
    authors,
    externalIds,
    summary:
      unavailable.test(summary) || !/\p{L}/u.test(summary) ? "" : summary,
    year: publicationYear(raw.year) || publicationYear(raw.published),
    citationCount:
      typeof raw.citationCount === "number" &&
      Number.isSafeInteger(raw.citationCount) &&
      raw.citationCount >= 0
        ? raw.citationCount
        : undefined,
    sources: Array.from(new Set([...(raw.sources ?? []), raw.source])),
    metadataConflicts: [...(raw.metadataConflicts ?? [])]
  }
}

// Title alone conflates homonyms. A shared DOI can also identify a whole
// proceedings collection. Retain contradictory records for manual inspection.
function identity(a: ScholarlyPaper, b: ScholarlyPaper) {
  let shared = a.url === b.url
  let conflicting = false
  for (const key of ["DOI", "PMID", "ArXiv"]) {
    const left = a.externalIds?.[key]?.toLowerCase()
    const right = b.externalIds?.[key]?.toLowerCase()
    if (left && right) {
      if (left === right) shared = true
      else conflicting = true
    }
  }
  return { shared, conflicting }
}

function mismatchedFields(a: ScholarlyPaper, b: ScholarlyPaper): string[] {
  const fields: string[] = []
  if (normalizeTitle(a.title) !== normalizeTitle(b.title)) fields.push("title")
  if (a.year && b.year && a.year !== b.year) fields.push("year")
  if (a.authors[0] && b.authors[0]) {
    const first = normalizeTitle(a.authors[0]).split(" ")
    const other = normalizeTitle(b.authors[0]).split(" ")
    const left = first[first.length - 1]
    const right = other[other.length - 1]
    const compatible =
      first.join(" ") === other.join(" ") ||
      (left.length > 1 && other.includes(left)) ||
      (right.length > 1 && first.includes(right))
    if (!compatible) fields.push("authors")
  }
  return fields
}

function annotate(paper: ScholarlyPaper, fields: string[]) {
  paper.metadataConflicts = Array.from(
    new Set([...(paper.metadataConflicts ?? []), ...fields])
  )
}

function combine(target: ScholarlyPaper, incoming: ScholarlyPaper) {
  target.sources = Array.from(
    new Set([...(target.sources ?? []), ...(incoming.sources ?? [])])
  )
  target.externalIds = { ...incoming.externalIds, ...target.externalIds }
  if (incoming.externalIds?.DOI && !doiValue(target.url))
    target.url = incoming.url
  if (incoming.summary.length > target.summary.length)
    target.summary = incoming.summary
  if (!target.authors.length) target.authors = incoming.authors
  if (!target.year) {
    target.year = incoming.year
    target.published = incoming.published
  }
  target.venue ||= incoming.venue
  if (incoming.citationCount !== undefined) {
    target.citationCount = Math.max(
      target.citationCount ?? 0,
      incoming.citationCount
    )
  }
  annotate(target, incoming.metadataConflicts ?? [])
}

export function mergeScholarlyPapers(
  groups: ScholarlyPaper[][],
  limit: number,
  relevance?: (paper: ScholarlyPaper) => number
): ScholarlyPaper[] {
  const records: ScholarlyPaper[] = []
  const byKey = new Map<string, Set<ScholarlyPaper>>()
  for (const row of groups.flat()) {
    const paper = normalizeRecord(row)
    if (!paper) continue
    const keys = [
      "title:" + normalizeTitle(paper.title),
      "url:" + paper.url,
      ...["DOI", "PMID", "ArXiv"].flatMap(key => {
        const value = paper.externalIds?.[key]
        return value ? [key + ":" + value.toLowerCase()] : []
      })
    ]
    const candidates = new Set(
      keys.flatMap(key => Array.from(byKey.get(key) ?? []))
    )
    const strong: ScholarlyPaper[] = []
    const possible: ScholarlyPaper[] = []
    for (const existing of candidates) {
      const { shared, conflicting } = identity(existing, paper)
      const conflicts = mismatchedFields(existing, paper)
      if (shared && (conflicting || conflicts.length)) {
        const fields = conflicting ? [...conflicts, "identifier"] : conflicts
        annotate(existing, fields)
        annotate(paper, fields)
      }
      if (!conflicting && !conflicts.length) {
        if (shared) strong.push(existing)
        else possible.push(existing)
      }
    }
    // Ambiguous title-only hits must not bridge two different published works.
    const matches = strong.length ? strong : possible
    if (matches.length > 1) annotate(paper, ["identifier"])
    const record = matches.length === 1 ? matches[0] : paper
    if (record === paper) records.push(record)
    else combine(record, paper)
    for (const key of keys) {
      if (!byKey.has(key)) byKey.set(key, new Set())
      byKey.get(key)!.add(record)
    }
  }

  const scored = records
    .filter(record => record.year > 0)
    .map(record => ({ record, score: relevance?.(record) ?? 0 }))
  return scored
    .sort(
      (a, b) =>
        Number(!!a.record.metadataConflicts?.length) -
          Number(!!b.record.metadataConflicts?.length) ||
        b.score - a.score ||
        (b.record.citationCount ?? 0) - (a.record.citationCount ?? 0) ||
        b.record.year - a.record.year
    )
    .slice(0, limit)
    .map(item => item.record)
}
