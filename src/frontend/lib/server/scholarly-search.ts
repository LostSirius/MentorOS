/** Multi-source scholarly search. Each request produces an auditable status. */
import { readIndex } from "./scholarly-cache"
import type { LiteratureSearch } from "@/lib/research-contracts"
import { literatureQueryPlan } from "@/lib/literature-brief"
import {
  mergeScholarlyPapers,
  normalizeTitle,
  publicationYear,
  type ScholarlyPaper
} from "@/lib/server/scholarly-records"

export { mergeScholarlyPapers } from "@/lib/server/scholarly-records"
export type {
  ScholarlyPaper,
  ScholarlySource
} from "@/lib/server/scholarly-records"

const UA = "MentorOS (https://github.com/LostSirius/MentorOS)"

class SourceError extends Error {
  constructor(readonly status: number) {
    super("Scholarly API returned HTTP " + status)
  }
}

async function requestSource(
  url: string,
  options: RequestInit
): Promise<Response> {
  options.signal?.throwIfAborted()
  const response = await fetch(url, {
    ...options,
    cache: "no-store",
    signal: options.signal
      ? AbortSignal.any([options.signal, AbortSignal.timeout(12000)])
      : AbortSignal.timeout(12000)
  })
  if (!response.ok) throw new SourceError(response.status)
  return response
}

// Gateways can return a JSON error or an interstitial with HTTP 200. A
// missing list is only a real zero when the index explicitly reports zero.
function indexRows(value: unknown, total?: unknown) {
  if (Array.isArray(value)) return value
  if (value == null && (total === 0 || total === "0")) return []
  throw new Error("Invalid scholarly index response")
}

export async function fetchSemanticScholar(
  query: string,
  limit = 15,
  signal?: AbortSignal
): Promise<ScholarlyPaper[]> {
  const params = new URLSearchParams({
    query,
    limit: String(limit),
    fields:
      "title,abstract,authors,year,url,venue,citationCount,externalIds,publicationDate"
  })
  const headers: Record<string, string> = { "User-Agent": UA }
  if (process.env.SEMANTIC_SCHOLAR_API_KEY) {
    headers["x-api-key"] = process.env.SEMANTIC_SCHOLAR_API_KEY
  }

  const res = await requestSource(
    `https://api.semanticscholar.org/graph/v1/paper/search?${params}`,
    { headers, signal }
  )
  const data = await res.json()
  const items = indexRows(data?.data, data?.total)

  return items
    .map((item: any): ScholarlyPaper | null => {
      if (!item) return null
      const title = String(item.title || "").trim()
      if (!title) return null
      const authors = Array.isArray(item.authors)
        ? item.authors.map((a: any) => a?.name).filter(Boolean)
        : []
      const year =
        publicationYear(item.year) || publicationYear(item.publicationDate)
      const arxiv = item.externalIds?.ArXiv
      const url =
        item.url ||
        (arxiv ? `https://arxiv.org/abs/${arxiv}` : "") ||
        (item.externalIds?.DOI ? `https://doi.org/${item.externalIds.DOI}` : "")
      if (!url) return null
      return {
        key: `s2:${item.paperId || url}`,
        title,
        authors,
        year,
        summary: String(item.abstract || "").trim(),
        url,
        published: item.publicationDate || (year ? String(year) : ""),
        venue: item.venue || "",
        citationCount: item.citationCount,
        source: "semantic-scholar",
        externalIds: item.externalIds || {}
      }
    })
    .filter(Boolean) as ScholarlyPaper[]
}

export async function fetchOpenAlex(
  query: string,
  limit = 15,
  signal?: AbortSignal
): Promise<ScholarlyPaper[]> {
  const params = new URLSearchParams({
    search: query,
    per_page: String(limit),
    sort: "relevance_score:desc"
  })
  const res = await requestSource(`https://api.openalex.org/works?${params}`, {
    headers: { "User-Agent": UA },
    signal
  })
  const data = await res.json()
  const items = indexRows(data?.results, data?.meta?.count)

  return items
    .map((item: any): ScholarlyPaper | null => {
      if (!item) return null
      const title = String(item.display_name || item.title || "").trim()
      if (!title) return null
      const authors = (Array.isArray(item.authorships) ? item.authorships : [])
        .map((a: any) => a?.author?.display_name)
        .filter(Boolean)
      const year =
        publicationYear(item.publication_year) ||
        publicationYear(item.publication_date)
      const doi =
        typeof item.doi === "string"
          ? item.doi.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "")
          : ""
      const landing =
        item.primary_location?.landing_page_url ||
        (doi ? `https://doi.org/${doi}` : "") ||
        item.id
      if (!landing) return null
      const abstract = item.abstract_inverted_index
        ? reconstructOpenAlexAbstract(item.abstract_inverted_index)
        : ""
      return {
        key: `oa:${item.id || landing}`,
        title,
        authors,
        year,
        summary: abstract,
        url: landing,
        published: item.publication_date || (year ? String(year) : ""),
        venue: item.primary_location?.source?.display_name || "",
        citationCount: item.cited_by_count,
        source: "openalex",
        externalIds: { DOI: doi || "", OpenAlex: item.id || "" }
      }
    })
    .filter(Boolean) as ScholarlyPaper[]
}

function reconstructOpenAlexAbstract(
  inverted: Record<string, number[]>
): string {
  const positions: { word: string; pos: number }[] = []
  for (const [word, idxs] of Object.entries(inverted)) {
    if (!Array.isArray(idxs)) continue
    for (const pos of idxs) {
      if (Number.isInteger(pos) && pos >= 0) positions.push({ word, pos })
    }
  }
  positions.sort((a, b) => a.pos - b.pos)
  return positions.map(p => p.word).join(" ")
}

export async function fetchCrossref(
  query: string,
  limit = 15,
  signal?: AbortSignal
): Promise<ScholarlyPaper[]> {
  const params = new URLSearchParams({
    query,
    rows: String(limit),
    select:
      "DOI,title,author,published-print,published-online,issued,container-title,abstract,is-referenced-by-count,URL"
  })
  const res = await requestSource(`https://api.crossref.org/works?${params}`, {
    headers: { "User-Agent": UA },
    signal
  })
  const data = await res.json()
  const items = indexRows(
    data?.message?.items,
    data?.message?.["total-results"]
  )

  return items
    .map((item: any): ScholarlyPaper | null => {
      if (!item) return null
      const title = String(
        Array.isArray(item.title) ? item.title[0] : item.title || ""
      ).trim()
      if (!title) return null
      const authors = (Array.isArray(item.author) ? item.author : [])
        .map(
          (a: any) => a?.name || [a?.given, a?.family].filter(Boolean).join(" ")
        )
        .filter(Boolean)
      const dateParts =
        item["published-print"]?.["date-parts"]?.[0] ||
        item["published-online"]?.["date-parts"]?.[0] ||
        item.issued?.["date-parts"]?.[0] ||
        []
      const year = publicationYear(dateParts[0])
      const doi = item.DOI
      const url = item.URL || (doi ? `https://doi.org/${doi}` : "")
      if (!url) return null
      const abstract = String(item.abstract || "")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
      return {
        key: `cr:${doi || url}`,
        title,
        authors,
        year,
        summary: abstract,
        url,
        published:
          dateParts.filter(Boolean).join("-") || (year ? String(year) : ""),
        venue: Array.isArray(item["container-title"])
          ? item["container-title"][0]
          : "",
        citationCount: item["is-referenced-by-count"],
        source: "crossref",
        externalIds: { DOI: doi || "" }
      }
    })
    .filter(Boolean) as ScholarlyPaper[]
}

export async function fetchEuropePmc(
  query: string,
  limit = 15,
  signal?: AbortSignal
): Promise<ScholarlyPaper[]> {
  const params = new URLSearchParams({
    query,
    format: "json",
    pageSize: String(limit),
    resultType: "core"
  })
  const res = await requestSource(
    `https://www.ebi.ac.uk/europepmc/webservices/rest/search?${params}`,
    { headers: { "User-Agent": UA }, signal }
  )
  const data = await res.json()
  const items = indexRows(data?.resultList?.result, data?.hitCount)

  return items
    .map((item: any): ScholarlyPaper | null => {
      if (!item) return null
      const title = String(item.title || "").trim()
      if (!title) return null
      const authors = String(item.authorString || "")
        .split(",")
        .map((s: string) => s.trim())
        .filter(Boolean)
      const year =
        publicationYear(item.pubYear) ||
        publicationYear(item.firstPublicationDate)
      const pmid = item.pmid
      const doi = item.doi
      const url = doi
        ? `https://doi.org/${doi}`
        : pmid
          ? `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`
          : item.fullTextUrlList?.fullTextUrl?.[0]?.url || ""
      if (!url) return null
      return {
        key: `epmc:${item.id || pmid || doi || url}`,
        title,
        authors,
        year,
        summary: String(item.abstractText || "").trim(),
        url,
        published: item.firstPublicationDate || (year ? String(year) : ""),
        venue: item.journalTitle || item.bookOrReportDetails?.publisher || "",
        citationCount:
          item.citedByCount != null ? Number(item.citedByCount) : undefined,
        source: "europe-pmc",
        externalIds: {
          DOI: doi || "",
          PMID: pmid || "",
          PMCID: item.pmcid || ""
        }
      }
    })
    .filter(Boolean) as ScholarlyPaper[]
}

/** NCBI PubMed via E-utilities (esearch + esummary). */
export async function fetchPubmed(
  query: string,
  limit = 12,
  signal?: AbortSignal
): Promise<ScholarlyPaper[]> {
  const searchParams = new URLSearchParams({
    db: "pubmed",
    term: query,
    retmax: String(limit),
    retmode: "json",
    sort: "relevance",
    tool: "MentorOS"
  })
  const searchRes = await requestSource(
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?${searchParams}`,
    { headers: { "User-Agent": UA }, signal }
  )
  const searchData = await searchRes.json()
  const ids: string[] = indexRows(
    searchData?.esearchresult?.idlist,
    searchData?.esearchresult?.count
  )
  if (!ids.length) return []

  const summaryParams = new URLSearchParams({
    db: "pubmed",
    id: ids.join(","),
    retmode: "json",
    tool: "MentorOS"
  })
  const summaryRes = await requestSource(
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?${summaryParams}`,
    { headers: { "User-Agent": UA }, signal }
  )
  const summaryData = await summaryRes.json()
  const result = summaryData?.result
  if (!result || !ids.some(id => result[id]?.title))
    throw new Error("Missing PubMed summaries")

  return ids
    .map((id): ScholarlyPaper | null => {
      const item = result[id]
      if (!item) return null
      const title = String(item.title || "")
        .replace(/\.$/, "")
        .trim()
      if (!title) return null
      const authors = (Array.isArray(item.authors) ? item.authors : [])
        .map((a: any) => a?.name)
        .filter(Boolean)
      const year =
        publicationYear(item.pubdate) || publicationYear(item.sortpubdate)
      const doi = (item.articleids || []).find(
        (a: any) => a.idtype === "doi"
      )?.value
      const url = doi
        ? `https://doi.org/${doi}`
        : `https://pubmed.ncbi.nlm.nih.gov/${id}/`
      return {
        key: `pmid:${id}`,
        title,
        authors,
        year,
        summary: "",
        url,
        published: String(item.pubdate || (year ? String(year) : "")),
        venue: item.fulljournalname || item.source || "",
        source: "pubmed",
        externalIds: { PMID: id, DOI: doi || "" }
      }
    })
    .filter(Boolean) as ScholarlyPaper[]
}

/** Directory of Open Access Journals article search. */
export async function fetchDoaj(
  query: string,
  limit = 12,
  signal?: AbortSignal
): Promise<ScholarlyPaper[]> {
  const encoded = encodeURIComponent(query)
  const res = await requestSource(
    `https://doaj.org/api/search/articles/${encoded}?pageSize=${limit}`,
    { headers: { "User-Agent": UA }, signal }
  )
  const data = await res.json()
  const items = indexRows(data?.results, data?.total)

  return items
    .map((row: any): ScholarlyPaper | null => {
      const bib = row?.bibjson || {}
      const title = String(bib.title || "").trim()
      if (!title) return null
      const authors = (bib.author || [])
        .map((a: any) => a?.name)
        .filter(Boolean)
      const year = publicationYear(bib.year)
      const doi =
        (bib.identifier || []).find((i: any) => i.type === "doi")?.id || ""
      const link =
        (bib.link || []).find((l: any) => l.type === "fulltext")?.url ||
        (bib.link || [])[0]?.url ||
        ""
      const url = doi ? `https://doi.org/${doi}` : link
      if (!url) return null
      const abstract = String(bib.abstract || "")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
      return {
        key: `doaj:${row.id || doi || url}`,
        title,
        authors,
        year,
        summary: abstract,
        url,
        published: year ? String(year) : "",
        venue: bib.journal?.title || "",
        source: "doaj",
        externalIds: { DOI: doi, DOAJ: String(row.id || "") }
      }
    })
    .filter(Boolean) as ScholarlyPaper[]
}

export async function fetchDblp(
  query: string,
  limit = 15,
  signal?: AbortSignal
): Promise<ScholarlyPaper[]> {
  const params = new URLSearchParams({
    q: query,
    format: "json",
    h: String(limit)
  })
  const res = await requestSource(
    `https://dblp.org/search/publ/api?${params}`,
    {
      headers: { "User-Agent": UA },
      signal
    }
  )
  const data = await res.json()
  const hits = indexRows(
    data?.result?.hits?.hit,
    data?.result?.hits?.["@total"]
  )

  return hits
    .map((hit: any): ScholarlyPaper | null => {
      const info = hit?.info || {}
      const title = String(info.title || "").trim()
      if (!title) return null
      const authorsRaw = info.authors?.author
      const authors = Array.isArray(authorsRaw)
        ? authorsRaw
            .map((a: any) => (typeof a === "string" ? a : a.text))
            .filter(Boolean)
        : authorsRaw
          ? [typeof authorsRaw === "string" ? authorsRaw : authorsRaw.text]
          : []
      const year = publicationYear(info.year)
      const url =
        (Array.isArray(info.ee) ? info.ee[0] : info.ee) || info.url || ""
      if (!url) return null
      return {
        key: `dblp:${hit["@id"] || url}`,
        title,
        authors,
        year,
        summary: "",
        url,
        published: year ? String(year) : "",
        venue: info.venue || info.journal || "",
        source: "dblp",
        externalIds: { DBLP: String(hit["@id"] || ""), DOI: info.doi || "" }
      }
    })
    .filter(Boolean) as ScholarlyPaper[]
}

function decodeXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim()
}

function getTag(xml: string, tag: string): string {
  const match = xml.match(
    new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i")
  )
  return match ? decodeXml(match[1]) : ""
}

function getAuthors(entry: string): string[] {
  return [
    ...entry.matchAll(
      /<author>[\s\S]*?<name[^>]*>([\s\S]*?)<\/name>[\s\S]*?<\/author>/gi
    )
  ]
    .map(match => decodeXml(match[1]))
    .filter(Boolean)
}

function arxivQuery(phrases: string[]): string {
  return phrases
    .slice(0, 4)
    .map(phrase => 'all:"' + phrase.replace(/["\\]/g, " ").trim() + '"')
    .join(" OR ")
}

export async function fetchArxiv(
  query: string,
  limit = 24,
  signal?: AbortSignal
): Promise<ScholarlyPaper[]> {
  const params = new URLSearchParams({
    search_query: query,
    start: "0",
    max_results: String(limit),
    sortBy: "relevance",
    sortOrder: "descending"
  })
  const res = await requestSource(
    "https://export.arxiv.org/api/query?" + params,
    {
      headers: { "User-Agent": UA },
      signal
    }
  )
  const xml = await res.text()
  if (!/<feed\b/i.test(xml)) throw new Error("Invalid arXiv response")
  const papers: ScholarlyPaper[] = []
  for (const [, entry] of xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)) {
    const url = getTag(entry, "id")
    if (/arxiv\.org\/api\/errors/i.test(url))
      throw new Error("arXiv query rejected")
    const id = url.match(/^https?:\/\/arxiv\.org\/abs\/(.+)$/i)?.[1]
    const title = getTag(entry, "title")
    if (!id || !title) continue
    const published = getTag(entry, "published")
    papers.push({
      key: "arxiv:" + id,
      source: "arxiv",
      title,
      authors: getAuthors(entry),
      year: publicationYear(published),
      summary: getTag(entry, "summary"),
      url: "https://arxiv.org/abs/" + id,
      published,
      externalIds: {
        ArXiv: id.replace(/v\d+$/i, ""),
        DOI: getTag(entry, "arxiv:doi")
      }
    })
  }
  return papers
}

export type { LiteratureSearch } from "@/lib/research-contracts"

/** Score the user's query before the candidate cut, not just the most cited hits. */
export function topicRelevance(query: string) {
  const terms = Array.from(new Set(normalizeTitle(query).split(" "))).filter(
    term => term.length > 1 && !/^(the|for|and|in|of|on|with|to)$/i.test(term)
  )
  return (paper: Pick<ScholarlyPaper, "title" | "summary">) => {
    if (!terms.length) return 0
    const text = normalizeTitle(paper.title + " " + paper.summary)
    const words = new Set(text.split(" "))
    const hits = terms.filter(term =>
      /[\u3400-\u9fff]/.test(term) ? text.includes(term) : words.has(term)
    )
    return Math.round((100 * hits.length) / terms.length) / 100
  }
}

export async function searchMultiSource(
  topic: string,
  limit = 60,
  signal?: AbortSignal,
  refresh = false
) {
  const { phrases, domains, primaryEn, backgroundZh, backgroundEn } =
    literatureQueryPlan(topic)
  const perSource = Math.min(Math.max(Math.ceil(limit / 3), 12), 25)
  const bioHeavy = domains.some(d => d.id === "bio")
  type Query = {
    source: string
    query: string
    run: () => ReturnType<typeof readIndex>
    log?: LiteratureSearch
    rows?: ScholarlyPaper[]
  }
  signal?.throwIfAborted()
  const deadline = AbortSignal.timeout(12000)
  const budget = signal ? AbortSignal.any([signal, deadline]) : deadline
  const tasks: Query[] = []
  function search(
    source: string,
    adapter: (
      query: string,
      limit: number,
      signal?: AbortSignal
    ) => Promise<ScholarlyPaper[]>,
    query = primaryEn,
    count = perSource
  ) {
    tasks.push({
      source,
      query,
      run: () =>
        readIndex(source, query, count, refresh, () =>
          adapter(query, count, budget)
        )
    })
  }
  search("Semantic Scholar", fetchSemanticScholar)
  search("OpenAlex", fetchOpenAlex)
  search("Crossref", fetchCrossref)
  search("Europe PMC", fetchEuropePmc, primaryEn, bioHeavy ? perSource : 10)
  search("PubMed", fetchPubmed, primaryEn, bioHeavy ? perSource : 8)
  search("DOAJ", fetchDoaj, primaryEn, 10)
  search("DBLP", fetchDblp)
  search("arXiv", fetchArxiv, arxivQuery(phrases), Math.min(50, limit))

  // Distinct angles, without sending contextual notes or uploaded material.
  const zh = /[\u3400-\u9fff]/.test(primaryEn)
  const adjacent = phrases.find(
    value => value !== primaryEn && !/[\u3400-\u9fff]/.test(value)
  )
  search(
    "Semantic Scholar",
    fetchSemanticScholar,
    primaryEn + (zh ? " 局限" : " limitations"),
    8
  )
  search(
    "OpenAlex",
    fetchOpenAlex,
    primaryEn + (zh ? " 应用" : " deployment"),
    8
  )
  search(
    "Crossref",
    fetchCrossref,
    primaryEn + (zh ? " 评估方法" : " evaluation methods"),
    8
  )
  if (adjacent) search("OpenAlex", fetchOpenAlex, adjacent, 8)

  // Search independent indexes in parallel, one request at a time per index.
  // Stop extra angles after an error (especially 429), within one shared budget.
  // Record only attempted searches and merge primary hits in the planned order.
  const sources = Array.from(new Set(tasks.map(task => task.source)))
  await Promise.all(
    sources.map(async source => {
      for (const task of tasks) {
        if (task.source !== source) continue
        if (budget.aborted) break
        const { query } = task
        try {
          const { rows, cachedAt } = await task.run()
          task.rows = rows
          task.log = {
            source,
            query,
            count: rows.length,
            status: "ok",
            ...(cachedAt && { cachedAt })
          }
        } catch (error) {
          // Keep credentials, stack traces and provider response bodies out of archives.
          task.log = {
            source,
            query,
            count: 0,
            status: "error",
            ...(error instanceof SourceError
              ? { httpStatus: error.status }
              : {}),
            ...(deadline.aborted ||
            (error instanceof Error && error.name === "TimeoutError")
              ? { timedOut: true }
              : {})
          }
          break
        }
      }
    })
  )
  signal?.throwIfAborted()
  const groups = tasks.flatMap(task => (task.rows ? [task.rows] : []))
  const searches = tasks.flatMap(task => (task.log ? [task.log] : []))

  return {
    papers: mergeScholarlyPapers(groups, limit, topicRelevance(primaryEn)),
    sourcesUsed: Array.from(
      new Set(searches.filter(s => s.count).map(s => s.source))
    ),
    searches,
    domains,
    queryPlan: { phrases, primaryEn, backgroundZh, backgroundEn }
  }
}
