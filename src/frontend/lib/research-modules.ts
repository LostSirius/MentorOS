import type { ResearchModuleId } from "@/lib/research-contracts"
export type { ResearchModuleId } from "@/lib/research-contracts"

export type ResearchModuleMeta = {
  id: ResearchModuleId
  /** i18n key under research.modules.<id>.* */
  status: "ready" | "placeholder" | "coming"
}

/** The overview aggregates the other modules and stays first in navigation.
 *  Polish follows Review: draft → figures → peer review → revise/polish. */
export const RESEARCH_MODULES: ResearchModuleMeta[] = [
  { id: "overview", status: "ready" },
  { id: "literature", status: "ready" },
  { id: "idea", status: "ready" },
  { id: "experiment", status: "ready" },
  { id: "writing", status: "ready" },
  { id: "figures", status: "ready" },
  { id: "review", status: "ready" },
  { id: "polish", status: "ready" }
]

export const DEFAULT_RESEARCH_MODULE: ResearchModuleId = "literature"
