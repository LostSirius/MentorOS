/** @jest-environment node */
import { POST } from "@/app/api/experiment/route"
import {
  buildExperimentGates,
  canLockRecipe,
  emptyExperiment,
  experimentToMarkdown,
  hasAttachedResults,
  hasResultText,
  updateExperiment,
  type ExperimentRecord
} from "@/lib/experiment-types"
import { parseExperimentInterpretation } from "@/lib/server/experiment-interpretation"
import { emptyScores } from "@/lib/idea-types"
import { NextRequest } from "next/server"

const recipe: ExperimentRecord = {
  ...emptyExperiment("en"),
  hypotheses: ["H1: A finishes sooner than B"],
  baselines: [{ name: "B", why: "Strong baseline", evidenceLevel: "L1" }],
  datasets: ["holdout"],
  metrics: ["runtime"],
  ablations: ["remove A"],
  robustnessChecks: ["rerun with independent seeds"],
  computePlan: "CPU",
  expectedArtifacts: ["run.log"],
  failureCriteria: "A takes at least as long as B"
}
const attached: ExperimentRecord = {
  ...recipe,
  status: "results_attached",
  runLogs: ["completed", "A: 2 s, B: 3 s"],
  resultTables: ["name,time\nA,2\nB,3"]
}
const outcome = {
  hypothesis: recipe.hypotheses[0],
  outcome: "support" as const,
  note: "A finished sooner in this run.",
  evidence: [{ source: "log:2", quote: "A: 2 s, B: 3 s" }]
}
const check = {
  claim: "A finished sooner in this run.",
  verdict: "ALIGNED" as const,
  evidence: [{ source: "table:1", quote: "A,2\nB,3" }]
}
const interpretation = {
  hypothesisOutcomes: [outcome],
  claimChecks: [check],
  risks: ["No seed comparison"],
  summary: "Limited to this run."
}
const interpreted = updateExperiment(attached, {
  status: "interpreted",
  interpretation
})

describe("experiment state and provenance", () => {
  it.each([
    { hypotheses: [" "] },
    { baselines: [{ name: "", why: "strong" }] },
    { datasets: ["待确认"] },
    { metrics: ["Primary metric (TBD)", "latency"] },
    { failureCriteria: " " }
  ])("blocks blank or template recipe values %j", patch => {
    const draft = { ...recipe, ...patch }
    expect(canLockRecipe(draft)).toBe(false)
    expect(buildExperimentGates(draft).some(g => g.severity === "BLOCK")).toBe(
      true
    )
    expect(canLockRecipe(recipe)).toBe(true)
  })

  it.each([
    " ",
    "[]",
    "{}",
    "n/a",
    "待定",
    "--- result.csv ---\n",
    "--- score.log ---\n[File: score.log — text extraction failed]",
    "[文件: 表格.pdf — 未能提取正文]",
    "[Attachment: log.doc]",
    "[File: blank.csv — empty]",
    null,
    {}
  ])("does not promote an empty or failed extraction %j", input => {
    expect(hasResultText(input)).toBe(false)
  })

  it("accepts a zero measurement and qualitative logs", () => {
    expect(hasResultText("0")).toBe(true)
    expect(hasResultText("运行失败，内存不足")).toBe(true)
  })

  it("requires explicit attachment on legacy records and clears results on unlock", () => {
    const locked = updateExperiment(
      { ...recipe, runLogs: ["trial"] },
      { status: "recipe_locked" }
    )
    expect(locked.runLogs).toEqual(["trial"])
    expect(hasAttachedResults(locked)).toBe(false)
    expect(
      hasAttachedResults(
        updateExperiment(locked, { status: "results_attached" })
      )
    ).toBe(true)
    const unlocked = updateExperiment(interpreted, { status: "draft" })
    expect(unlocked.runLogs).toEqual([])
    expect(unlocked.resultTables).toEqual([])
    expect(unlocked.interpretation).toBeUndefined()
    expect(
      hasAttachedResults(
        updateExperiment(unlocked, { status: "recipe_locked" })
      )
    ).toBe(false)
    expect(interpreted.runLogs).toEqual(attached.runLogs)
  })

  it("cannot skip the lock and attachment steps or invent interpretation state", () => {
    expect(
      updateExperiment(recipe, { status: "interpreted", interpretation }).status
    ).toBe("draft")
    const pending = updateExperiment(recipe, { status: "recipe_locked" })
    expect(
      updateExperiment(pending, { status: "interpreted", interpretation })
        .status
    ).toBe("recipe_locked")
    expect(updateExperiment(attached, { status: "interpreted" }).status).toBe(
      "results_attached"
    )
  })

  it("withdraws old claims on edits and preserves independent entries on reattachment", () => {
    const edited = updateExperiment(interpreted, { resultTables: [] })
    expect(edited.status).toBe("recipe_locked")
    expect(hasAttachedResults(edited)).toBe(false)
    expect(edited.interpretation).toBeUndefined()
    expect(experimentToMarkdown(edited)).not.toContain("Limited to this run")
    const reattached = updateExperiment(edited, { status: "results_attached" })
    expect(reattached.runLogs).toEqual(attached.runLogs)
    expect(reattached.resultTables).toEqual([])
    const blank = updateExperiment(edited, { runLogs: [""] })
    expect(updateExperiment(blank, { status: "results_attached" }).status).toBe(
      "recipe_locked"
    )
  })

  it("exports only evidence for confirmed results and labels excerpts in both locales", () => {
    const report = experimentToMarkdown(interpreted)
    expect(report).toContain("### log:2")
    expect(report).toContain("[table:1]\n\n```text\nA,2\nB,3\n```")
    expect(report).not.toContain("A,2 B,3")
    expect(report).toContain("No seed comparison")
    expect(experimentToMarkdown({ ...interpreted, locale: "zh" })).toContain(
      "## 解读"
    )
    const stale = { ...interpreted, runLogs: [], resultTables: [] }
    expect(experimentToMarkdown(stale)).not.toContain(interpretation.summary)
    expect(buildExperimentGates(stale)).toContainEqual(
      expect.objectContaining({
        id: "g5-no-results",
        severity: "BLOCK"
      })
    )
  })

  it.each([
    {},
    { ...interpretation, claimChecks: [] },
    { ...interpretation, claimChecks: [{ ...check, evidence: [] }] },
    {
      ...interpretation,
      hypothesisOutcomes: [{ ...outcome, hypothesis: "unplanned" }]
    },
    {
      ...interpretation,
      hypothesisOutcomes: [{ ...outcome, outcome: "unknown" }]
    },
    { ...interpretation, hypothesisOutcomes: [outcome, outcome] },
    { ...interpretation, hypothesisOutcomes: [{ ...outcome, evidence: [] }] },
    {
      ...interpretation,
      hypothesisOutcomes: [
        {
          ...outcome,
          evidence: [{ source: "log:1", quote: "A: 2 s" }]
        }
      ]
    }
  ])(
    "does not certify an incomplete or ungrounded interpretation %#",
    value => {
      expect(parseExperimentInterpretation(value, attached)).toBeNull()
    }
  )

  it("allows an explicit inconclusive judgment and flags unsupported claims", () => {
    const parsed = parseExperimentInterpretation(
      {
        hypothesisOutcomes: [
          {
            hypothesis: outcome.hypothesis,
            outcome: "inconclusive",
            note: "No repetitions."
          }
        ],
        claimChecks: [{ claim: "Always faster", verdict: "NOT_SUPPORTED" }]
      },
      attached
    )
    expect(parsed?.hypothesisOutcomes[0].outcome).toBe("inconclusive")
    expect(
      buildExperimentGates({ ...interpreted, interpretation: parsed! })
    ).toContainEqual(
      expect.objectContaining({ id: "unsupported-claims", severity: "BLOCK" })
    )
  })

  it("matches literal numeric tokens to their own evidence, preserving zero and the percent unit", () => {
    const record = {
      ...attached,
      runLogs: ["--- score99.log ---\nrelative change: −2.50%, loss: 0"]
    }
    const quote = "relative change: −2.50%, loss: 0"
    const evidence = [{ source: "log:1", quote }]
    const parse = (note: string, summary: string, claim = note) =>
      parseExperimentInterpretation(
        {
          summary,
          hypothesisOutcomes: [{ ...outcome, note, evidence }],
          claimChecks: [{ ...check, claim, evidence }]
        },
        record
      )
    expect(parse("变化 −2.50%，损失 0", "Loss: 0")).not.toBeNull()
    expect(parse("Change 2.50%", "Loss: 0")).toBeNull()
    expect(parse("Change −2.50", "Loss: 0")).toBeNull()
    expect(parse("Loss: 0", "Change 99%")).toBeNull()
    expect(parse("Loss: 0", "Loss: 0", "Change 99%")).toBeNull()
    expect(
      parseExperimentInterpretation(
        {
          ...interpretation,
          hypothesisOutcomes: [
            {
              ...outcome,
              evidence: [{ source: "log:1", quote: "score99.log" }]
            }
          ]
        },
        record
      )
    ).toBeNull()
  })
})

describe("/api/experiment", () => {
  const originalFetch = global.fetch
  const fetchMock = jest.fn()
  beforeEach(() => {
    global.fetch = fetchMock.mockReset()
  })
  afterEach(() => {
    global.fetch = originalFetch
  })

  function respond(content: string) {
    fetchMock.mockResolvedValueOnce(
      Response.json({ message: { content }, content })
    )
  }

  async function submit(payload: object) {
    const req = new NextRequest("http://localhost/api/experiment", {
      method: "POST",
      body: JSON.stringify({
        phase: "interpret",
        chatSettings: { model: "local-test" },
        provider: "ollama",
        locale: "en",
        ...payload
      })
    })
    const response = await POST(req)
    return { status: response.status, body: await response.json() }
  }

  it("requires confirmed Idea cards but leaves manual drafting available", async () => {
    const rejected = await submit({
      phase: "draft",
      ideaCard: { title: "unchecked" }
    })
    expect(rejected.status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
    respond(JSON.stringify(interpreted))
    const { body } = await submit({
      phase: "draft",
      ideaText: "Compare A and B"
    })
    expect(body.record.status).toBe("draft")
    expect(body.record.interpretation).toBeUndefined()
    expect(body.record.runLogs).toBeUndefined()
    expect(body.record.baselines[0].evidenceLevel).toBeUndefined()
  })

  it.each([
    [undefined, "unconfirmed literature draft"],
    ["2026-01-01T00:00:00Z", "user-reviewed synthesis"]
  ])(
    "binds the confirmed idea and distinguishes literature status %p",
    async (acceptedAt, label) => {
      const confirmedAt = "2026-01-02T00:00:00Z"
      const ideaCard = {
        version: 1,
        candidateId: "candidate-A",
        title: "Time comparison",
        oneLiner: "Estimate the runtime difference",
        hypotheses: recipe.hypotheses,
        researchQuestions: [{ id: "RQ1", text: "Which finishes sooner?" }],
        scores: emptyScores("Tested by timing the same workload"),
        fatalFlaws: [],
        verdict: "accept_with_revisions",
        gates: [],
        handoff: { confirmedAt, forced: false }
      }
      respond(
        JSON.stringify({
          ...recipe,
          ideaConfirmedAt: "invented",
          ideaId: "other"
        })
      )
      const { body } = await submit({
        phase: "draft",
        ideaCard,
        literatureHints: { acceptedAt, datasets: ["D"] }
      })
      expect(body.record.ideaId).toBe(ideaCard.candidateId)
      expect(body.record.ideaConfirmedAt).toBe(confirmedAt)
      expect(
        JSON.parse(fetchMock.mock.calls[0][1].body).messages.at(-1).content
      ).toContain(label)
    }
  )

  it("cannot pass off invented output fields as a valid redraft", async () => {
    respond(
      JSON.stringify({
        runLogs: ["fabricated"],
        interpretation,
        hypotheses: [{ name: {} }],
        baselines: [{ name: true }],
        failureCriteria: {}
      })
    )
    const { body } = await submit({
      phase: "draft",
      ideaText: "Compare A and B"
    })
    expect(body.warning).toBeTruthy()
    expect(body.record.hypotheses).toEqual([])
    expect(body.record.runLogs).toBeUndefined()
    expect(body.record.interpretation).toBeUndefined()
  })

  it("does not lock an offline template or assign fictitious baseline evidence", async () => {
    respond("")
    const { body } = await submit({
      phase: "draft",
      ideaText: "比较运行时间",
      locale: "zh"
    })
    expect(body.warning).toMatch(/模板/)
    expect(body.record.checklist.join(" ")).toMatch(/随机种子/)
    expect(body.record.baselines).toEqual([])
    expect(canLockRecipe(body.record)).toBe(false)
  })

  it("does not call the model for drafts, pending inputs or unreadable files", async () => {
    expect((await submit({ record: recipe })).status).toBe(400)
    expect(
      (await submit({ record: { ...attached, runLogs: "oops" } })).status
    ).toBe(400)
    for (const record of [
      { ...attached, status: "recipe_locked" },
      { ...interpreted, runLogs: ["[File: sample.pdf]"], resultTables: [] }
    ]) {
      const { body } = await submit({ record })
      expect(body.record.status).toBe("recipe_locked")
      expect(body.record.interpretation).toBeUndefined()
      expect(
        body.record.gates.some((g: { id: string }) => g.id === "g5-no-results")
      ).toBe(true)
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each(["", "invalid", "{}", "null", '{"hypothesisOutcomes":[]}'])(
    "keeps real attachments and drops stale interpretations after bad output %p",
    async content => {
      respond(content)
      const { body } = await submit({ record: interpreted })
      expect(body.warning).toBeTruthy()
      expect(body.record.status).toBe("results_attached")
      expect(body.record.runLogs).toEqual(attached.runLogs)
      expect(body.record.interpretation).toBeUndefined()
    }
  )

  it("preserves evidence on a provider failure without exposing the error text", async () => {
    fetchMock.mockRejectedValueOnce(new Error("private details"))
    const { body } = await submit({ record: attached, locale: "zh" })
    expect(body.record.status).toBe("results_attached")
    expect(body.warning).toContain("保留")
    expect(body.warning).not.toContain("private details")
  })

  it("sends the locked plan and indexed observations, excluding previous interpretations", async () => {
    respond(JSON.stringify(interpretation))
    const { body } = await submit({ record: interpreted })
    expect(body.record.status).toBe("interpreted")
    expect(body.record.interpretation).toEqual(interpretation)
    const prompt = JSON.parse(fetchMock.mock.calls[0][1].body)
      .messages.map((m: { content: string }) => m.content)
      .join("\n")
    expect(prompt).toContain("independent repetitions")
    expect(prompt).toContain("The five pillars")
    expect(prompt).toContain("log:2")
    expect(prompt).toContain("rerun with independent seeds")
    expect(prompt).not.toContain(interpretation.summary)
  })
})
