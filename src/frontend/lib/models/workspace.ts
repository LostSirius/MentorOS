import type { Tables } from "@/supabase/types"
import type { LLM } from "@/types"
import { LLM_LIST } from "./llm/llm-list"

type Catalogs = [
  custom: Pick<Tables<"models">, "id" | "model_id" | "name">[],
  hosted: LLM[],
  local: LLM[],
  openRouter: LLM[]
]

function customModel(model: Catalogs[0][number]): LLM {
  return {
    modelId: model.model_id,
    modelName: model.name,
    provider: "custom",
    hostedId: model.id,
    platformLink: "",
    imageInput: false
  }
}

/** Workspaces persist a model ID, not a provider-ID pair. Use the same
 * priority as the picker everywhere. Never offer a duplicate ID which
 * would actually send the request to an earlier entry. */
export function workspaceModels([custom, ...catalogs]: Catalogs): LLM[] {
  const models = new Map<string, LLM>()
  function add(model: LLM) {
    if (!models.has(model.modelId)) models.set(model.modelId, model)
  }
  custom.forEach(model => add(customModel(model)))
  for (const catalog of catalogs) catalog.forEach(add)
  return Array.from(models.values())
}

/** Keep built-in defaults and old messages usable before discovery completes.
 * A live model (e.g. an Anthropic proxy alias) always wins over that catalog. */
export function workspaceModel(
  id: string | undefined,
  [custom, ...catalogs]: Catalogs
) {
  if (!id) return undefined
  // Also used for each chat message. Avoid building a full picker per bubble.
  const own = custom.find(model => model.model_id === id)
  if (own) return customModel(own)
  for (const catalog of catalogs) {
    const match = catalog.find(model => model.modelId === id)
    if (match) return match
  }
  return LLM_LIST.find(model => model.modelId === id)
}
