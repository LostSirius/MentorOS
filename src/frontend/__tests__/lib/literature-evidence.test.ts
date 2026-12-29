/** @jest-environment node */

import {
  literatureQueryPlan,
  literatureQuestions
} from "@/lib/literature-brief"
import {
  mergeScholarlyPapers,
  type ScholarlyPaper,
  topicRelevance
} from "@/lib/server/scholarly-search"
import { normalizeTitle } from "@/lib/server/scholarly-records"
import { selectLiteratureEvidence } from "@/lib/server/literature-selection"
import { literatureCitationChecks } from "@/lib/server/literature-citations"
import { normalizeLiteratureSurvey } from "@/lib/server/literature-synthesis"

// The identifiers below are for PRISMA-S and ASySD. All provider responses,
// prose and deliberately corrupted metadata in this file are test fixtures.
const DOI = "10.1186/s13643-020-01542-z"
const OTHER_DOI = "10.1186/s12915-023-01686-z"
const title =
  "PRISMA-S: an extension to the PRISMA Statement for Reporting Literature Searches in Systematic Reviews"
const summary =
  "The authors present a checklist for documenting literature searches."
const record = (values: Partial<ScholarlyPaper> = {}): ScholarlyPaper => ({
  key: "cr:" + DOI,
  source: "crossref",
  title,
  authors: ["Melissa L. Rethlefsen"],
  year: 2021,
  published: "2021-01-26",
  url: "https://doi.org/" + DOI,
  summary,
  ...values
})
const second = record({
  key: "cr:" + OTHER_DOI,
  title:
    "The Automated Systematic Search Deduplicator (ASySD): a rapid, open-source, interoperable tool to remove duplicate citations in biomedical systematic reviews",
  authors: ["Kaitlyn Hair"],
  year: 2023,
  published: "2023",
  url: "https://doi.org/" + OTHER_DOI,
  summary: "ASySD detects duplicate citations from literature searches."
})
const select = (records: ScholarlyPaper[]) =>
  selectLiteratureEvidence(records, "literature", 8)

describe("scholarly record reconciliation", () => {
  it("folds Unicode punctuation, preserving letters and technical symbols", () => {
    expect(normalizeTitle("Проверка — Étude：检索")).toBe(
      normalizeTitle("проверка étude 检索")
    )
    expect(normalizeTitle("C++")).not.toBe(normalizeTitle("C"))
  })

  it("preserves all provider provenance, the best available abstract, DOI and count across repeated merges", () => {
    const first = record({
      source: "pubmed",
      summary: "",
      citationCount: 23,
      url: "https://pubmed.ncbi.nlm.nih.gov/33499930/",
      externalIds: { PMID: "33499930" }
    })
    const merged = mergeScholarlyPapers(
      [
        [first],
        [
          record({
            title: title.replace(":", "—"),
            url: "http://dx.doi.org/" + DOI,
            citationCount: 1,
            externalIds: { DOI: "doi:" + DOI }
          })
        ]
      ],
      5
    )
    const again = mergeScholarlyPapers(
      [
        merged,
        [
          record({
            source: "openalex",
            url: "https://doi.org/" + DOI.toUpperCase(),
            summary: "",
            citationCount: 41
          })
        ]
      ],
      5
    )
    expect(again).toHaveLength(1)
    expect(again[0]).toMatchObject({
      url: "https://doi.org/" + DOI,
      externalIds: { PMID: "33499930", DOI },
      sources: ["pubmed", "crossref", "openalex"],
      summary,
      citationCount: 41
    })
    expect(first.summary).toBe("")
  })

  it("does not collapse identical titles belonging to different DOIs", () => {
    expect(
      mergeScholarlyPapers([[record(), record({ url: second.url })]], 8)
    ).toHaveLength(2)
  })

  it("marks possible reports of one study without choosing a DOI for the author", async () => {
    const journal = record({
      title: title.toLowerCase() + "<sup/>.",
      source: "europe-pmc",
      url: "https://doi.org/10.5195/jmla.2021.962"
    })
    const { papers } = await select(
      mergeScholarlyPapers([[record(), journal, second]], 8)
    )
    expect(papers).toHaveLength(3)
    const a = papers.find(item => item.url.endsWith(DOI))!
    const b = papers.find(item => item.url === journal.url)!
    expect(a.sameTitleIds).toEqual([b.id])
    expect(b.sameTitleIds).toEqual([a.id])
    expect(b.title).not.toContain("<sup")
    const result = normalizeLiteratureSurvey(
      {},
      {
        topic: "Search reporting",
        locale: "en",
        papers,
        questions: [],
        searches: [],
        excludedConflicts: 0
      }
    )
    expect(result.quality.limitations.join(" ")).toContain(
      "independent studies"
    )
    expect(result.gates).toContainEqual(
      expect.objectContaining({ id: "G3.Coverage", severity: "WARN" })
    )
    expect(result.references.join(" ")).toContain(journal.url)
    expect(result.references.join(" ")).toContain("https://doi.org/" + DOI)
  })

  it("keeps the contents of scientific subscripts and comparisons in titles", () => {
    const [paper] = mergeScholarlyPapers(
      [[record({ title: "H<sub>2</sub>O &amp; x < y" })]],
      1
    )
    expect(paper.title).toBe("H2O & x < y")
  })

  it.each([
    { title: second.title },
    { year: 2023 },
    { authors: second.authors }
  ])(
    "quarantines incompatible metadata sharing the same identifier: %p",
    async conflicting => {
      const records = mergeScholarlyPapers([[record(), record(conflicting)]], 8)
      expect(records).toHaveLength(2)
      expect(await select(records)).toEqual({
        papers: [],
        excludedConflicts: 2
      })
    }
  )

  it("discards unsafe or contradictory locators, placeholder authors and missing dates without adding the current year", () => {
    const bad = [
      record({ url: "javascript:alert(1)" }),
      record({ url: "https://fake.example.org/record" }),
      record({ url: "https://doi.org/invalid" }),
      record({ url: "https://name:pass@host.org/path" }),
      record({ externalIds: { DOI: OTHER_DOI } }),
      record({ authors: ["John Doe"] }),
      record({ year: 0, published: "" })
    ]
    expect(mergeScholarlyPapers([bad], 12)).toEqual([])
  })

  it("keeps an on-topic result ahead of high citation counts before limiting the candidate pool", () => {
    const records = mergeScholarlyPapers(
      [[record({ citationCount: 10000 }), second]],
      1,
      topicRelevance("ASySD")
    )
    expect(records[0].url).toBe(second.url)
  })

  it.each([
    "No abstract available.",
    "Not available",
    "暂无摘要",
    "[object Object]",
    "…"
  ])(
    "does not count missing-abstract display text as L2 evidence: %s",
    async placeholder => {
      const result = await select(
        mergeScholarlyPapers([[record({ summary: placeholder })]], 1)
      )
      expect(result.papers[0]).toMatchObject({
        abstract: "",
        evidenceLevel: "L3"
      })
    }
  )
})

describe("citation boundaries and handoff", () => {
  it("retains the original query when the Chinese topic has no domain match", () => {
    const plan = literatureQueryPlan("敦煌壁画色彩")
    expect(plan.primaryEn).toBe("敦煌壁画色彩")
    expect(plan.phrases).not.toContain("machine learning")
    expect(literatureQueryPlan("RAG for historical archives").primaryEn).toBe(
      "RAG for historical archives"
    )
  })

  it("keeps default questions unlocked and ignores duplicate and blank questions", () => {
    expect(literatureQuestions("literature", "en").map(q => q.locked)).toEqual([
      false,
      false
    ])
    expect(
      literatureQuestions("literature", "en", [
        { text: "  A? ", locked: true },
        { text: "" },
        { text: "A?" },
        { text: "B?", locked: "yes" }
      ])
    ).toEqual([
      { id: "RQ1", text: "A?", locked: true },
      { id: "RQ2", text: "B?", locked: false }
    ])
  })

  it.each([
    "Missing the first citation. The next sentence is cited [P1].",
    "Only part is cited [P1]. 不带引用的第二句。",
    "An out-of-range identifier [P1] [P91].",
    "Ambiguous grouped citation [P1,P2].",
    "Truncated citation [P1] [P2.",
    "A bare paper ID P8 is not a citation [P1].",
    "A secondary reference (Author, 2021) [P1].",
    "External link https://example.com [P1].",
    "A new DOI " + OTHER_DOI + " [P1].",
    "Accuracy is 95% [P1].",
    "Fine-tuned on 250 samples [P1].",
    "提升了百分之八 [P1]。",
    "2019 introduced this method [P1].",
    "The study used 2021 samples [P1].",
    "The study used ２１ samples [P1].",
    "A different author et al. reported the result [P1]."
  ])("drops generated prose outside the evidence set: %s", async bad => {
    const { papers } = await select([record(), second])
    const checks = literatureCitationChecks(papers)
    expect(checks.prose(bad)).toBe("")
    expect(checks.issues.size).toBeGreaterThan(0)
  })

  it("accepts separate valid IDs per sentence, rejects cross-card assignments and metadata-only claims", async () => {
    const { papers } = await select([record(), second])
    const check = literatureCitationChecks(papers)
    expect(check.prose("报告规范与自动去重的目标不同 [P1] [P2]。")).toContain(
      "[P2]"
    )
    expect(
      check.prose("PRISMA-S in 2021 addresses search reporting [P1].")
    ).toContain("[P1]")
    expect(check.prose("Wrong card [P2].", ["P1"])).toBe("")
    const metadata = await select([record({ summary: "" })])
    expect(
      literatureCitationChecks(metadata.papers).prose("Detailed methods [P1].")
    ).toBe("")
  })

  it("binds model fields by unique ID and ignores fabricated bibliography, timelines, scores and gates", async () => {
    const { papers } = await select([record(), second])
    const packet = normalizeLiteratureSurvey(
      {
        topic: "Injected",
        papers: [
          { id: "P2", brief: "ASySD examines deduplication [P2]." },
          { id: "P1", url: second.url, summary: "Inconsistent record [P1]." }
        ],
        lineage: {
          threads: [
            { name: "Bad", description: "Wrong ID [P9].", paperIds: ["P9"] }
          ]
        },
        review: {
          abstract: "The studies address literature searches [P1] [P2].",
          sections: [
            { heading: "Methods", content: "Unsupported [P8]." },
            null
          ],
          gaps: [
            "Misleading 40% [P1].",
            "Crossed metadata [P1].",
            "An open question [P2]."
          ]
        },
        quality: { codeCoverage: 1, topicRelevanceEstimate: 19 },
        references: ["Injected"],
        gates: [{ id: "G1", severity: "CLEAR", message: "Injected" }],
        timeline: [{ paperId: "P3", year: 0 }],
        supplemental: "Injected"
      },
      {
        topic: "literature",
        locale: "en",
        papers,
        questions: literatureQuestions("literature", "en"),
        searches: [],
        excludedConflicts: 0
      }
    )
    expect(packet.papers[0].abstract).toBe(summary)
    expect(packet.papers[0].summary).not.toContain("Inconsistent")
    expect(packet.papers[1].brief).toContain("ASySD")
    expect(packet.lineage?.threads).toEqual([])
    expect(packet.review.sections).toEqual([])
    expect(packet.review.gaps).toEqual(["An open question [P2]."])
    expect(packet.review.abstract).not.toContain("The studies address")
    expect(packet.quality.codeCoverage).toBe(0)
    expect(packet.timeline.map(item => item.year)).toEqual([2021, 2023])
    expect(packet.references[0]).toContain(DOI)
    expect(packet.gates).toContainEqual(
      expect.objectContaining({ id: "G3.Citation", severity: "BLOCK" })
    )
    expect(JSON.stringify(packet)).not.toContain("Injected")
  })

  it("refuses duplicate paper IDs, even if the first item appears valid", async () => {
    const { papers } = await select([record()])
    const check = literatureCitationChecks(papers)
    expect(check.paperDetails([{ id: "P1" }, { id: "P1" }]).size).toBe(0)
  })
})
