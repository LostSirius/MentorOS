import { emptyExperiment, type ExperimentRecord } from "@/lib/experiment-types"
import { emptyFigureSpec, FIGURE_QC_KEYS } from "@/lib/figure-types"
import { emptyScores, type IdeaCard } from "@/lib/idea-types"
import { normalizeLiteratureResult } from "@/lib/literature-result"
import {
  buildOverviewState,
  isOverviewState,
  overviewToMarkdown,
  type OverviewInputs
} from "@/lib/overview-types"
import { reviewEvidence, reviewScope } from "@/lib/review-evidence"
import { REVIEW_DIMENSIONS, type ReviewReport } from "@/lib/review-types"
import {
  emptyWritingBundle,
  emptyWritingSession,
  type WritingBundle
} from "@/lib/writing-types"

const createdAt = "2026-01-01T00:00:00Z"
const confirmedAt = "2026-01-02T00:00:00Z"
const accepted = normalizeLiteratureResult({
  createdAt,
  acceptedAt: confirmedAt,
  topic: "Search",
  researchQuestions: ["First?", "Second?"].map((text, i) => ({
    id: "RQ" + i,
    text,
    locked: true
  })),
  gates: [{ id: "G3.Angle", severity: "CLEAR", message: "Checked" }],
  papers: [
    {
      id: "P1",
      title: "Paper",
      authors: [],
      year: 2024,
      summary: "Sample",
      url: "",
      code: null
    }
  ],
  evidence: {
    source: "fixture",
    retrievedAt: createdAt,
    papers: [{ abstract: "Original abstract" }]
  },
  review: {
    abstract: "Search",
    gaps: [],
    futureDirections: [],
    sections: [{ heading: "Search", content: "Cited synthesis [P1]" }]
  },
  quality: { codeCoverage: 0, topicRelevanceEstimate: 0.75, limitations: [] }
})

const idea: IdeaCard = {
  version: 1,
  title: "Caching",
  oneLiner: "Cache repeated reads",
  paperType: "novel_method",
  researchQuestions: [{ id: "RQ1", text: "Does caching reduce latency?" }],
  hypotheses: ["Repeat requests are faster"],
  scores: emptyScores("Check against the baseline."),
  fatalFlaws: [],
  gates: [],
  verdict: "accept_with_revisions",
  locale: "en",
  createdAt,
  handoff: { confirmedAt, forced: false }
}
const record: ExperimentRecord = {
  ...emptyExperiment(),
  createdAt,
  ideaConfirmedAt: confirmedAt,
  hypotheses: idea.hypotheses,
  status: "results_attached",
  resultTables: ["pair,latency\nA,12\nB,16"],
  baselines: [
    { name: "Strong baseline", why: "Comparable budget", evidenceLevel: "L2" }
  ],
  metrics: ["Latency"],
  datasets: ["Test data"],
  ablations: ["No cache"],
  failureCriteria: "No gain",
  expectedArtifacts: ["Latency table"],
  computePlan: "CPU",
  robustnessChecks: ["Different seeds"]
}

const draft = emptyWritingBundle("en", {
  createdAt,
  mode: "draft_section",
  content: "Private draft text.",
  publicationMode: "final"
})
function writing(patch: Partial<WritingBundle> = {}) {
  return { ...emptyWritingSession(), current: { ...draft, ...patch } }
}

function reviewed(content = draft.content, patch: Partial<ReviewReport> = {}) {
  const { manuscriptId } = reviewEvidence(content, "en", draft)
  const current: ReviewReport = {
    version: 1,
    createdAt,
    locale: "en",
    manuscriptId,
    coverage: reviewScope(content).coverage,
    checklist: [
      { id: "C1", severity: "INFO", quote: content, detail: "Check the scope" }
    ],
    perspectives: ["Editor", "Reader", "Devil's Advocate"].map(name => ({
      name,
      strengths: [],
      weaknesses: [],
      questions: []
    })),
    overall: 8,
    decisionTendency: "borderline",
    gates: [],
    dimensionScores: Object.fromEntries(REVIEW_DIMENSIONS.map(key => [key, 7])),
    ...patch
  }
  return { version: 1 as const, current, history: [] }
}

const checked: OverviewInputs = {
  literatureReview: accepted,
  ideaCard: idea,
  writingSession: writing(),
  reviewSession: reviewed()
}

test("rebuilding a v1 summary cannot manufacture timestamps, data, scores or approval", () => {
  const state = buildOverviewState({ notes: "My note", locale: "zh" })
  expect(state).toMatchObject({
    version: 1,
    passport: [],
    updatedAt: "",
    scores: [],
    readiness: "yellow"
  })
  expect(state.modules.overview?.status).toBe("empty")
  expect(state.nextActions[0].moduleId).toBe("literature")
  expect(overviewToMarkdown(state)).toContain("时间未记录")
  expect(overviewToMarkdown(state)).toContain("My note")
  expect(overviewToMarkdown(state)).toContain("# 论文总览 · 待核对")
  expect(overviewToMarkdown(state)).toContain("## 研究进度")
  const old: OverviewInputs = {
    literatureReview: normalizeLiteratureResult({
      topic: "Search",
      papers: [],
      createdAt: "invalid"
    }),
    ideaCard: {
      ...idea,
      createdAt: "",
      handoff: undefined,
      scores: emptyScores()
    }
  }
  const rebuilt = buildOverviewState(old)
  expect(rebuilt).toEqual(buildOverviewState(old))
  expect(rebuilt.updatedAt).toBe("")
  expect(rebuilt.scores).toEqual([])
  expect(rebuilt.modules.literature?.status).toBe("partial")
  expect(rebuilt.modules.idea?.status).toBe("partial")
  expect(overviewToMarkdown(rebuilt)).not.toMatch(/undefined|Invalid Date|NaN/)
})

test("acceptance, evidence and checks are independent of relevance scores", () => {
  const state = buildOverviewState(checked)
  expect(state.readiness).toBe("green")
  expect(state.updatedAt).toBe(confirmedAt)
  expect(state.scores.find(s => s.id === "lit-code")?.value).toBe("0%")
  expect(state.scores.find(s => s.id === "lit-rel")?.value).toBe("75%")
  expect(overviewToMarkdown(state)).toContain("author approval")
  expect(
    buildOverviewState({
      ...checked,
      literatureReview: { ...accepted, acceptedAt: undefined }
    }).gaps[0].id
  ).toBe("gap-lit-accept")
  const blocked = buildOverviewState({
    ...checked,
    literatureReview: {
      ...accepted,
      gates: [
        {
          id: "G3.Citation",
          message: "Unsupported citation",
          severity: "BLOCK"
        }
      ]
    }
  })
  expect(blocked.readiness).toBe("red")
  expect(blocked.passport[0].gateSummary).toBe("BLOCK")
  expect(blocked.nextActions[0].label).toBe("Unsupported citation")
})

test("an idea override records a decision without erasing FATALs or classifying MAJOR as fatal", () => {
  const major = {
    ...idea,
    fatalFlaws: [{ id: "F2", severity: "MAJOR" as const, detail: "Venue" }]
  }
  expect(
    buildOverviewState({ ...checked, ideaCard: major }).modules.idea?.status
  ).not.toBe("blocked")
  const forced: IdeaCard = {
    ...idea,
    fatalFlaws: [{ id: "F3", severity: "FATAL", detail: "Weak comparison" }],
    handoff: { confirmedAt, forced: true }
  }
  const state = buildOverviewState({ ...checked, ideaCard: forced })
  expect(state.modules.idea?.status).toBe("blocked")
  expect(state.nextActions[0]).toEqual({
    moduleId: "idea",
    label: expect.stringMatching(/overrode/)
  })
  const partial = buildOverviewState({
    ...checked,
    ideaCard: {
      ...idea,
      scores: { ...idea.scores, higher: { score: 8, rationale: "unknown" } }
    }
  })
  expect(
    partial.scores.some(s => s.id === "idea-avg" || s.id === "idea-higher")
  ).toBe(false)
  expect(partial.readiness).toBe("yellow")
})

test("a changed study revokes its results across writing, figures and review", () => {
  const spec = emptyFigureSpec("en", {
    createdAt,
    id: "fig",
    claim: "Latency",
    type: "experimental_results",
    experimentTable: { createdAt, index: 1 },
    dataPayload: record.resultTables![0],
    qcSource: "author",
    qc: Object.fromEntries(FIGURE_QC_KEYS.map(k => [k, true])) as ReturnType<
      typeof emptyFigureSpec
    >["qc"]
  })
  const writingSession = writing({
    content: "We measured latency 12.",
    experimentCreatedAt: record.createdAt,
    evidenceMap: [
      {
        id: "E1",
        source: "table:1",
        level: "L1",
        quote: "A,12",
        supports: "Latency",
        cannotSupport: "Cost"
      }
    ]
  })
  const { manuscriptId } = reviewEvidence(
    writingSession.current.content,
    "en",
    writingSession.current,
    record
  )
  const input: OverviewInputs = {
    ...checked,
    experimentRecord: record,
    writingSession,
    figureSession: { version: 1, figures: [spec], activeId: spec.id },
    reviewSession: reviewed(writingSession.current.content, { manuscriptId })
  }
  const current = buildOverviewState(input)
  expect(current.gaps.filter(g => g.severity !== "INFO")).toEqual([])
  expect(current.readiness).toBe("green")
  const changed = buildOverviewState({
    ...input,
    ideaCard: { ...idea, handoff: undefined }
  })
  expect(changed.readiness).toBe("red")
  for (const id of [
    "experiment",
    "writing",
    "figures",
    "review",
    "overview"
  ] as const)
    expect(changed.modules[id]?.status).toBe("blocked")
  expect(changed.gaps.map(g => g.id)).toEqual(
    expect.arrayContaining([
      "gap-exp-stale",
      "writing-gate-g2-provenance",
      "figures-1-gate-stale-experiment-table",
      "review-gate-review-stale"
    ])
  )
  expect(changed.scores.some(s => s.id === "review-overall")).toBe(false)
  expect(buildOverviewState(input)).toEqual(current)
})

test("an attachment label or staged log is insufficient, even with a saved clear badge", () => {
  const logs = buildOverviewState({
    ideaCard: idea,
    experimentRecord: { ...record, resultTables: ["[File: metrics.csv]"] }
  })
  expect(logs.gaps.some(g => g.id === "experiment-gate-g5-no-results")).toBe(
    true
  )
  const pending = buildOverviewState({
    ideaCard: idea,
    experimentRecord: { ...record, status: "recipe_locked" }
  })
  expect(pending.modules.experiment?.status).toBe("partial")
  expect(pending.gaps[0].id).toBe("gap-results")
})

test("prioritizes late blockers over missing modules and keeps one link per affected module", () => {
  const spec = emptyFigureSpec("en", {
    id: "one",
    createdAt,
    claim: "",
    deliverable: "render"
  })
  const state = buildOverviewState({
    figureSession: {
      version: 1,
      figures: [spec, { ...spec, id: "two" }],
      activeId: "one"
    }
  })
  expect(state.gaps.slice(0, 4).every(g => g.severity === "BLOCK")).toBe(true)
  expect(state.gaps[2].message).toMatch(/Figure 2/)
  expect(new Set(state.gaps.map(g => g.id)).size).toBe(state.gaps.length)
  expect(state.nextActions[0].moduleId).toBe("figures")
  expect(state.nextActions.filter(a => a.moduleId === "figures")).toHaveLength(
    1
  )
  expect(state.modules.figures?.status).toBe("blocked")
})

test("rechecks references on the current draft, including an accepted revision", () => {
  const state = buildOverviewState({
    writingSession: writing({
      mode: "polish",
      content: "Broken [P9].",
      polishBase: "Broken.",
      pendingSemanticDiffs: [
        {
          before: "Broken.",
          after: "Broken [P9].",
          reason: "cite",
          accepted: true
        }
      ]
    })
  })
  expect(state.gaps[0]).toMatchObject({
    id: "writing-gate-g1-citation-source",
    severity: "BLOCK"
  })
  expect(state.modules.polish?.status).toBe("blocked")
  expect(state.passport.every(p => p.gateSummary === "BLOCK")).toBe(true)
})

test("recognizes only an accepted, resolved revision of the current draft", () => {
  const change = { before: "a", after: "b", reason: "syntax" }
  const pending = {
    mode: "polish" as const,
    polishBase: "a",
    pendingSemanticDiffs: [change]
  }
  const approved = {
    ...pending,
    pendingSemanticDiffs: [{ ...change, accepted: true }]
  }
  const old = {
    id: "old",
    label: "old",
    createdAt,
    bundle: { ...draft, ...approved }
  }
  for (const state of [
    buildOverviewState({ inputs: { polishDraft: "Unloaded text" } }),
    buildOverviewState({ writingSession: writing({ mode: "polish" }) }),
    buildOverviewState({ writingSession: { ...writing(), history: [old] } }),
    buildOverviewState({
      writingSession: writing({ ...approved, polishBase: undefined })
    }),
    buildOverviewState({
      writingSession: writing({
        ...pending,
        pendingSemanticDiffs: [{ ...change, accepted: false }]
      })
    })
  ])
    expect(state.modules.polish?.status).toBe("partial")
  const open = buildOverviewState({ writingSession: writing(pending) })
  expect(open.nextActions[0].moduleId).toBe("polish")
  expect(open.modules.polish?.status).toBe("blocked")
  expect(open.modules.writing?.status).toBe("blocked")
  // An acceptance flag cannot validate an unrelated version of the text.
  expect(
    buildOverviewState({ writingSession: writing(approved) }).modules.polish
      ?.status
  ).not.toBe("ready")
  expect(
    buildOverviewState({
      writingSession: writing({ ...approved, content: "b" })
    }).modules.polish?.status
  ).toBe("ready")
})

test("manual, incomplete and outdated reports cannot approve the writing manuscript", () => {
  const other = "Manual review text."
  const mismatch = buildOverviewState({
    ...checked,
    reviewSession: reviewed(other),
    inputs: { reviewManual: true, reviewManuscript: other }
  })
  expect(mismatch.gaps[0].id).toBe("gap-review-draft")
  expect(mismatch.scores.some(s => s.id === "review-overall")).toBe(false)
  for (const state of [
    mismatch,
    buildOverviewState({ ...checked, inputs: { reviewTruncated: true } }),
    buildOverviewState({
      ...checked,
      reviewSession: reviewed(undefined, { manuscriptId: undefined })
    }),
    buildOverviewState({
      ...checked,
      reviewSession: reviewed(undefined, {
        checklist: [
          {
            id: "C1",
            severity: "CRITICAL",
            quote: "draft",
            detail: "Issue",
            suggestion: "Revise"
          }
        ]
      })
    })
  ])
    expect(state.modules.review?.status).toBe("blocked")
  const noScore = buildOverviewState({
    ...checked,
    reviewSession: reviewed(undefined, { overall: undefined })
  })
  expect(noScore.scores.some(s => s.id === "review-overall")).toBe(false)
  expect(noScore.readiness).toBe("yellow")
  expect(
    buildOverviewState({ ...checked, reviewSession: null }).readiness
  ).toBe("yellow")
})

test("exports summary fields and user notes without a duplicate of the source material", () => {
  const state = buildOverviewState({
    ...checked,
    experimentRecord: record,
    notes: "Session notes",
    inputs: {
      reviewManuscript: "Unused input",
      polishDraft: "Another pasted draft",
      writingMaterials: "Evidence file"
    }
  })
  for (const output of [overviewToMarkdown(state), JSON.stringify(state)]) {
    expect(output).toContain("Session notes")
    for (const privateText of [
      draft.content,
      "pair,latency",
      "Unused input",
      "Another pasted draft",
      "Original abstract",
      "Evidence file"
    ])
      expect(output).not.toContain(privateText)
  }
  expect(isOverviewState(JSON.parse(JSON.stringify(state)))).toBe(true)
  expect(isOverviewState({ version: 1, passport: [null], notes: {} })).toBe(
    false
  )
})
