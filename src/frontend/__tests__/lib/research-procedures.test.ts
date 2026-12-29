/** @jest-environment node */
import { RESEARCH_MODULES } from "@/lib/research-modules"
import {
  RESEARCH_TASKS,
  procedureIdsForMode,
  type ResearchTask
} from "@/lib/research-workflow"
import { researchSystemPrompt } from "@/lib/server/research-procedures"

const tasks = Object.keys(RESEARCH_TASKS) as ResearchTask[]

it("covers every model-backed module, leaving overview local", () => {
  const owners = new Set(tasks.map(task => RESEARCH_TASKS[task][0]))
  expect([...owners].sort()).toEqual(
    RESEARCH_MODULES.map(x => x.id)
      .filter(x => x !== "overview")
      .sort()
  )
  for (const invalid of [
    "overview",
    "idle",
    "constructor",
    "__proto__",
    "../review"
  ]) {
    expect(procedureIdsForMode(invalid)).toEqual([])
  }
})

it.each(tasks)(
  "bundles the correct module, workflow and evidence rules for %s",
  task => {
    const text = researchSystemPrompt(task)
    expect(text.match(/# Injectable/g)).toHaveLength(1)
    expect(text).toContain("L4")
    expect(text).toContain("可逐项定位")
    expect(text).not.toContain("任意声明")
    expect(text).toContain("exactly one JSON object")
    expect(text).not.toContain("undefined")
    expect(text.length).toBeLessThan(20000)
    expect(procedureIdsForMode(task)).toEqual(RESEARCH_TASKS[task].slice(1))
  }
)

it("does not mix competing rubrics or a drafting prompt into a revision", () => {
  expect(researchSystemPrompt("evaluate")).toContain("F10")
  expect(researchSystemPrompt("evaluate")).not.toMatch(/1[-–]10|8\+|CRITICAL/)
  expect(researchSystemPrompt("evaluate")).toContain("Feasibility check")
  expect(researchSystemPrompt("revise_scoped")).toContain(
    "pendingSemanticDiffs"
  )
  expect(researchSystemPrompt("literature")).toContain("Evidence Rules")
  expect(procedureIdsForMode("benchmark")).toEqual(
    procedureIdsForMode("experiment")
  )
  expect(procedureIdsForMode("evaluator")).toEqual(
    procedureIdsForMode("evaluate")
  )
  expect(procedureIdsForMode("intro")).toEqual(procedureIdsForMode("drafting"))
})
