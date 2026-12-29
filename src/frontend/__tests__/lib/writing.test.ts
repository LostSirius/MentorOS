/** @jest-environment node */
import { POST } from "@/app/api/writing/route"
import { emptyExperiment } from "@/lib/experiment-types"
import {
  buildWritingGates,
  countProseUnits,
  emptyWritingBundle,
  nearWordLimit,
  normalizeWordLimit,
  normalizeWritingSession,
  writingToMarkdown,
  type WritingBundle
} from "@/lib/writing-types"
import { NextRequest } from "next/server"

const paper = {
  id: "P1",
  title: "Fact or Fiction: Verifying Scientific Claims",
  authors: ["David Wadden"],
  year: 2020,
  url: "https://aclanthology.org/2020.emnlp-main.609/",
  level: "L3" as const
}
const quote = "Accuracy 91.5%, change −2.0%, loss 0"
const attachment = {
  ...emptyExperiment("en"),
  status: "results_attached" as const,
  runLogs: ["", "--- sample97.log ---\n" + quote]
}
const evidence = {
  id: "E1",
  source: "log:2",
  quote,
  level: "L1" as const,
  supports: "Accuracy on sample",
  cannotSupport: "Other tasks"
}
const gates = (content: string, changes: Partial<WritingBundle> = {}) =>
  emptyWritingBundle("en", { content, mode: "intro", ...changes }).gates

describe("writing evidence and length checks", () => {
  it.each([
    "We achieved 91.5% accuracy.",
    "Results show a reduction.",
    "Our model outperformed the baseline.",
    "准确率为 91.5%。",
    "结果显示调整有帮助。",
    "实验结果表明有显著变化。",
    "F1 = 0.913."
  ])(
    "flags unsupported observations in draft and final, in any section: %s",
    content => {
      for (const publicationMode of ["draft", "final"] as const) {
        expect(gates(content, { publicationMode })).toContainEqual(
          expect.objectContaining({
            id: "g2-provenance",
            severity: "BLOCK"
          })
        )
      }
    }
  )

  it("allows plans in drafts but does not let them conceal a later unsupported result", () => {
    const plan = "If accuracy reaches 91.5%, we will test the holdout set."
    expect(gates(plan)[0].severity).toBe("CLEAR")
    expect(
      gates("If we achieve 91.5% accuracy, we will compare baselines.")[0]
        .severity
    ).toBe("CLEAR")
    expect(gates("若准确率达到 91.5%，将继续评估。")[0].severity).toBe("CLEAR")
    expect(gates("若我们达到 91.5%，则评估第二批数据。")[0].severity).toBe(
      "CLEAR"
    )
    expect(gates("See Section 2 for the F1 metric.")[0].severity).toBe("CLEAR")
    expect(
      gates("We will evaluate the proposed metric.", {
        mode: "draft_section",
        section: "results",
        publicationMode: "final"
      })[0].severity
    ).toBe("BLOCK")
    expect(
      gates("The difference was significant (p < 0.05).")[0].severity
    ).toBe("BLOCK")
    expect(gates(plan, { publicationMode: "final" })[0].severity).toBe("BLOCK")
    expect(gates(plan + " We achieved 91.5% accuracy.")[0].severity).toBe(
      "BLOCK"
    )
    expect(
      gates("A non-empirical argument about the scope of a definition.")[0]
        .severity
    ).toBe("CLEAR")
  })

  it("requires the matching observation and literal signed values, independent of the filename", () => {
    const base = emptyWritingBundle("en", {
      mode: "draft_section",
      section: "results",
      publicationMode: "final",
      experimentCreatedAt: attachment.createdAt,
      content: "We achieved 91.5% accuracy.",
      evidenceMap: [evidence]
    })
    const check = (draft: Partial<WritingBundle> = {}) =>
      buildWritingGates({ ...base, ...draft }, { experimentRecord: attachment })
    expect(check()[0].severity).toBe("CLEAR")
    expect(
      check({ content: "Loss: 0. Accuracy improved by −2.0%." })[0].severity
    ).toBe("CLEAR")
    for (const content of [
      "Accuracy: 97%.",
      "Accuracy improved by 2.0%.",
      "Accuracy: 91.5."
    ]) {
      expect(check({ content })[0].id).toBe("g2-result-number")
    }
    expect(
      check({ evidenceMap: [{ ...evidence, source: "log:1" }] })[0].id
    ).toBe("g2-result-quote")
    expect(
      check({ evidenceMap: [{ ...evidence, quote: "sample97.log" }] })[0].id
    ).toBe("g2-result-quote")
    expect(
      check({ evidenceMap: [{ ...evidence, quote: "1.5%" }] })[0].severity
    ).toBe("BLOCK")
    expect(check({ experimentCreatedAt: "older" })[0].id).toBe("g2-provenance")
    expect(
      buildWritingGates(base, {
        experimentRecord: { ...attachment, status: "recipe_locked" },
        hasExperimentResults: true
      })[0].id
    ).toBe("g2-provenance")
  })

  it("distinguishes weak literature support from an original measurement", () => {
    const content = "Related work reported 82% accuracy [P1]."
    const sources = [{ ...paper, level: "L2" as const }]
    expect(gates(content, { sources })[0]).toMatchObject({
      id: "g2-citation-strength",
      severity: "WARN"
    })
    expect(
      gates(content, { sources, publicationMode: "final" })[0].severity
    ).toBe("BLOCK")
    expect(
      gates("Earlier work on this topic [P1].", { sources })[0].severity
    ).toBe("CLEAR")
    expect(gates("Prior work [P9].", { sources })[0].id).toBe(
      "g1-citation-source"
    )
  })

  it("keeps copied evidence rows and Markdown delimiters literal in bilingual exports", () => {
    const raw = "one,1\n```\n# still data\ntwo,2"
    const bundle = emptyWritingBundle("en", {
      content: "Report from the example.",
      evidenceMap: [{ ...evidence, quote: raw }]
    })
    const markdown = writingToMarkdown(bundle)
    expect(markdown).toContain("## Evidence map")
    expect(markdown).toContain("````text\n" + raw + "\n````")
    expect(writingToMarkdown({ ...bundle, locale: "zh" })).toContain(raw)
    expect(
      writingToMarkdown({ ...bundle, publicationMode: "final", gates: [] })
    ).toContain("Working draft")
  })

  it("makes blocked exports identifiable and keeps the pinned bibliography and map in v1", () => {
    const draft = emptyWritingBundle("zh", {
      content: "既有研究 [P1]。[TODO]",
      sources: [paper],
      publicationMode: "final",
      evidenceMap: [evidence]
    })
    const md = writingToMarkdown(draft)
    expect(md).toContain("工作草稿")
    expect(md).not.toContain("稿件模式 · 终稿")
    expect(md).toContain("## 正文")
    expect(md).toContain("## 证据对照")
    expect(md).toContain(paper.url)
    expect(md).toContain(quote)
    expect(normalizeWritingSession(draft).current).toEqual(draft)
    const legacy = { ...draft, sources: undefined }
    expect(normalizeWritingSession(legacy).current?.content).toBe(draft.content)
  })

  it("uses non-space Unicode code points in Chinese and words in English", () => {
    expect(countProseUnits("中 𠀀\t文\n。", "chars")).toBe(4)
    expect(
      countProseUnits("A naïve, well-designed pilot’s 𠀀中文", "words")
    ).toBe(7)
    expect(countProseUnits("   ", "words")).toBe(0)
    expect(normalizeWordLimit(true)).toBeNull()
    expect(normalizeWordLimit(300000)).toBe(200000)
    expect(nearWordLimit(2, 3)).toBe(false)
    expect(nearWordLimit(9, 10)).toBe(true)
    expect(gates("one two", { wordLimit: 3 })[0].severity).toBe("CLEAR")
    expect(gates("one two", { wordLimit: 1 })[0].severity).toBe("WARN")
    expect(
      gates("one two", { wordLimit: 1, publicationMode: "final" })[0].severity
    ).toBe("BLOCK")
  })
})

describe("/api/writing", () => {
  const originalFetch = global.fetch
  const request = jest.fn()
  beforeEach(() => {
    global.fetch = request.mockReset()
  })
  afterEach(() => {
    global.fetch = originalFetch
  })
  const answer = (content: string) =>
    request.mockResolvedValueOnce(Response.json({ message: { content } }))
  const prompt = () =>
    JSON.parse(request.mock.calls[0][1].body).messages.at(-1).content
  const submit = async (input: object = {}) => {
    const res = await POST(
      new NextRequest("http://localhost/api/writing", {
        method: "POST",
        body: JSON.stringify({
          mode: "draft_section",
          section: "method",
          userMaterials: "Research notes",
          provider: "ollama",
          locale: "en",
          chatSettings: { model: "test" },
          ...input
        })
      })
    )
    return { status: res.status, body: await res.json() }
  }

  it.each([
    "",
    "invalid",
    "[]",
    "{}",
    '{"content":{}}',
    '{"content":false}',
    '{"content":"  "}',
    '{"content":"(Placeholder outline)"}',
    '{"content":"（占位大纲）"}'
  ])(
    "does not replace a manuscript with a placeholder when output is invalid: %p",
    async bad => {
      answer(bad)
      const { status, body } = await submit({
        userDraft: "Keep me",
        locale: "zh"
      })
      expect(status).toBe(502)
      expect(body.bundle).toBeUndefined()
      expect(body.message).toContain("原稿已保留")
    }
  )

  it("preserves provider failure status and does not expose manuscript text", async () => {
    request.mockRejectedValueOnce(new Error("Private data"))
    const { status, body } = await submit({ userDraft: "Original" })
    expect(status).toBe(502)
    expect(body.bundle).toBeUndefined()
    expect(JSON.stringify(body)).not.toContain("Private data")
  })

  it.each([
    { mode: "polish" },
    { mode: "unknown" },
    { userMaterials: [] },
    { userDraft: 9 },
    { section: "results", publicationMode: "final" },
    {
      section: "results",
      publicationMode: "final",
      experimentRecord: { ...attachment, status: "recipe_locked" }
    },
    {
      section: "results",
      publicationMode: "final",
      experimentRecord: { ...attachment, ideaConfirmedAt: "old" }
    }
  ])("rejects unusable input before calling a provider %#", async input => {
    expect((await submit(input)).status).toBe(400)
    expect(request).not.toHaveBeenCalled()
  })

  it("uses real excerpts and ignores model-created metadata, gates and revision decisions", async () => {
    answer(
      JSON.stringify({
        content: "We achieved 91.5% accuracy.",
        evidenceMap: [evidence],
        gates: [{ severity: "BLOCK" }],
        sources: [paper],
        pendingSemanticDiffs: [{ before: "X", after: "Y" }]
      })
    )
    const { body } = await submit({
      section: "results",
      publicationMode: "final",
      experimentRecord: attachment,
      userMaterials: "X".repeat(16500) + "tail-material",
      locale: "zh",
      forceEnglish: true,
      wordLimit: 200
    })
    expect(request.mock.calls[0][0]).toMatch(/\/api\/chat$/)
    const system = JSON.parse(request.mock.calls[0][1].body).messages[0].content
    expect(system).toContain("Paper Drafting")
    expect(system).toContain("acceptedAt")
    expect(system.length).toBeLessThan(20000)
    expect(prompt()).toContain("tail-material")
    expect(prompt()).toContain("LENGTH CAP: 200 words")
    expect(prompt()).toContain("HAS EXPERIMENT RESULTS: yes")
    expect(prompt()).toContain(quote)
    expect(prompt()).toContain("log:2")
    expect(prompt()).not.toContain("sample97.log")
    expect(body.bundle).toMatchObject({
      sources: [],
      pendingSemanticDiffs: [],
      wordLimit: 200,
      locale: "en",
      evidenceMap: [evidence],
      experimentCreatedAt: attachment.createdAt,
      gates: [{ severity: "CLEAR" }]
    })
  })

  it("keeps an unconfirmed review separate from a source ledger and limits levels", async () => {
    answer(
      JSON.stringify({
        content: "Prior work on verification [P1].",
        sources: [{ ...paper, title: "Invented" }],
        evidenceMap: [
          { ...evidence, source: "[P1]", level: "L1" },
          { ...evidence, source: "P9", level: "L2" },
          { ...evidence, source: "memory", level: "L4" }
        ]
      })
    )
    const { body } = await submit({
      literatureHints: {
        sources: [paper],
        paperIds: ["P1"],
        abstracts: ["[P1] L3 · " + paper.title]
      },
      experimentRecord: {
        ...attachment,
        status: "recipe_locked",
        interpretation: { summary: "Obsolete" }
      }
    })
    expect(prompt()).toContain("unconfirmed literature draft")
    expect(prompt()).toContain("HAS EXPERIMENT RESULTS: no")
    expect(prompt()).not.toContain(quote)
    expect(prompt()).not.toContain("Obsolete")
    expect(body.bundle.sources).toEqual([paper])
    expect(body.bundle.evidenceMap).toMatchObject([
      { source: "P1", level: "L3" }
    ])
    expect(body.bundle.evidenceMap[0].quote).toBeUndefined()
  })
})
