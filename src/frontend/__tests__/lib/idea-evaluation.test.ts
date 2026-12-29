/** @jest-environment node */
import { NextRequest } from "next/server"
import { POST } from "@/app/api/idea/route"
import {
  normalizeCandidates,
  normalizeIdeaCard
} from "@/app/api/idea/assessment"
import {
  canAdvanceToExperiment,
  emptyScores,
  ideaCardToMarkdown,
  isIdeaConfirmed,
  markIdeaLiteratureStale,
  mergeIdeaCandidates,
  type IdeaCandidate,
  type IdeaCard
} from "@/lib/idea-types"

const candidate: IdeaCandidate = {
  id: "C1",
  title: "Avoid repeated index lookups",
  oneLiner: "Cache stable keys and measure query latency under skew.",
  paperType: "novel_method"
}
const prediction = {
  questionId: "RQ1",
  prediction: "Caching reduces query time under skew.",
  comparator: "The same uncached index",
  outcome: "Median query latency",
  falsifier: "Equal or higher median latency under matched load"
}
const evaluation = {
  researchQuestions: [
    { id: "RQ1", text: "Does caching reduce median latency?", locked: true }
  ],
  hypotheses: [prediction],
  scores: {
    higher: { score: 4, rationale: "Stable keys avoid redundant lookups." },
    faster: { score: 3, rationale: "Cache misses still require indexing." },
    stronger: { score: 2, rationale: "Stale entries may amplify drift." },
    cheaper: { score: 4, rationale: "Hits avoid repeated network accesses." },
    broader: { score: 3, rationale: "Uniform workloads may not benefit." }
  },
  fatalFlaws: [],
  verdict: "strong_accept"
}
const fatal = {
  id: "F7",
  severity: "FATAL",
  detail: "No access to the private logs.",
  mitigation: "Request a public replacement."
}
const handoff = { confirmedAt: "2026-12-24T01:02:03Z", forced: false }
function card(patch: Record<string, unknown> = {}): IdeaCard {
  const result = normalizeIdeaCard({ ...evaluation, ...patch }, candidate, "en")
  if ("message" in result) throw new Error(result.message)
  return result.card
}

describe("Idea evaluation gates", () => {
  test("preserves genuinely differentiated scores and strips model-supplied human decisions", () => {
    const draft = card({ handoff, gates: [{ id: "fake" }] })
    expect(draft.researchQuestions[0].locked).toBeUndefined()
    expect(draft.scores).toEqual(evaluation.scores)
    expect(draft.gates).toEqual([
      expect.objectContaining({ severity: "CLEAR" })
    ])
    expect(draft.hypotheses[0]).toContain(prediction.falsifier)
    expect(draft.handoff).toBeUndefined()
    expect(canAdvanceToExperiment(draft)).toBe(true)
    expect(isIdeaConfirmed(draft)).toBe(false)
    expect(isIdeaConfirmed({ ...draft, handoff })).toBe(true)
    expect(
      isIdeaConfirmed({
        ...draft,
        handoff: { ...handoff, confirmedAt: "invalid" }
      })
    ).toBe(false)
  })

  test.each([
    { researchQuestions: [] },
    { hypotheses: [] },
    { hypotheses: ["TBD"] },
    { hypotheses: [{ ...prediction, questionId: "RQ9" }] },
    { hypotheses: [{ ...prediction, falsifier: prediction.prediction }] },
    { hypotheses: [{ ...prediction, comparator: "" }] },
    { fatalFlaws: undefined },
    { fatalFlaws: [{ ...fatal, detail: "" }] },
    { verdict: "maybe" },
    { scores: {} },
    { scores: emptyScores() },
    ...[6, 0, 1.5, true, "", null].map(score => ({
      scores: {
        ...evaluation.scores,
        higher: { score, rationale: "Stable keys." }
      }
    }))
  ])(
    "rejects missing or malformed fields instead of fabricating a card (%#)",
    patch => {
      expect(
        normalizeIdeaCard({ ...evaluation, ...patch }, candidate, "zh")
      ).toEqual({ message: expect.any(String) })
    }
  )

  test("accepts legacy text and localized score aliases with a visible verification warning", () => {
    const { higher, ...other } = evaluation.scores
    const draft = card({
      scores: {
        ...other,
        更高: { 评分: String(higher.score), 机制: higher.rationale }
      },
      hypotheses: [prediction.prediction]
    })
    expect(draft.scores.higher).toEqual(higher)
    expect(draft.gates).toContainEqual(
      expect.objectContaining({ id: "manual-hypothesis-check" })
    )
    expect(isIdeaConfirmed({ ...draft, handoff })).toBe(true)
  })

  test("a proposed mitigation still needs an explicit user override", () => {
    const draft = card({ fatalFlaws: [fatal] })
    expect(draft.verdict).toBe("accept_with_revisions")
    expect(canAdvanceToExperiment(draft)).toBe(false)
    expect(isIdeaConfirmed({ ...draft, handoff })).toBe(false)
    const forced = { ...draft, handoff: { ...handoff, forced: true } }
    expect(isIdeaConfirmed(forced)).toBe(true)
    expect(ideaCardToMarkdown(forced)).toContain("Handoff: override")
    expect(ideaCardToMarkdown(forced)).toContain("[F7]")
    const stale = markIdeaLiteratureStale(forced)
    expect(markIdeaLiteratureStale(stale)).toBe(stale)
    expect(stale.handoff).toBeUndefined()
    expect(canAdvanceToExperiment(stale, true)).toBe(false)
    expect(stale.gates.map(g => g.id)).toEqual([
      "fatal-unmitigated",
      "stale-literature"
    ])
  })

  test("inspects FATALs after MAJOR items and prioritizes F10 before applying the display cap", () => {
    const majors = ["F1", "F2", "F3", "F4"].map(id => ({
      ...fatal,
      id,
      severity: "MAJOR"
    }))
    const draft = card({
      fatalFlaws: [
        ...majors,
        fatal,
        { ...fatal, id: "F8" },
        { ...fatal, id: "F10" }
      ]
    })
    expect(draft.verdict).toBe("reject_and_pivot")
    expect(
      draft.fatalFlaws.filter(f => f.severity === "FATAL").map(f => f.id)
    ).toEqual(["F10", "F7"])
    expect(canAdvanceToExperiment(draft)).toBe(false)
    expect(canAdvanceToExperiment(card({ fatalFlaws: majors }))).toBe(true)
    expect(card({ fatalFlaws: [{ ...fatal, id: "F10" }] }).verdict).toBe(
      "reject_and_pivot"
    )
    expect(
      card({ fatalFlaws: [{ ...fatal, severity: "CRITICAL" }] }).verdict
    ).toBe("reject_and_pivot")
  })

  test("a weak or repeated score profile gets an actionable warning", () => {
    const draft = card({ scores: emptyScores("Index lookups are uncertain.") })
    expect(draft.verdict).toBe("accept_with_revisions")
    expect(draft.gates.map(g => g.id)).toEqual([
      "weak-scores",
      "collapsed-scores"
    ])
  })

  test("forced handoff never revives legacy placeholders, incomplete cards or unrelated blocks", () => {
    const draft = card({ verdict: "reject_and_pivot" })
    expect(canAdvanceToExperiment(draft, true)).toBe(true)
    for (const patch of [
      { hypotheses: [" "] },
      { researchQuestions: [] },
      { scores: emptyScores("模型未给出机制理由") },
      {
        scores: emptyScores(
          "Evaluation incomplete; placeholder scores — please retry."
        )
      },
      {
        gates: [
          { id: "external-block", severity: "BLOCK", message: "Review needed" }
        ]
      }
    ]) {
      expect(
        canAdvanceToExperiment({ ...draft, ...patch } as IdeaCard, true)
      ).toBe(false)
    }
  })
})

describe("Idea candidates", () => {
  test("deduplicates normalized proposals, assigns unique ids and keeps user merges non-destructive", () => {
    const list = normalizeCandidates({
      candidates: [
        { ...candidate, verdict: "strong_accept", source: "document" },
        {
          ...candidate,
          title: "Duplicate",
          oneLiner: candidate.oneLiner.toUpperCase()
        },
        {
          ...candidate,
          title: "Compare queues",
          oneLiner: "Vary the queue depth."
        },
        {
          ...candidate,
          title: "Refresh policy",
          oneLiner: "Try adaptive refresh."
        }
      ]
    })
    expect(list.map(c => c.id)).toEqual(["C1", "C2", "C3"])
    expect(list[0].source).toBe("brainstorm")
    expect(list[0]).not.toHaveProperty("verdict")
    expect(mergeIdeaCandidates(list)?.notes).toContain("Compare queues")
    expect(mergeIdeaCandidates([list[0], list[0]])).toBeNull()
    expect(list[0].title).toBe(candidate.title)
  })
})

describe("POST /api/idea with a mock model", () => {
  const originalFetch = global.fetch
  const respond = jest.fn()
  beforeEach(() => {
    global.fetch = respond.mockReset()
  })
  afterEach(() => {
    global.fetch = originalFetch
  })
  const request = (payload: Record<string, unknown>) =>
    POST(
      new NextRequest("http://localhost/api/idea", {
        method: "POST",
        body: JSON.stringify({
          phase: "evaluate",
          candidate,
          provider: "ollama",
          chatSettings: { model: "test" },
          ...payload
        })
      })
    )

  test.each([
    "",
    "NOT JSON",
    "{}",
    JSON.stringify({ ...evaluation, scores: {} })
  ])(
    "empty or invalid output returns no synthetic scores or verdict (%#)",
    async content => {
      respond.mockResolvedValueOnce(Response.json({ message: { content } }))
      const response = await request({ locale: "zh" })
      expect(response.status).toBe(502)
      expect(await response.json()).toEqual({
        message: expect.stringMatching(/[\u4e00-\u9fff]/)
      })
    }
  )

  test("transport failures neither expose raw errors nor fabricate an evaluation", async () => {
    respond.mockRejectedValueOnce(new Error("raw provider details"))
    const response = await request({})
    expect(response.status).toBe(502)
    const result = await response.json()
    expect(result).not.toHaveProperty("card")
    expect(result.message).not.toContain("raw provider details")
  })

  test("keeps provider rate limiting distinct from malformed output", async () => {
    respond.mockResolvedValueOnce(
      new Response("private diagnostic", { status: 429 })
    )
    const response = await request({ locale: "zh" })
    expect(response.status).toBe(429)
    const result = await response.json()
    expect(result.message).toContain("429")
    expect(result.message).not.toContain("private diagnostic")
    expect(result.card).toBeUndefined()
  })

  test("allows RQ-only brainstorming but never pads a short answer with generic candidates", async () => {
    respond.mockResolvedValueOnce(
      Response.json({
        message: { content: JSON.stringify({ candidates: [candidate] }) }
      })
    )
    const response = await request({
      phase: "brainstorm",
      researchQuestions: ["How does skew affect hits?"]
    })
    expect(response.status).toBe(502)
    expect(await response.json()).not.toHaveProperty("candidates")
    const { messages } = JSON.parse(respond.mock.calls[0][1].body)
    expect(messages.map((m: { role: string }) => m.role)).toEqual([
      "system",
      "user"
    ])
    expect(messages[0].content).not.toContain("How does skew affect hits?")
    expect(messages[1].content).toContain("How does skew affect hits?")
    expect(messages[1].content).toContain('"accepted":false')
  })

  test("keeps provenance from this request, not model claims, and localizes the linked prediction", async () => {
    respond.mockResolvedValueOnce(
      Response.json({
        message: {
          content: JSON.stringify({
            ...evaluation,
            sourceLiteratureId: "old",
            handoff
          })
        }
      })
    )
    const response = await request({
      locale: "zh-CN",
      sourceLiteratureId: "current",
      literatureAccepted: true
    })
    expect(response.status).toBe(200)
    expect(
      JSON.parse(respond.mock.calls[0][1].body).messages[1].content
    ).toContain('"accepted":true')
    const result = (await response.json()).card
    expect(result.sourceLiteratureId).toBe("current")
    expect(result.hypotheses[0]).toContain("反证条件")
    expect(result.handoff).toBeUndefined()
  })

  test("does not silently replace an edited empty candidate with a previous seed", async () => {
    const response = await request({
      seed: "old idea",
      candidate: { ...candidate, title: " " }
    })
    expect(response.status).toBe(400)
    expect(respond).not.toHaveBeenCalled()
  })
})
