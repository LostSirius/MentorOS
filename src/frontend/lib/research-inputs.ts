import { z } from "zod"

/**
 * Whitelist authored inputs for saving. Never serialize a whole component,
 * upload buffer, File, provider configuration or pending request with it.
 */
export const researchInputsShape = z
  .object({
    literatureTopic: z.string(),
    literatureNotes: z.string(),
    literatureQuestions: z.array(z.string()).max(3).nullable(),
    literatureLocked: z.boolean(),
    maxPapers: z.number().int().min(8).max(50),
    ideaSeed: z.string(),
    ideaPaperType: z.enum([
      "novel_problem",
      "novel_method",
      "new_setting",
      "other"
    ]),
    ideaCapability: z
      .object({
        hoursPerWeek: z.number().finite().optional(),
        deadlineWeeks: z.number().finite().optional(),
        compute: z.string().optional()
      })
      .strict(),
    experimentIdea: z.string(),
    writingMaterials: z.string(),
    writingMode: z.enum(["outline", "draft_section", "intro", "nature_style"]),
    writingSection: z.string(),
    writingPublication: z.enum(["draft", "final"]),
    writingStyle: z.enum(["academic", "ml_conference", "nature_like"]),
    writingEnglish: z.boolean(),
    writingLimit: z.number().int().min(1).max(200000).nullable(),
    polishMode: z.enum(["polish", "revise_feedback", "revise_scoped"]),
    polishMaterials: z.string(),
    polishDraft: z.string(),
    polishFeedback: z.string(),
    polishTarget: z.string(),
    polishInstruction: z.string(),
    figureClaim: z.string(),
    figureNotes: z.string(),
    figureData: z.string(),
    figureTable: z
      .object({ createdAt: z.string(), index: z.number().int().positive() })
      .strict()
      .nullable(),
    figureType: z.enum([
      "motivated_example",
      "solution_overview",
      "experimental_results"
    ]),
    figureDeliverable: z.enum([
      "design",
      "render",
      "code",
      "prompt",
      "ai_image"
    ]),
    figurePrompt: z.string(),
    figureCodeLanguage: z.string(),
    reviewManuscript: z.string(),
    reviewTruncated: z.boolean(),
    reviewNotes: z.string(),
    reviewManual: z.boolean()
  })
  .partial()
  .strict()

export type ResearchInputs = z.infer<typeof researchInputsShape>
export type InputKey = keyof ResearchInputs
export type InputValue<K extends InputKey> = Required<ResearchInputs>[K]

export function hasResearchInputs(data?: ResearchInputs): boolean {
  const plan = data?.ideaCapability
  if (plan?.hoursPerWeek || plan?.deadlineWeeks || plan?.compute?.trim())
    return true
  return Object.values(data ?? {}).some(v =>
    typeof v === "string"
      ? Boolean(v.trim())
      : Array.isArray(v) && v.some(x => x.trim())
  )
}

/** One tiny external store per open session. Typing should not invalidate
 * the full chat and research provider tree on every single keystroke. */
export function createResearchInputs(initial: ResearchInputs = {}) {
  let snapshot = researchInputsShape.parse(initial)
  const listeners = new Set<() => void>()
  return {
    snapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    set<K extends InputKey>(key: K, value: InputValue<K>) {
      if (Object.is(snapshot[key], value)) return
      snapshot = { ...snapshot, [key]: value }
      for (const notify of listeners) notify()
    }
  }
}

export type ResearchInputStore = ReturnType<typeof createResearchInputs>
