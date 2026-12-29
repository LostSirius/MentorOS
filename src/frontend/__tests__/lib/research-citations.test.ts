import { normalizeLiteratureResult } from "@/lib/literature-result"
import {
  auditCitations,
  citationGates,
  citationMarkdown,
  getWritingLiteratureHints,
  normalizeCitationSources,
  packetSources
} from "@/lib/research-citations"

const paper = {
  id: "P1",
  authors: ["Tianyu Gao", "Howard Yen", "Jiatong Yu", "Danqi Chen"],
  year: 2023,
  title: "Enabling Large Language Models to Generate Text with Citations",
  url: "doi:10.18653/v1/2023.emnlp-main.398",
  code: null,
  summary: "Model-generated text",
  brief: "A card blurb"
}
const original = normalizeLiteratureResult({
  papers: [
    { ...paper, evidenceLevel: "L2", abstract: "Synthetic abstract fixture." }
  ],
  acceptedAt: "2025-01-01T00:00:00Z"
})
const sources = packetSources(original)
const changed = normalizeLiteratureResult({
  papers: [
    {
      ...paper,
      title: "Another paper",
      url: "https://aclanthology.org/2023.findings-emnlp.467/"
    }
  ]
})

describe("draft-bound references", () => {
  it("passes the original abstract without upgrading generated or legacy text", () => {
    const hints = getWritingLiteratureHints(original)
    expect(hints?.acceptedAt).toBe(original.acceptedAt)
    expect(hints?.abstracts?.[0]).toContain("Synthetic abstract")
    expect(JSON.stringify(hints)).not.toMatch(/card blurb|Model-generated/)
    expect(packetSources(changed)[0].level).toBe("L3")
    expect(getWritingLiteratureHints(changed)?.abstracts?.[0]).not.toContain(
      "Model-generated"
    )
  })

  it("does not remap P1 when a new search reuses the label", () => {
    const hints = getWritingLiteratureHints(changed, sources)
    expect(hints?.sources).toEqual(sources)
    expect(hints?.abstracts).toEqual([])
    expect(hints?.paperIds).toEqual([])
    expect(hints?.acceptedAt).toBeUndefined()
    expect(
      getWritingLiteratureHints(changed, undefined, "Legacy [P1].")?.sources
    ).toEqual([])
    expect(getWritingLiteratureHints(null, sources)?.sources).toEqual(sources)
    expect(
      getWritingLiteratureHints(original, sources)?.abstracts
    ).toHaveLength(1)
  })

  it("binds only cited papers, in first-use order, in both languages", () => {
    const list = [
      ...sources,
      {
        ...sources[0],
        id: "P2",
        title: "Title *[link](bad)* <tag>",
        level: "L3" as const
      }
    ]
    const draft = {
      content: "A [P2, P1]. B [P2].",
      sources: list,
      locale: "zh" as const
    }
    expect(auditCitations(draft).linked.map(p => p.id)).toEqual(["P2", "P1"])
    expect(citationGates(draft)).toMatchObject([
      { id: "g2-citation-metadata", severity: "WARN" }
    ])
    const md = citationMarkdown(draft)
    expect(md).toContain("正文引用来源")
    expect(md).toContain("https://doi.org/10.18653/v1/2023.emnlp-main.398")
    expect(md).toContain("Tianyu Gao")
    expect(md).not.toMatch(/<tag>|\]\(bad\)/)
    expect(md.match(/\[P2\]/g)).toHaveLength(1)
    expect(
      citationMarkdown({ ...draft, content: "A [P1]", locale: "en" })
    ).not.toContain("P2")
    expect(
      citationMarkdown({ ...draft, content: "Example [1] and [Author, 2023]." })
    ).toBe("")
  })

  it.each(["[P0]", "[P1–P2]", "[P42]", "[P1, 2]"])(
    "flags unresolved %s",
    content => {
      const draft = { content, sources, locale: "en" as const }
      expect(citationGates(draft)[0].severity).toBe("BLOCK")
      expect(citationMarkdown(draft)).toContain("Missing")
    }
  )

  it.each([
    "javascript:foo",
    "https://example.com/paper",
    "https://user:secret@test.edu/1",
    "https://doi.org/unknown",
    ""
  ])("does not turn invalid metadata into a link (%s)", url => {
    const draft = { content: "[P1]", sources: [{ ...sources[0], url }] }
    expect(auditCitations(draft).missing).toEqual(["P1"])
  })

  it("detects collisions and keeps all model-visible IDs aligned with context", () => {
    const conflict = normalizeCitationSources([paper, { ...paper, year: 2024 }])
    expect(
      auditCitations({ content: "[P1]", sources: conflict }).missing
    ).toEqual(["P1"])
    const hints = getWritingLiteratureHints(
      normalizeLiteratureResult({
        papers: Array.from({ length: 12 }, (_, i) => ({
          ...paper,
          id: "P" + (i + 1)
        }))
      })
    )
    expect(hints?.sources).toHaveLength(12)
    expect(hints?.abstracts).toHaveLength(8)
    expect(hints?.paperIds).toHaveLength(8)
  })
})
