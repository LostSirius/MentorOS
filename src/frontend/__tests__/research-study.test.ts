/** @jest-environment node */

import { NextRequest } from "next/server"
import { POST as search } from "@/app/api/literature-review/route"
import { POST as evaluate } from "@/app/api/idea/route"
import { POST as experiment } from "@/app/api/experiment/route"
import { POST as draft } from "@/app/api/writing/route"
import { POST as figure } from "@/app/api/figures/route"
import { POST as review } from "@/app/api/review/route"
import { POST as polish } from "@/app/api/polish/route"
import {
  normalizeLiteratureResult,
  literatureMarkdown
} from "@/lib/literature-result"
import { canAdvanceToExperiment, isIdeaConfirmed } from "@/lib/idea-types"
import {
  canLockRecipe,
  updateExperiment,
  experimentToMarkdown
} from "@/lib/experiment-types"
import { emptyWritingSession, writingToMarkdown } from "@/lib/writing-types"
import { emptyFigureSession } from "@/lib/figure-types"
import { emptyReviewSession, reviewForManuscript } from "@/lib/review-types"
import { getWritingLiteratureHints } from "@/lib/research-citations"
import { decidePolishEdit } from "@/lib/polish-edits"
import {
  experimentForHandoff,
  hasConfirmedPolish
} from "@/lib/research-handoff"
import { buildOverviewState, overviewToMarkdown } from "@/lib/overview-types"
import study from "./fixtures/research-study.json"

afterEach(() => jest.restoreAllMocks())

// One synthetic study through the real route handlers. Only the external
// index responses and model completions are fixtures. No PDF or API key.
it("carries the same source, table and author decisions through the eight modules", async () => {
  let reply: unknown
  const systems: string[] = []
  jest.spyOn(global, "fetch").mockImplementation(async (input, init) => {
    const target = new URL(String(input))
    if (target.pathname.endsWith("/api/chat")) {
      const { messages, options } = JSON.parse(String(init?.body))
      expect(options.temperature).toBe(0)
      expect(messages.map((m: { role: string }) => m.role)).toEqual([
        "system",
        "user"
      ])
      systems.push(messages[0].content)
      return Response.json({ message: { content: JSON.stringify(reply) } })
    }
    if (target.hostname === "api.semanticscholar.org")
      return Response.json({ data: [study.paper] })
    if (target.hostname === "api.crossref.org")
      return Response.json({ message: { items: [] } })
    if (target.hostname === "api.openalex.org")
      return Response.json({ results: [] })
    if (target.hostname === "export.arxiv.org")
      return new Response("<feed></feed>")
    throw new Error("Unexpected network request in synthetic study")
  })

  async function run(
    route: (request: NextRequest) => Promise<Response>,
    args: object,
    response: object
  ) {
    reply = response
    const result = await route(
      new NextRequest("http://localhost/api/test", {
        method: "POST",
        body: JSON.stringify({
          provider: "ollama",
          locale: "en",
          chatSettings: {
            model: "fixture",
            temperature: 0
          },
          ...args
        })
      })
    )
    const data = await result.json()
    expect({ status: result.status, message: data.message }).toMatchObject({
      status: 200
    })
    return data
  }

  const packet = normalizeLiteratureResult(
    await run(
      search,
      {
        topic: study.topic,
        researchQuestions: study.questions
      },
      study.literature
    )
  )
  expect(packet.gates?.filter(g => g.severity === "BLOCK")).toEqual([])
  expect(packet.acceptedAt).toBeUndefined()
  expect(literatureMarkdown(packet, false)).toContain(
    study.paper.externalIds.DOI
  )
  const literatureReview = { ...packet, acceptedAt: new Date().toISOString() }
  const literatureHints = getWritingLiteratureHints(literatureReview)
  expect(literatureHints?.paperIds).toEqual(["P1"])
  expect(literatureHints?.abstracts?.[0]).toContain(study.paper.abstract)

  const { card } = await run(
    evaluate,
    {
      phase: "evaluate",
      candidate: study.candidate,
      sourceLiteratureId: packet.createdAt,
      literatureAccepted: true,
      topic: packet.topic
    },
    study.evaluation
  )
  expect(canAdvanceToExperiment(card)).toBe(true)
  expect(isIdeaConfirmed(card)).toBe(false)
  const ideaCard = {
    ...card,
    handoff: { confirmedAt: new Date().toISOString(), forced: false }
  }
  const { record } = await run(
    experiment,
    { phase: "draft", ideaCard, literatureHints },
    study.recipe
  )
  expect(canLockRecipe(record)).toBe(true)
  const locked = updateExperiment(record, { status: "recipe_locked" })
  const staged = updateExperiment(locked, { resultTables: [study.csv] })
  expect(experimentForHandoff(staged, ideaCard)?.resultTables).toBeUndefined()
  const attached = updateExperiment(staged, { status: "results_attached" })
  const { record: experimentRecord } = await run(
    experiment,
    {
      phase: "interpret",
      record: attached
    },
    study.interpretation
  )
  expect(experimentRecord.status).toBe("interpreted")
  expect(experimentToMarkdown(experimentRecord)).toContain("Template,6")
  expect(experimentForHandoff(experimentRecord, ideaCard)).toEqual(
    experimentRecord
  )
  expect(experimentForHandoff(experimentRecord, card)).toBeNull()
  expect(
    experimentForHandoff(experimentRecord, {
      ...ideaCard,
      candidateId: "other"
    })
  ).toBeNull()
  const context = { experimentRecord, ideaCard, literatureHints }
  const { bundle } = await run(
    draft,
    {
      ...context,
      mode: "draft_section",
      section: "results",
      publicationMode: "final",
      userMaterials: "Report only the supplied synthetic task."
    },
    study.draft
  )
  expect(
    bundle.gates.filter(
      (gate: { severity: string }) => gate.severity === "BLOCK"
    )
  ).toEqual([])
  expect(bundle.sources[0].title).toBe(study.paper.title)
  expect(writingToMarkdown(bundle)).toContain(study.paper.externalIds.DOI)
  expect(writingToMarkdown(bundle)).toContain("Template,6")

  const { figure: chart } = await run(
    figure,
    {
      ...context,
      type: "experimental_results",
      claim: "Compare recorded fields",
      deliverable: "render"
    },
    study.figure
  )
  expect(chart.chartSpec.rows).toEqual([
    { format: "Note", fields: 4 },
    { format: "Template", fields: 6 }
  ])
  const writingSession = { ...emptyWritingSession(), current: bundle }
  const { report } = await run(
    review,
    {
      ...context,
      writingSession,
      manuscript: bundle.content
    },
    study.review
  )
  expect(report.manuscriptId).toBeTruthy()
  expect(
    reviewForManuscript(report, bundle.content, bundle, experimentRecord).gates
  ).not.toContainEqual(expect.objectContaining({ id: "review-stale" }))
  const { sources, evidenceMap, experimentCreatedAt } = bundle
  const { bundle: proposal } = await run(
    polish,
    {
      ...context,
      mode: "polish",
      userDraft: bundle.content,
      draftContext: { sources, evidenceMap, experimentCreatedAt }
    },
    study.polish
  )
  expect(proposal.content).toBe(bundle.content)
  expect(hasConfirmedPolish(proposal)).toBe(false)
  expect(decidePolishEdit(proposal, 0, false)?.content).toBe(bundle.content)
  const edited = decidePolishEdit(proposal, 0, true)!
  expect(edited.content).toBe(study.polish.content)
  expect(hasConfirmedPolish(edited)).toBe(true)
  expect(edited.sources).toEqual(bundle.sources)
  expect(
    reviewForManuscript(report, edited.content, edited, experimentRecord).gates
  ).toContainEqual(
    expect.objectContaining({ id: "review-stale", severity: "BLOCK" })
  )

  const state = buildOverviewState({
    literatureReview,
    ideaCard,
    experimentRecord,
    locale: "en",
    figureSession: {
      ...emptyFigureSession(),
      activeId: chart.id,
      figures: [chart]
    },
    writingSession: { ...writingSession, current: edited },
    reviewSession: { ...emptyReviewSession(), current: report }
  })
  expect(state.readiness).toBe("red")
  expect(state.gaps).toContainEqual(
    expect.objectContaining({ moduleId: "review", severity: "BLOCK" })
  )
  expect(overviewToMarkdown(state)).toContain(
    state.gaps.find(g => g.moduleId === "review")!.message
  )
  expect(systems).toHaveLength(8)
  expect(new Set(systems).size).toBe(7)
})
