import type { Tables } from "@/supabase/types"
import type { LLM } from "@/types"

// Keep the persisted IDs independent of deployment names and credentials.
// Both the picker and the two transports must recognise the same slots.
const deployments = [
  {
    id: "gpt-3.5-turbo",
    label: "GPT-3.5 Turbo",
    key: "azure_openai_35_turbo_id",
    env: "azure_gpt_35_turbo_name",
    imageInput: false
  },
  {
    id: "gpt-4-turbo-preview",
    label: "GPT-4 Turbo",
    key: "azure_openai_45_turbo_id",
    env: "azure_gpt_45_turbo_name",
    imageInput: false
  },
  {
    id: "gpt-4-vision-preview",
    label: "GPT-4 Vision",
    key: "azure_openai_45_vision_id",
    env: "azure_gpt_45_vision_name",
    imageInput: true
  }
] as const

type Profile = Tables<"profiles">

export function azureModels(
  profile: Profile,
  env: Record<string, boolean>
): LLM[] {
  if (
    !(profile.azure_openai_api_key?.trim() || env.azure) ||
    !(profile.azure_openai_endpoint?.trim() || env.azure_openai_endpoint)
  )
    return []
  return deployments
    .filter(slot => profile[slot.key]?.trim() || env[slot.env])
    .map(slot => ({
      modelId: slot.id,
      modelName: slot.label,
      hostedId: slot.id,
      provider: "openai",
      platformLink: "https://learn.microsoft.com/azure/foundry/openai/",
      imageInput: slot.imageInput
    }))
}

export function azureDeployment(profile: Profile, model: string) {
  const slot = deployments.find(slot => slot.id === model)
  return slot && profile[slot.key]?.trim()
}

export function azureBaseURL(endpoint: string) {
  const base = endpoint.trim().replace(/\/+$/, "")
  if (base.endsWith("/openai/v1")) return base
  return base.replace(/\/openai$/, "") + "/openai/v1"
}
