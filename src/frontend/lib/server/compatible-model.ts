import { createLocalClient } from "@/lib/local/client"
import { openAIBaseURL } from "@/lib/envs"
import { azureBaseURL, azureDeployment } from "@/lib/models/azure"
import { ModelRequestError, providerKey } from "./model-errors"
import { getServerBackendUrl } from "@/lib/skills-backend"
import type { Tables } from "@/supabase/types"
import OpenAI from "openai"

/** Use the same destination, deployment and credential for streamed chat and
 * structured research tasks. The procedure header belongs to research only. */
export async function compatibleModel(
  profile: Tables<"profiles">,
  provider: string,
  model: string,
  customModelId: string | undefined,
  timeout: number
) {
  // The SDK otherwise inherits the OpenAI tenant from the server environment,
  // including when the selected model belongs to another service.
  const transport = {
    maxRetries: 0,
    timeout,
    organization: null,
    project: null
  }
  const hosted: Record<string, [string | null, string | undefined]> = {
    openai: [profile.openai_api_key, openAIBaseURL()],
    mistral: [profile.mistral_api_key, "https://api.mistral.ai/v1"],
    groq: [profile.groq_api_key, "https://api.groq.com/openai/v1"],
    openrouter: [profile.openrouter_api_key, "https://openrouter.ai/api/v1"],
    perplexity: [profile.perplexity_api_key, "https://api.perplexity.ai/"]
  }
  let client: OpenAI
  let requestedModel: string = model

  if (Object.hasOwn(hosted, provider)) {
    const [secret, baseURL] = hosted[provider]
    client = new OpenAI({
      apiKey: providerKey(secret),
      baseURL,
      ...transport,
      ...(provider === "openai"
        ? {
            organization: profile.openai_organization_id,
            project: baseURL ? null : undefined
          }
        : {})
    })
  } else if (provider === "azure") {
    const endpoint = profile.azure_openai_endpoint?.trim()
    const deployment = azureDeployment(profile, model)
    if (!endpoint || !deployment)
      throw new ModelRequestError(400, "Azure deployment not configured.")
    client = new OpenAI({
      apiKey: providerKey(profile.azure_openai_api_key),
      baseURL: azureBaseURL(endpoint),
      ...transport
    })
    requestedModel = deployment
  } else if (provider === "custom") {
    if (typeof customModelId !== "string" || !customModelId.trim())
      throw new ModelRequestError(400, "Missing custom model ID.")
    const { data, error } = await createLocalClient()
      .from("models")
      .select("*")
      .eq("id", customModelId)
      .single()
    if (error || !data?.base_url?.trim() || data.model_id !== model) {
      throw new ModelRequestError(
        400,
        "Check the selected custom model and endpoint."
      )
    }
    client = new OpenAI({
      apiKey: data.api_key || "",
      baseURL: data.base_url.trim(),
      ...transport
    })
  } else if (provider === "supervisor-skills") {
    client = new OpenAI({
      apiKey: process.env.SUPERVISOR_SKILLS_API_KEY || "sk-demo",
      baseURL: `${getServerBackendUrl()}/v1`,
      // The caller has already selected a procedure and output contract.
      // The local gateway must not reclassify the manuscript or its references.
      defaultHeaders: { "X-MentorOS-Procedure": "supplied" },
      ...transport
    })
  } else {
    throw new ModelRequestError(400, "Unsupported model provider.")
  }

  return { client, requestedModel }
}
