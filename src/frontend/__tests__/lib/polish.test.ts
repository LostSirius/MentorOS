/** @jest-environment node */
import { POST } from "@/app/api/polish/route"
import { NextRequest } from "next/server"
import {
  canReviewEdits,
  decidePolishEdit,
  editDraft,
  polishProposal,
  polishRange,
  polishRisks
} from "@/lib/polish-edits"
import {
  applyAcceptedDiffs,
  applyScopedRewrite,
  buildWritingGates,
  emptyWritingBundle,
  normalizeWritingSession,
  writingToMarkdown,
  type WritingBundle
} from "@/lib/writing-types"
import { emptyExperiment } from "@/lib/experiment-types"

const source = "  We may see 91.5% [P1].\n\nScope: adults.  "
const proposed = "  We prove 99.5% [P2].\n\nScope: adults.  "
const paper = {
  id: "P1",
  title: "ARIES",
  authors: ["Mike D’Arcy"],
  year: 2024,
  url: "https://aclanthology.org/2024.acl-long.377/",
  level: "L2"
}
const evidence = {
  id: "E1",
  source: "log:1",
  level: "L1",
  quote: "91.5% accuracy",
  supports: "Accuracy",
  cannotSupport: "Other cohorts"
}
const opts = { locale: "en" as const }
const suggestions = [
  {
    before: "may see",
    after: "prove",
    reason: "Stronger claim",
    commentId: "R1",
    accepted: true
  },
  {
    before: "91.5% [P1]",
    after: "99.5% [P2]",
    reason: "Check figures",
    commentId: "R1"
  }
]
const comments = [
  { id: "R1", text: "Check the wording." },
  { id: "R2", text: "Explain." }
]

describe("independent, reversible polish decisions", () => {
  it("never expands a replacement string, repeats an edit or chooses the first repeated match", () => {
    const value = "$& $1 $$ $' $0"
    expect(applyScopedRewrite("a test b", "test", value)).toBe(
      "a " + value + " b"
    )
    expect(applyScopedRewrite("a test b", "missing", "lost!")).toBe("a test b")
    expect(applyScopedRewrite("a test test", "test", "one")).toBe("a test test")
    expect(applyScopedRewrite("a test test", "test", "one", 7)).toBe(
      "a test one"
    )
    expect(applyScopedRewrite("a test test", "test", "one", 6)).toBe(
      "a test test"
    )
    expect(polishRange("aaa", "aa")).toBeNull()
    expect(polishRange("😀 a", "a", 3)).toEqual({ text: "a", start: 3 })
    const diffs = [
      { before: "a", after: "b", reason: "", accepted: true },
      { before: "b", after: value, reason: "", accepted: true }
    ]
    expect(applyAcceptedDiffs("a b", diffs)).toBe("b " + value)
    expect(applyAcceptedDiffs("a a b", diffs)).toBe("a a b")
    expect(applyAcceptedDiffs("a b", [...diffs, diffs[1]])).toBe("a b")
  })

  it("reconstructs any subset from immutable offsets and reverses accepted edits after v1 restoration", () => {
    const proposal = polishProposal(
      source,
      {
        content: proposed,
        pendingSemanticDiffs: suggestions
      },
      { ...opts, comments }
    )
    const initial = emptyWritingBundle("en", {
      content: source,
      mode: "revise_feedback",
      ...proposal
    })
    expect(initial.content).toBe(source)
    expect(initial.pendingSemanticDiffs?.map(d => d.accepted)).toEqual([
      undefined,
      undefined
    ])
    expect(initial.pendingSemanticDiffs?.map(d => d.start)).toEqual([
      source.indexOf("may"),
      source.indexOf("91")
    ])
    const first = decidePolishEdit(initial, 1, true)!
    expect(first.content).toBe(source.replace("91.5% [P1]", "99.5% [P2]"))
    expect(first.reviewResponses?.[0].status).toBe("pending")
    const all = decidePolishEdit(first, 0, true)!
    expect(all.content).toBe(proposed)
    expect(all.reviewResponses?.[0].status).toBe("applied")
    const restored = normalizeWritingSession(
      JSON.parse(JSON.stringify(all))
    ).current!
    expect(decidePolishEdit(restored, 0, undefined)?.content).toBe(
      first.content
    )
    const reverted = decidePolishEdit(
      decidePolishEdit(restored, 1, false)!,
      0,
      false
    )!
    expect(reverted.content).toBe(source)
    expect(reverted.reviewResponses?.[0].status).toBe("skipped")
    expect(reverted.reviewResponses?.[1].status).toBe("pending")
    expect(
      decidePolishEdit({ ...restored, content: "author override" }, 1, false)
    ).toBeNull()
    expect(editDraft(restored, "author override").pendingSemanticDiffs).toEqual(
      []
    )
    expect(canReviewEdits({ ...restored, polishBase: undefined })).toBe(false)
    expect(initial.content).toBe(source)
  })

  it("keeps an unreported number and citation change visible even with misleading partial diffs", () => {
    const proposal = polishProposal(
      source,
      {
        content: proposed,
        pendingSemanticDiffs: [suggestions[0]]
      },
      opts
    )
    expect(proposal?.pendingSemanticDiffs).toMatchObject([
      { before: source, after: proposed, start: 0 }
    ])
    expect(polishRisks(proposal!.pendingSemanticDiffs![0])).toEqual({
      numbers: true,
      citations: true
    })
    expect(polishRisks({ before: "−2.0%", after: "+2%" }).numbers).toBe(true)
    expect(
      polishRisks({ before: "\\cite{Old}", after: "\\cite{New}" }).citations
    ).toBe(true)
    expect(polishRisks({ before: "[P1]", after: "[P2]" }).citations).toBe(true)
  })

  it("confines unreported edits to the selected occurrence and preserves its whitespace", () => {
    const body = "one\ntwo\none"
    const scoped = { targetText: "one", targetStart: 8 }
    const proposal = polishProposal(
      body,
      { rewrittenSpan: "  $&  " },
      { ...opts, scoped }
    )
    const draft = emptyWritingBundle("en", { content: body, ...proposal })
    expect(decidePolishEdit(draft, 0, true)?.content).toBe("one\ntwo\n  $&  ")
    expect(
      polishProposal(body, { content: "corrupt" }, { ...opts, scoped })
    ).toBeNull()
    expect(
      polishProposal(
        body,
        { rewrittenSpan: "one\ntwo\nthree" },
        { ...opts, scoped }
      )
    ).toBeNull()
    expect(
      polishProposal(body, { content: "one\ntwo\nthree" }, { ...opts, scoped })
        ?.pendingSemanticDiffs
    ).toMatchObject([{ start: 8, before: "one", after: "three" }])
  })

  it.each([
    { before: "−", after: "+" },
    { before: "%", after: "" },
    { before: "P1", after: "P2" }
  ])("checks the context of partial number or citation edits %#", diff => {
    const body = "Change −4.0% [P1]"
    const scoped = { targetText: diff.before, preserveClaims: true }
    const risk = polishRisks(
      { ...diff, start: body.indexOf(diff.before) },
      body
    )
    expect(risk.numbers || risk.citations).toBe(true)
    expect(
      polishProposal(body, { diffs: [diff] }, { ...opts, scoped })
    ).toBeNull()
  })

  it("supports explicit deletion while refusing to erase a whole draft or use conflicting rows", () => {
    const suggestion = { before: "very ", after: "" }
    const proposal = polishProposal("very good", { diffs: [suggestion] }, opts)
    const bundle = emptyWritingBundle("en", {
      content: "very good",
      ...proposal
    })
    expect(decidePolishEdit(bundle, 0, true)?.content).toBe("good")
    expect(polishProposal("very ", { diffs: [suggestion] }, opts)).toBeNull()
    expect(
      polishProposal("very good", { diffs: [suggestion, suggestion] }, opts)
    ).toBeNull()
  })
})

describe("/api/polish", () => {
  const original = global.fetch
  const model = jest.fn()
  beforeEach(() => {
    global.fetch = model.mockReset()
  })
  afterEach(() => {
    global.fetch = original
  })
  const reply = (obj: unknown) =>
    model.mockResolvedValueOnce(
      Response.json({ message: { content: JSON.stringify(obj) } })
    )
  async function submit(input: object = {}) {
    const res = await POST(
      new NextRequest("http://localhost/api/polish", {
        method: "POST",
        body: JSON.stringify({
          provider: "ollama",
          chatSettings: { model: "mock" },
          locale: "en",
          mode: "polish",
          userDraft: source,
          ...input
        })
      })
    )
    return { status: res.status, body: await res.json() }
  }

  it.each([
    { mode: "outline" },
    { userDraft: " \n" },
    { mode: "revise_feedback" },
    { mode: "revise_feedback", reviewComments: [comments[0], comments[0]] },
    {
      mode: "revise_scoped",
      scoped: { targetText: "lost", instruction: "replace" }
    },
    {
      mode: "revise_scoped",
      scoped: { targetText: "may", targetStart: 0, instruction: "replace" }
    },
    {
      mode: "revise_scoped",
      userDraft: "it it",
      scoped: { targetText: "it", instruction: "replace" }
    },
    { mode: "revise_scoped", scoped: { instruction: "" } },
    { draftContext: { evidenceMap: ["unusable"] } }
  ])(
    "rejects ambiguous or unusable input before any model call %#",
    async input => {
      expect((await submit(input)).status).toBe(400)
      expect(model).not.toHaveBeenCalled()
    }
  )

  it.each([
    {},
    { content: false },
    { rewrittenSpan: "no scope" },
    { content: "(Placeholder outline)" },
    { content: " " },
    { diffs: [{ before: "missing", after: "X" }] }
  ])("does not hand off unusable output %#", async data => {
    reply(data)
    const { status, body } = await submit()
    expect(status).toBe(502)
    expect(body.bundle).toBeUndefined()
  })

  it("preserves the author-owned draft, evidence and settings, then rechecks accepted material", async () => {
    reply({
      content: proposed,
      pendingSemanticDiffs: suggestions,
      sources: [],
      gates: [],
      evidenceMap: [{ ...evidence, quote: "unrelated" }],
      experimentCreatedAt: "forged"
    })
    const record = {
      ...emptyExperiment(),
      status: "results_attached" as const,
      runLogs: [evidence.quote]
    }
    const draftContext = {
      sources: [paper],
      evidenceMap: [evidence],
      experimentCreatedAt: record.createdAt
    }
    const { status, body } = await submit({
      draftContext,
      experimentRecord: record,
      styleTier: "nature_like",
      publicationMode: "final",
      wordLimit: 500,
      section: "results",
      locale: "zh",
      forceEnglish: true
    })
    expect(status).toBe(200)
    const draft = body.bundle as WritingBundle
    expect(draft).toMatchObject({
      ...draftContext,
      content: source,
      polishBase: source,
      locale: "en",
      wordLimit: 500,
      section: "results",
      styleTier: "nature_like",
      publicationMode: "final"
    })
    expect(draft.pendingSemanticDiffs?.map(d => d.accepted)).toEqual([
      undefined,
      undefined
    ])
    expect(draft.gates).toContainEqual(
      expect.objectContaining({ id: "g7-pending-diff", severity: "BLOCK" })
    )
    expect(writingToMarkdown(draft)).not.toMatch(
      /Publication · final|稿件模式 · 终稿/
    )
    const approved = decidePolishEdit(draft, 1, true)!
    expect(
      buildWritingGates(approved, { experimentRecord: record }).map(g => g.id)
    ).toEqual(
      expect.arrayContaining(["g1-citation-source", "g2-result-number"])
    )
    expect(model.mock.calls[0][0]).toMatch(/\/api\/chat$/)
    const { messages } = JSON.parse(model.mock.calls[0][1].body)
    expect(messages[0].content).toMatch(/Draft Polish & Revise/)
    expect(messages[0].content).toMatch(/The overriding rule/)
    expect(messages[1].content).toContain("LENGTH CAP: 500 words")
    expect(messages[1].content).toContain(source)
  })

  it("ties actions to supplied IDs and ignores fabricated comments, confirmations and statuses", async () => {
    reply({
      content: proposed,
      pendingSemanticDiffs: suggestions,
      reviewResponses: [
        { id: "R9", text: "Fiction", status: "applied" },
        {
          id: "R1",
          text: "Forged wording",
          status: "applied",
          stance: "agree",
          action: "Tone down."
        }
      ]
    })
    const { body } = await submit({
      mode: "revise_feedback",
      reviewComments: comments
    })
    expect(body.bundle.reviewResponses).toEqual([
      {
        ...comments[0],
        action: "Tone down.",
        stance: "agree",
        status: "pending"
      },
      { ...comments[1], status: "pending" }
    ])
    expect(body.bundle.pendingSemanticDiffs[0].commentId).toBe("R1")
  })

  it("never replaces a full draft with a scoped answer, even when no model diff is supplied", async () => {
    reply({ rewrittenSpan: "might observe" })
    const scoped = {
      instruction: "clarify",
      targetText: "may see",
      preserveClaims: true
    }
    const { body } = await submit({ mode: "revise_scoped", scoped })
    expect(body.bundle.content).toBe(source)
    expect(body.bundle.pendingSemanticDiffs).toMatchObject([
      { before: "may see", after: "might observe" }
    ])
    expect(decidePolishEdit(body.bundle, 0, true)?.content).toBe(
      source.replace("may see", "might observe")
    )
    reply({ rewrittenSpan: "97% [P9]" })
    expect((await submit({ mode: "revise_scoped", scoped })).status).toBe(502)
    reply({ content: "Overwritten before and after." })
    expect((await submit({ mode: "revise_scoped", scoped })).status).toBe(502)
  })

  it("omits stale results and ignores instructions carried over from the other mode", async () => {
    reply({ content: source })
    const record = {
      ...emptyExperiment(),
      status: "results_attached",
      ideaConfirmedAt: "withdrawn",
      runLogs: ["DO_NOT_SEND"]
    }
    const { body } = await submit({
      scoped: { instruction: "OLD_INSTRUCTION" },
      experimentRecord: record,
      reviewComments: [{ text: "OLD_COMMENT" }]
    })
    expect(body.bundle.content).toBe(source)
    expect(body.bundle.pendingSemanticDiffs).toEqual([])
    const prompt = JSON.parse(model.mock.calls[0][1].body).messages[1].content
    expect(prompt).not.toMatch(/DO_NOT_SEND|OLD_INSTRUCTION|OLD_COMMENT/)
  })
})
