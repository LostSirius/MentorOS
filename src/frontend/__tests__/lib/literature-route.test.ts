/** @jest-environment node */

import { NextRequest } from "next/server"
import { scholarlyCache } from "@/lib/server/scholarly-cache"
import { POST } from "@/app/api/literature-review/route"
import { literatureMarkdown, searchOutcome } from "@/lib/literature-result"
import { selectLiteratureEvidence } from "@/lib/server/literature-selection"
import {
  fetchOpenAlex,
  searchMultiSource,
  fetchSemanticScholar
} from "@/lib/server/scholarly-search"

const title =
  "PRISMA-S: an extension to the PRISMA Statement for Reporting Literature Searches in Systematic Reviews"
const doi = "10.1186/s13643-020-01542-z"
const abstract =
  "The authors present a checklist for documenting literature searches."
const questions = [
  { id: "RQ1", text: "What does the checklist cover?", locked: true },
  { id: "RQ2", text: "What is its aim?", locked: true }
]

function request(custom: Record<string, unknown> = {}) {
  return new NextRequest("http://localhost/api/literature-review", {
    method: "POST",
    body: JSON.stringify({
      chatSettings: { model: "test-model", temperature: 0.1 },
      provider: "ollama",
      topic: "literature searches",
      contextNotes: "LOCAL_NOTE_DO_NOT_SEARCH",
      researchQuestions: questions,
      ...custom
    })
  })
}

const paper = {
  title,
  abstract,
  authors: [{ name: "Melissa L. Rethlefsen" }],
  year: 2021,
  url: "https://pubmed.ncbi.nlm.nih.gov/33499930/",
  externalIds: { DOI: doi, PMID: "33499930" }
}
const model = {
  papers: [
    { id: "P1", summary: "The paper proposes a reporting checklist [P1]." }
  ],
  review: {
    abstract: "PRISMA-S concerns reporting [P1].",
    sections: [
      {
        heading: "Search documentation",
        content: "The work presents a checklist [P1]."
      }
    ],
    answersToRQs: [
      {
        questionId: "RQ2",
        answer: "The checklist facilitates reporting [P1]."
      },
      { questionId: "RQ1", answer: "It covers literature searches [P1]." }
    ]
  },
  quality: { codeCoverage: 1 },
  references: ["Injected bibliography"]
}

function mockSources(
  options: {
    record?: typeof paper | null
    additional?: typeof paper
    content?: string
    modelFailed?: boolean
    outage?: boolean
    crossref?: boolean
  } = {}
) {
  const calls: URL[] = []
  const prompts: string[] = []
  jest.spyOn(global, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(String(input))
    calls.push(url)
    if (options.outage) return new Response("", { status: 503 })
    if (url.pathname.endsWith("/api/chat")) {
      const { messages } = JSON.parse(String(init?.body))
      prompts.push([messages[0].content, messages[1].content].join("\n"))
      if (options.modelFailed) throw new Error("SECRET_MODEL_FAILURE")
      return Response.json({
        message: { content: options.content ?? JSON.stringify(model) }
      })
    }
    if (url.hostname === "api.semanticscholar.org") {
      const record = options.record === undefined ? paper : options.record
      return Response.json({
        data: [record, options.additional].filter(Boolean)
      })
    }
    if (url.hostname === "api.crossref.org" && options.crossref) {
      return Response.json({
        message: {
          items: [
            {
              title: [title],
              DOI: doi,
              URL: "http://dx.doi.org/" + doi,
              author: [{ given: "Melissa", family: "Rethlefsen" }],
              "published-online": { "date-parts": [[2021]] },
              "is-referenced-by-count": 5
            }
          ]
        }
      })
    }
    if (url.hostname === "api.openalex.org")
      return new Response("", { status: 429 })
    if (url.hostname === "export.arxiv.org")
      return new Response("<feed></feed>")
    if (url.hostname === "api.crossref.org")
      return Response.json({ message: { items: [] } })
    if (url.hostname === "www.ebi.ac.uk") return Response.json({ hitCount: 0 })
    if (url.hostname === "eutils.ncbi.nlm.nih.gov")
      return Response.json({ esearchresult: { idlist: [] } })
    if (url.hostname === "doaj.org") return Response.json({ results: [] })
    if (url.hostname === "dblp.org")
      return Response.json({ result: { hits: { "@total": "0" } } })
    throw new Error("Unexpected external request")
  })
  return { calls, prompts }
}

afterEach(() => {
  jest.restoreAllMocks()
  scholarlyCache.clear()
})

describe("literature review route, no external requests", () => {
  it("distinguishes an HTTP 200 error body from an empty index and preserves other results", async () => {
    const fetcher = jest
      .spyOn(global, "fetch")
      .mockImplementation(async url => {
        switch (new URL(String(url)).hostname) {
          case "api.semanticscholar.org":
            return Response.json({ data: [paper] })
          case "api.openalex.org":
            return new Response("limited", { status: 429 })
          case "www.ebi.ac.uk":
            return Response.json({ hitCount: 0 })
          case "dblp.org":
            return new Response("<!doctype html><title>not a result</title>")
          case "export.arxiv.org":
            return new Response("<feed></feed>")
          case "eutils.ncbi.nlm.nih.gov":
            return String(url).includes("esearch")
              ? Response.json({ esearchresult: { idlist: ["123"] } })
              : Response.json({ error: "missing summary" })
          default:
            return Response.json({ error: "PRIVATE_PROVIDER_NOTICE" })
        }
      })
    const result = await searchMultiSource("search reporting")
    expect(result.papers).toHaveLength(1)
    expect(result.sourcesUsed).toEqual(["Semantic Scholar"])
    for (const source of ["DOAJ", "Crossref", "DBLP", "PubMed"]) {
      expect(result.searches.find(row => row.source === source)).toMatchObject({
        status: "error",
        count: 0
      })
    }
    expect(
      result.searches.find(row => row.source === "Europe PMC")
    ).toMatchObject({ status: "ok", count: 0 })
    expect(
      result.searches.find(row => row.source === "OpenAlex")
    ).toMatchObject({ status: "error", httpStatus: 429 })
    expect(
      fetcher.mock.calls.filter(([url]) =>
        String(url).includes("api.openalex.org")
      )
    ).toHaveLength(1)
    expect(JSON.stringify(result)).not.toContain("PRIVATE_PROVIDER_NOTICE")
  })

  it("merges independent provider responses, separates original evidence, and reports partial source outages", async () => {
    const { calls, prompts } = mockSources({ crossref: true })
    const response = await POST(request())
    const packet = await response.json()
    expect(response.status).toBe(200)
    expect(packet).toMatchObject({
      version: 1,
      locale: "en",
      researchQuestions: questions,
      evidence: {
        stats: { selected: 1, poolSize: 1, requested: 18 },
        papers: [
          {
            id: "P1",
            title,
            abstract,
            summary: abstract,
            evidenceLevel: "L2",
            url: "https://doi.org/" + doi,
            sources: ["semantic-scholar", "crossref"]
          }
        ]
      }
    })
    expect(packet.papers[0].summary).toBe(model.papers[0].summary)
    expect(packet.papers[0].abstract).toBe(abstract)
    expect(
      packet.review.answersToRQs.map((item: any) => item.questionId)
    ).toEqual(["RQ1", "RQ2"])
    expect(packet.gates).toContainEqual(
      expect.objectContaining({ id: "G3.Angle", severity: "CLEAR" })
    )
    expect(packet.gates).toContainEqual(
      expect.objectContaining({ id: "G3.Coverage", severity: "WARN" })
    )
    expect(packet.evidence.searches).toContainEqual(
      expect.objectContaining({
        source: "OpenAlex",
        status: "error",
        httpStatus: 429
      })
    )
    expect(literatureMarkdown(packet, true)).toContain("请求限流 (HTTP 429)")
    expect(literatureMarkdown(packet, false)).toContain(
      "rate limited (HTTP 429)"
    )
    expect(packet.evidence.searches).toContainEqual(
      expect.objectContaining({ source: "Crossref", count: 1 })
    )
    expect(packet.evidence.source).not.toContain("GitHub")
    expect(packet.references[0]).toContain("https://doi.org/" + doi)
    expect(packet.quality.codeCoverage).toBe(0)
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toContain(questions[0].text)
    expect(prompts[0].split("Input JSON:").at(-1)).not.toContain("[P2]")
    expect(
      calls.filter(url => url.hostname === "export.arxiv.org")
    ).toHaveLength(1)
    expect(
      calls.filter(url => url.hostname === "api.openalex.org")
    ).toHaveLength(1)
    expect(
      calls.filter(url => url.hostname === "api.crossref.org")
    ).toHaveLength(2)
    expect(
      packet.evidence.searches.filter(
        (entry: { source: string }) => entry.source === "OpenAlex"
      )
    ).toHaveLength(1)
    expect(
      calls.some(
        url =>
          url.href.includes("LOCAL_NOTE") || url.hostname === "api.github.com"
      )
    ).toBe(false)
    expect(JSON.stringify(packet)).not.toContain("LOCAL_NOTE")
  })

  it("reports clipped notes and abstracts, keeping the retrieval intact", async () => {
    const long = {
      ...paper,
      abstract: abstract + " word".repeat(1000) + " abstract-end"
    }
    const { prompts } = mockSources({ record: long })
    const response = await POST(
      request({ contextNotes: "x".repeat(7999) + "📔notes-end" })
    )
    const packet = await response.json()
    expect(response.status).toBe(200)
    expect(packet.evidence.papers[0].abstract).toContain("abstract-end")
    expect(prompts[0]).not.toMatch(/abstract-end|notes-end|\\ud83d/)
    const markdown = literatureMarkdown(packet, false)
    expect(markdown).toContain("7999 of")
    expect(markdown).toContain("4000 characters per abstract")
  })

  it("labels the original retrieval time, retries failures and empty queries, and renews expired records", async () => {
    const now = Date.parse("2026-06-04T09:30:00.000Z")
    const clock = jest.spyOn(Date, "now").mockReturnValue(now)
    const { calls, prompts } = mockSources()
    const count = (host: string) =>
      calls.filter(url => url.hostname === host).length
    const first = await (await POST(request())).json()
    expect(first.evidence.searches[0].cachedAt).toBeUndefined()
    const initial = count("api.semanticscholar.org")
    expect(initial).toBeGreaterThan(0)
    clock.mockReturnValue(now + 60_000)
    const repeat = await (
      await POST(request({ contextNotes: "Revised notes" }))
    ).json()
    expect(count("api.semanticscholar.org")).toBe(initial)
    expect(count("api.openalex.org")).toBe(2)
    expect(count("api.crossref.org")).toBe(4)
    expect(prompts[1]).toContain("Revised notes")
    expect(literatureMarkdown(repeat, true)).toContain(
      "缓存于 2026-06-04T09:30:00.000Z"
    )
    expect(literatureMarkdown(repeat, false)).toContain(
      "cached at 2026-06-04T09:30:00.000Z"
    )
    expect(JSON.stringify([...scholarlyCache.entries()])).not.toContain(
      "Revised notes"
    )
    clock.mockReturnValue(now + 60 * 60_000)
    const fresh = await (await POST(request())).json()
    expect(fresh.evidence.searches[0].cachedAt).toBeUndefined()
    expect(count("api.semanticscholar.org")).toBe(2 * initial)
    const indexCall = jest
      .mocked(fetch)
      .mock.calls.find(([url]) =>
        String(url).includes("api.semanticscholar.org")
      )
    expect(indexCall?.[1]?.cache).toBe("no-store")
  })

  it("evicts an earlier success when a forced refresh fails", async () => {
    const opts = { outage: false }
    mockSources(opts)
    expect((await POST(request())).status).toBe(200)
    opts.outage = true
    const refreshed = await POST(request({ refreshSources: true }))
    expect(refreshed.status).toBe(503)
    expect((await refreshed.json()).searches[0]).toMatchObject({
      httpStatus: 503
    })
    expect((await POST(request())).status).toBe(503)
  })

  it("distinguishes a zero result from provider and timeout errors, including old snapshots", () => {
    const row = {
      source: "OpenAlex",
      query: "Fixture",
      count: 0,
      status: "error" as const
    }
    expect(searchOutcome({ ...row, status: "ok" }, true)).toBe("0")
    expect(searchOutcome({ ...row, timedOut: true }, true)).toBe("请求超时")
    expect(searchOutcome({ ...row, httpStatus: 503 }, false)).toContain("503")
    expect(searchOutcome(row, true)).toBe("请求失败")
  })

  it("does not start retrieval for a session that already closed", async () => {
    const fetcher = jest
      .spyOn(global, "fetch")
      .mockRejectedValue(new Error("unexpected request"))
    const controller = new NextRequest(request(), {
      signal: AbortSignal.abort()
    })
    expect((await POST(controller)).status).toBe(499)
    expect(fetcher).not.toHaveBeenCalled()
  })

  it("cancels scholarly retrieval on session change without starting synthesis", async () => {
    const r = request()
    const abort = new AbortController()
    const controller = new NextRequest(r, { signal: abort.signal })
    const signals: AbortSignal[] = []
    jest.spyOn(global, "fetch").mockImplementation(async (_, init) => {
      if (init?.signal) signals.push(init.signal)
      abort.abort()
      return Response.json({})
    })
    expect((await POST(controller)).status).toBe(499)
    expect(signals.length).toBeGreaterThan(0)
    expect(signals.every(s => s.aborted)).toBe(true)
  })

  it.each([
    [{ record: null }, 404],
    [{ outage: true }, 503]
  ] as const)(
    "distinguishes no matches from failed retrieval %p",
    async (options, status) => {
      const { prompts } = mockSources(options)
      const response = await POST(request({ locale: "zh" }))
      expect(response.status).toBe(status)
      expect((await response.json()).message).toMatch(/[\u4e00-\u9fff]/)
      expect(prompts).toHaveLength(0)
    }
  )

  it("uses only IDs with usable abstracts in prompt examples, even if the top hit has no abstract", async () => {
    const { prompts } = mockSources({
      record: { ...paper, abstract: "" },
      additional: {
        title:
          "The Automated Systematic Search Deduplicator (ASySD): a rapid, open-source, interoperable tool to remove duplicate citations in biomedical systematic reviews",
        authors: [{ name: "Kaitlyn Hair" }],
        year: 2023,
        url: "https://doi.org/10.1186/s12915-023-01686-z",
        externalIds: { DOI: "10.1186/s12915-023-01686-z", PMID: "" },
        abstract: "ASySD detects duplicate citations from literature searches."
      }
    })
    const packet = await (await POST(request({ topic: "PRISMA-S" }))).json()
    expect(packet.papers[0].evidenceLevel).toBe("L3")
    expect(packet.papers[1].evidenceLevel).toBe("L2")
    const shape = prompts[0].split("Input JSON:").at(-1)
    expect(shape).toContain("[P2]")
    expect(shape).not.toContain("[P1]")
    expect(packet.review.sections).toEqual([])
  })

  it("skips model calls on metadata-only input and keeps raw abstracts empty", async () => {
    const { prompts } = mockSources({ record: { ...paper, abstract: "" } })
    const packet = await (await POST(request({ locale: "zh-CN" }))).json()
    expect(packet.papers[0]).toMatchObject({
      evidenceLevel: "L3",
      abstract: "",
      code: null
    })
    expect(packet.evidence.papers[0]).toMatchObject({
      summary: "",
      abstract: ""
    })
    expect(packet.review.gaps).toEqual([])
    expect(packet.quality.limitations.join(" ")).toContain("书目信息")
    expect(prompts).toHaveLength(0)
  })

  it.each([{ modelFailed: true }, { content: "SECRET_MODEL_FAILURE{" }])(
    "falls back to retrieved records without guessing findings or leaking failed model outputs %p",
    async options => {
      mockSources(options)
      const packet = await (await POST(request())).json()
      expect(packet.evidence.papers[0].abstract).toBe(abstract)
      expect(packet.review.sections).toEqual([])
      expect(packet.review.gaps).toEqual([])
      expect(packet.review.answersToRQs[0].answer).toContain("unconfirmed")
      expect(packet.gates).toContainEqual(
        expect.objectContaining({ id: "G3.Citation", severity: "BLOCK" })
      )
      expect(JSON.stringify(packet)).not.toContain("SECRET_MODEL_FAILURE")
    }
  )

  it("never invents dates for malformed records, or reports them as selected", async () => {
    mockSources({ record: { ...paper, year: 0 } })
    const raw = await fetchSemanticScholar("literature")
    expect(raw[0].year).toBe(0)
    expect((await POST(request())).status).toBe(404)
  })

  it("preserves the full reconstructed OpenAlex abstract for downstream evidence", async () => {
    const word = "documentation"
    jest.spyOn(global, "fetch").mockResolvedValue(
      Response.json({
        results: [
          {
            display_name: title,
            publication_year: 2021,
            doi: "https://doi.org/" + doi,
            abstract_inverted_index: {
              [word]: Array.from({ length: 300 }, (_, i) => i)
            }
          }
        ]
      })
    )
    const result = await fetchOpenAlex("literature")
    expect(result[0].summary).toBe(Array(300).fill(word).join(" "))
  })

  it("only associates a public repository explicitly named by the retrieved abstract", async () => {
    const fetcher = jest.spyOn(global, "fetch").mockResolvedValue(
      Response.json({
        full_name: "crossref/rest-api-doc",
        private: false,
        stargazers_count: 1
      })
    )
    const { papers } = await selectLiteratureEvidence(
      [
        {
          key: "fixture",
          source: "crossref",
          title,
          authors: [],
          year: 2021,
          published: "2021",
          summary: "Fixture link https://github.com/CrossRef/rest-api-doc.",
          url: "https://doi.org/" + doi
        }
      ],
      "literature",
      1
    )
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0][0]).toBe(
      "https://api.github.com/repos/CrossRef/rest-api-doc"
    )
    expect(papers[0].code?.url).toBe("https://github.com/crossref/rest-api-doc")
  })
})
