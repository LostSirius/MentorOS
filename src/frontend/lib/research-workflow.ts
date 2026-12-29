import type { ResearchModuleId } from "@/lib/research-modules"
import type { WritingMode } from "@/lib/writing-types"

/**
 * One explicit route per research operation. UI modes, chat shortcuts and
 * server procedures share this table. Overview is a local aggregation, so it
 * has no model route. Rationale: docs/research-methods.md.
 */
type ModelModule = Exclude<ResearchModuleId, "overview">
type Operation =
  | Exclude<ModelModule, "idea" | "writing" | "polish">
  | "brainstorm"
  | "evaluate"
  | WritingMode

const draft = ["writing", "paper-writer", "scientific-feedback"] as const
const revise = ["polish", "paper-polish", "scientific-feedback"] as const

// [owner, primary procedure, optional supporting procedure]
export const RESEARCH_TASKS = {
  literature: ["literature", "literature-review", "deep-research"],
  brainstorm: ["idea", "brainstorm"],
  evaluate: ["idea", "idea-evaluator"],
  experiment: ["experiment", "benchmark-paper-template", "tech-paper-template"],
  outline: ["writing", "tech-paper-template", "paper-writer"],
  draft_section: draft,
  intro: ["writing", "intro-drafter", "scientific-feedback"],
  nature_style: draft,
  figures: ["figures", "figure-designer", "drawio-reconstruction"],
  review: ["review", "pre-submission-reviewer", "scientific-feedback"],
  polish: revise,
  revise_feedback: revise,
  revise_scoped: revise
} as const satisfies Record<Operation, readonly [ModelModule, string, string?]>

export type ResearchTask = keyof typeof RESEARCH_TASKS
export type ResearchProcedure = Exclude<
  (typeof RESEARCH_TASKS)[ResearchTask][1 | 2],
  undefined
>

const aliases: Record<string, ResearchTask> = {
  evaluator: "evaluate",
  ideate: "evaluate",
  drafting: "intro",
  draft: "intro",
  structure: "outline",
  "tech-paper": "outline",
  benchmark: "experiment",
  "literature-review": "literature",
  write: "draft_section",
  "paper-writer": "draft_section",
  figure: "figures",
  motivated_example: "figures",
  solution_overview: "figures",
  experimental_results: "figures",
  design: "figures",
  audit: "figures",
  full: "review",
  checklist: "review",
  perspectives: "review",
  response: "review",
  "pre-submission": "review"
}

const chatOnly: Record<string, string> = {
  survey: "deep-research",
  "deep-research": "deep-research",
  "scientific-feedback": "scientific-feedback",
  vibe: "vibe-research-workflow"
}

export function procedureIdsForMode(mode: string): string[] {
  const key = Object.hasOwn(aliases, mode) ? aliases[mode] : mode
  if (Object.hasOwn(RESEARCH_TASKS, key)) {
    const [, primary, support] = RESEARCH_TASKS[key as ResearchTask]
    return support ? [primary, support] : [primary]
  }
  return Object.hasOwn(chatOnly, mode) ? [chatOnly[mode]] : []
}

/**
 * Infer a silent workflow stage from free text (chat / selection actions).
 * Returns a skill id, never a user-facing label.
 */
export function inferSkillIdFromText(text: string): string {
  const t = (text || "").toLowerCase()

  const rules: [RegExp, string][] = [
    [
      /按审稿意见修改|审稿意见改稿|回复审稿意见|revise from feedback|scoped revise|局部改|按意见改/,
      "paper-polish"
    ],
    [
      /scientific feedback|peer review|review outline|manuscript feedback|paper feedback|同行评审|审稿/,
      "scientific-feedback"
    ],
    [
      /pre[- ]?submission|proofread|audit before submission|camera[- ]?ready|投稿前检查|预审/,
      "pre-submission-reviewer"
    ],
    [
      /paper polish|improve (the )?tone|polish (this|the) (prose|writing|section)|润色|去ai腔|改稿/,
      "paper-polish"
    ],
    [
      /write (a |the )?(section|paper|abstract|methods|discussion)|paper writer|turn .* into paper|撰写|分节起草|论文初稿/,
      "paper-writer"
    ],
    [
      /deep research|survey (this|the)|research landscape|state of the art survey/,
      "deep-research"
    ],
    [
      /literature review|related work|文献综述|综述|文献调研|相关工作|文献检索|找文献/,
      "literature-review"
    ],
    [/brainstorm|brain storm|头脑风暴/, "brainstorm"],
    [
      /evaluate (this |the )?idea|novelty check|is this a good research|score this idea|研究选题|评估选题|选题评估/,
      "idea-evaluator"
    ],
    [
      /draft (an? )?intro|introduction outline|intro[- ]?drafter|起草引言/,
      "intro-drafter"
    ],
    [
      /tech paper|paper skeleton|logical structure|thinking template/,
      "tech-paper-template"
    ],
    [
      /benchmark paper|evaluation suite|leaderboard paper|experiment design|design an experiment|实验设计|设计实验|实验方案|实验配方/,
      "benchmark-paper-template"
    ],
    [
      /figure design|design (a )?figure|draw\.io|diagram reconstruction|图表设计|绘制图表|设计图表|画图/,
      "figure-designer"
    ],
    [
      /vibe (research|coding|writing)|ai[- ]assisted research workflow/,
      "vibe-research-workflow"
    ],
    [/find (relevant )?citations|cite this|citation for/, "literature-review"]
  ]

  for (const [re, skillId] of rules) {
    if (re.test(t)) return skillId
  }
  return ""
}

export function skillIdForCanvasMode(mode: string): string {
  return procedureIdsForMode(mode)[0] || ""
}
