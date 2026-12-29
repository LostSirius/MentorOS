/**
 * Packet-local [P1] labels are not globally stable. Pin a small bibliography
 * to the draft/version that used it. See docs/research-methods.md for the
 * distinction between a resolvable pointer and actual support for a claim.
 */
import { literatureLink } from "@/lib/literature-result"
import { quoteMetadata } from "@/lib/research-markdown"
import type {
  LiteratureReviewResult,
  GateResult,
  Locale,
  CitationSource,
  WritingBundle
} from "@/lib/research-contracts"

export type { CitationSource } from "@/lib/research-contracts"

export type WritingLiteratureHints = {
  topic?: string
  gaps?: string[]
  paperIds?: string[]
  abstracts?: string[]
  sources?: CitationSource[]
  acceptedAt?: string
}

type Draft = {
  content: string
  locale: Locale
  sources?: CitationSource[]
  publicationMode?: "draft" | "final"
}

function line(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : ""
}

function sourceUrl(raw: unknown): string {
  const input = line(raw)
  const doi = input.replace(/^(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)/i, "")
  const isDoi = /^10\.\d{4,9}\/[^\s<>?#\\]+$/i.test(doi)
  if (/^https?:\/\/(?:dx\.)?doi\.org\//i.test(input) && !isDoi) return ""
  const href = literatureLink(isDoi ? "https://doi.org/" + doi : input)
  if (!href || /[<>]/.test(input)) return ""
  const { hostname } = new URL(href)
  if (
    !hostname.includes(".") ||
    /(^|\.)(?:example\.(?:org|com|net)|test|invalid|localhost)$/.test(hostname)
  )
    return ""
  return href
}

function sameSource(a: CitationSource, b: CitationSource) {
  if (!a.url || !b.url) return false
  const comparable = (url: string) =>
    url.startsWith("https://doi.org/") ? url.toLowerCase() : url
  return (
    comparable(a.url) === comparable(b.url) &&
    a.title.normalize("NFKC").toLowerCase() ===
      b.title.normalize("NFKC").toLowerCase() &&
    (!a.year || !b.year || a.year === b.year)
  )
}

/** Ignore all fields outside the bibliography, including generated summaries. */
export function normalizeCitationSources(raw: unknown): CitationSource[] {
  const records = new Map<string, CitationSource>()
  for (const entry of Array.isArray(raw) ? raw : []) {
    const id = line(entry?.id).toUpperCase()
    if (!/^P[1-9]\d*$/.test(id)) continue
    const source: CitationSource = {
      id,
      title: line(entry.title),
      url: sourceUrl(entry.url),
      authors: Array.isArray(entry.authors)
        ? entry.authors.map(line).filter(Boolean)
        : [],
      year:
        Number.isInteger(entry.year) && entry.year >= 1000 && entry.year < 10000
          ? entry.year
          : undefined,
      level: entry.level === "L2" ? "L2" : "L3"
    }
    if (entry.conflict || entry.metadataConflicts?.length)
      source.conflict = true
    const previous = records.get(id)
    if (!previous) records.set(id, source)
    else if (source.conflict || !sameSource(source, previous))
      previous.conflict = true
  }
  return [...records.values()]
}

function usable(source: CitationSource) {
  return Boolean(source.title && source.url && !source.conflict)
}

export function packetSources(
  packet?: LiteratureReviewResult | null
): CitationSource[] {
  if (!Array.isArray(packet?.papers)) return []
  return normalizeCitationSources(
    packet.papers.map(p => ({
      ...p,
      level: p?.evidenceLevel === "L2" && line(p.abstract) ? "L2" : "L3"
    }))
  )
}

export function changedSourceIds(
  previous: CitationSource[],
  current: CitationSource[]
) {
  const latest = new Map(current.map(p => [p.id, p]))
  return previous
    .filter(p => {
      const next = latest.get(p.id)
      return !next || !sameSource(p, next) || !usable(next)
    })
    .map(p => p.id)
}

export function getWritingLiteratureHints(
  packet?: LiteratureReviewResult | null,
  inherited?: CitationSource[],
  existingText?: string
): WritingLiteratureHints | undefined {
  const current = packetSources(packet)
  const previous = normalizeCitationSources(inherited)
  if (!packet && !previous.length) return undefined
  // No invented mappings for an old draft that already had opaque P labels.
  const cited = citationIds(existingText ?? "").ids
  const legacy = cited.some(id => !previous.some(p => p.id === id))
  const pinned = previous.filter(
    p => existingText === undefined || cited.includes(p.id)
  )
  const changed = changedSourceIds(pinned, current).length > 0
  const preserve = legacy || Boolean(changed)
  const sources = preserve ? previous : current
  const abstracts: string[] = []
  if (!preserve) {
    for (const p of sources.filter(usable)) {
      const record = packet?.papers.find(row => row?.id === p.id)
      const abstract = p.level === "L2" ? line(record?.abstract) : ""
      const detail = abstract
        ? abstract.slice(0, 1400) + (abstract.length > 1400 ? "…" : "")
        : ""
      abstracts.push(
        `[${p.id}] ${p.level} · ${p.title}${detail ? " — " + detail : ""}`
      )
    }
  }
  return {
    topic: preserve ? undefined : packet?.topic,
    gaps: preserve ? [] : (packet?.review?.gaps ?? []),
    acceptedAt: preserve ? undefined : packet?.acceptedAt,
    // Only IDs that have source text in the prompt may support new prose.
    paperIds: preserve
      ? []
      : sources
          .filter(usable)
          .slice(0, 8)
          .map(p => p.id),
    abstracts: abstracts.slice(0, 8),
    sources
  }
}

/** Only invoked after the author reviewed the candidate. The caller snapshots
 * the previous version and re-runs the gates with current experiment data. */
export function bindCitationSource(
  bundle: WritingBundle,
  source: CitationSource
): WritingBundle {
  const [candidate] = normalizeCitationSources([source])
  if (
    !candidate ||
    !usable(candidate) ||
    !citationIds(bundle.content).ids.includes(candidate.id)
  ) {
    return bundle
  }
  const sources = normalizeCitationSources(bundle.sources).filter(
    p => p.id !== candidate.id
  )
  const label = new RegExp("\\b" + candidate.id + "\\b", "i")
  return {
    ...bundle,
    sources: [...sources, candidate],
    evidenceMap: bundle.evidenceMap?.filter(
      e => e.id !== candidate.id && !label.test(e.source)
    ),
    publicationMode: "draft",
    createdAt: new Date().toISOString()
  }
}

function citationIds(content: string) {
  const ids = new Set<string>()
  let malformed = false
  for (const match of content.matchAll(/\[\s*(P\d[^\]\r\n]*)\]/gi)) {
    const parts = match[1]
      .toUpperCase()
      .split(/[,，;；]/)
      .map(x => x.trim())
    if (parts.some(part => !/^P[1-9]\d*$/.test(part))) {
      malformed = true
      continue
    }
    for (const id of parts) ids.add(id)
  }
  return { ids: [...ids], malformed }
}

export function auditCitations(draft: Pick<Draft, "content" | "sources">) {
  const { ids, malformed } = citationIds(draft.content || "")
  const byId = new Map(
    normalizeCitationSources(draft.sources).map(p => [p.id, p])
  )
  const linked: CitationSource[] = []
  const missing: string[] = []
  for (const id of ids) {
    const source = byId.get(id)
    if (source && usable(source)) linked.push(source)
    else missing.push(id)
  }
  return { linked, missing, malformed }
}

export function citationGates(draft: Draft): GateResult[] {
  const { linked, missing, malformed } = auditCitations(draft)
  const zh = draft.locale === "zh"
  const gates: GateResult[] = []
  if (missing.length || malformed) {
    const ids = missing.map(id => "[" + id + "]").join(" ")
    gates.push({
      id: "g1-citation-source",
      severity: "BLOCK",
      message: zh
        ? `引用缺少唯一来源或格式有误。${ids}`.trim()
        : `Missing, ambiguous or malformed paper references. ${ids}`.trim(),
      fixHint: zh
        ? "核对来源，用 [P1] [P2] 分别标注。"
        : "Check the source list. Use separate labels such as [P1] [P2]."
    })
  }
  const titles = linked.filter(p => p.level === "L3").map(p => `[${p.id}]`)
  if (titles.length) {
    gates.push({
      id: "g2-citation-metadata",
      severity: "WARN",
      message: zh
        ? `${titles.join(" ")} 只有书目信息，方法与结论需查阅原文。`
        : `Metadata only for ${titles.join(" ")}. Check the original methods and findings.`
    })
  }
  return gates
}

export function citationMarkdown(draft: Draft) {
  const { linked, missing, malformed } = auditCitations(draft)
  if (!linked.length && !missing.length && !malformed) return ""
  const zh = draft.locale === "zh"
  const rows = linked.map(p => {
    const authors = p.authors.length
      ? quoteMetadata(p.authors.join(", ")) + ". "
      : ""
    return `- [${p.id}] ${authors}${quoteMetadata(p.title)}${p.year ? " (" + p.year + ")" : ""}. <${p.url}> · ${p.level}`
  })
  return [
    zh ? "## 正文引用来源" : "## Cited sources",
    "",
    zh
      ? "L2 为摘要，L3 为书目信息。请核对每条论断与原文。"
      : "L2 denotes an abstract and L3 metadata. Check each claim against the original.",
    "",
    ...rows,
    ...citationGates(draft)
      .filter(g => g.severity === "BLOCK")
      .map(g => "> " + g.message)
  ].join("\n")
}
