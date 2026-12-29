import type {
  LiteratureCodeRepository,
  LiteraturePaper
} from "@/lib/research-contracts"
import { normalizeTitle } from "./scholarly-records"
import {
  topicRelevance,
  type ScholarlyPaper
} from "@/lib/server/scholarly-search"

export type RetrievedPaper = LiteraturePaper & {
  abstract: string
  evidenceLevel: "L2" | "L3"
  published: string
  relevance: number
}

/** A topic match is insufficient to connect a repository to an individual work.
 * Only use public GitHub links explicitly present in the retrieved abstract. */
async function candidateRepository(
  abstract: string,
  signal?: AbortSignal
): Promise<LiteratureCodeRepository | null> {
  const match = abstract.match(
    /\bhttps?:\/\/github\.com\/([a-z0-9-]+)\/([a-z0-9_.-]+)(?=[/\s?#,;:)\]}>"']|$)/i
  )
  if (!match) return null
  const repo = match[2].replace(/\.+$/, "").replace(/\.git$/i, "")
  if (!repo || repo.startsWith(".")) return null
  const name = match[1] + "/" + repo
  try {
    const response = await fetch("https://api.github.com/repos/" + name, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "MentorOS (https://github.com/LostSirius/MentorOS)"
      },
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(6000)])
        : AbortSignal.timeout(6000),
      next: { revalidate: 3600 }
    })
    if (!response.ok) return null
    const item = await response.json()
    if (
      item?.private !== false ||
      item.full_name?.toLowerCase() !== name.toLowerCase() ||
      !Number.isSafeInteger(item.stargazers_count) ||
      item.stargazers_count < 0
    )
      return null
    return {
      name: item.full_name,
      url: "https://github.com/" + item.full_name,
      stars: item.stargazers_count,
      language: typeof item.language === "string" ? item.language : ""
    }
  } catch {
    return null
  }
}

/** Filter ambiguous bibliographic identities before assigning an ID. Keep
 * the raw abstract separate from all generated or localized display fields. */
export async function selectLiteratureEvidence(
  records: ScholarlyPaper[],
  query: string,
  limit: number,
  signal?: AbortSignal
) {
  const relevance = topicRelevance(query)
  const ranked = records
    .filter(record => !record.metadataConflicts?.length)
    .map(record => {
      const match = relevance(record)
      const citationBonus = Math.min(
        Math.log10((record.citationCount ?? 0) + 1) / 16,
        0.15
      )
      const score = match + (record.summary ? 0.15 : 0) + citationBonus
      return { record, match, score }
    })
    .sort((a, b) => b.score - a.score)
  const selected: typeof ranked = []
  const deferred: typeof ranked = []
  const years = new Map<number, number>()
  const maxPerYear = Math.max(2, Math.ceil(limit / 4))
  for (const item of ranked) {
    const count = years.get(item.record.year) ?? 0
    if (count >= maxPerYear && selected.length >= Math.floor(limit * 0.6)) {
      deferred.push(item)
      continue
    }
    selected.push(item)
    years.set(item.record.year, count + 1)
    if (selected.length === limit) break
  }
  // The diversity cap is a preference. A single-year field can still fill the request.
  selected.push(...deferred.slice(0, limit - selected.length))
  selected.sort((a, b) => b.score - a.score)
  const papers = await Promise.all(
    selected.map(
      async ({ record, match }, index): Promise<RetrievedPaper> => ({
        id: "P" + (index + 1),
        title: record.title,
        authors: record.authors,
        year: record.year,
        summary: record.summary,
        abstract: record.summary,
        evidenceLevel: record.summary ? "L2" : "L3",
        url: record.url,
        published: record.published,
        relevance: match,
        code: await candidateRepository(record.summary, signal),
        venue: record.venue,
        citationCount: record.citationCount,
        sources: record.sources ?? [record.source]
      })
    )
  )
  signal?.throwIfAborted()
  // Multiple reports can describe one study. Different identifiers stay
  // citable and visible. Flag title matches without deciding identity.
  const labels = new Map<string, string[]>()
  for (const paper of papers) {
    const key = normalizeTitle(paper.title)
    labels.set(key, [...(labels.get(key) ?? []), paper.id])
  }
  for (const paper of papers) {
    const group = labels.get(normalizeTitle(paper.title))!
    if (group.length > 1)
      paper.sameTitleIds = group.filter(id => id !== paper.id)
  }
  return { papers, excludedConflicts: records.length - ranked.length }
}
