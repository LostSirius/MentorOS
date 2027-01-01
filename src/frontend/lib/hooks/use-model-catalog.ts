import { useEffect, useMemo, useRef, useState } from "react"
import type { LLM, OpenRouterLLM } from "@/types"
import type { Tables } from "@/supabase/types"
import {
  fetchModelConfig,
  fetchOllamaModels,
  fetchOpenAIProxyModels,
  fetchOpenRouterModels,
  hostedModels,
  ollamaUrl
} from "@/lib/models/fetch-models"

// Each source settles independently. A slow or unavailable catalog must
// neither block a different service nor restore a key the user removed.
function useCatalog<T>(
  load: () => Promise<T>,
  revision: number,
  enabled = true
): {
  data?: T
  loading?: boolean
  failed?: boolean
} {
  const [state, setState] = useState<{
    data?: T
    settled?: number
    failed?: boolean
  }>({})
  useEffect(() => {
    if (!enabled) {
      setState({})
      return
    }
    let current = true
    load().then(
      data => {
        if (current) setState({ data, settled: revision })
      },
      () => {
        if (current) setState({ failed: true, settled: revision })
      }
    )
    return () => {
      current = false
    }
  }, [enabled, load, revision])
  // Report pending even on the first render that enables a dependent
  // catalog (e.g. the proxy just discovered via /api/keys).
  return enabled ? { ...state, loading: state.settled !== revision } : {}
}

const emptyConfig = { isUsingEnvKeyMap: {} as Record<string, boolean> }
const noLocalModels: LLM[] = []
const noRouterModels: OpenRouterLLM[] = []
type PendingSelection = { id: string; finish: (model?: LLM) => void }

export function useModelCatalog(profile: Tables<"profiles"> | null) {
  const [revision, setRevision] = useState(0)
  const settings = useCatalog(fetchModelConfig, revision, !!profile)
  const config = settings.data ?? emptyConfig
  const env = config.isUsingEnvKeyMap
  const proxy = useCatalog(
    fetchOpenAIProxyModels,
    revision,
    !!(
      profile &&
      !profile.use_azure_openai &&
      settings.data?.configured?.openaiProxy &&
      (profile.openai_api_key?.trim() || env.openai)
    )
  )
  const router = useCatalog(
    fetchOpenRouterModels,
    revision,
    !!(profile && (profile.openrouter_api_key?.trim() || env.openrouter))
  )
  const local = useCatalog(fetchOllamaModels, revision, !!ollamaUrl)
  const availableHostedModels = useMemo(
    () => (profile ? hostedModels(profile, config, proxy.data) : []),
    [profile, config, proxy.data]
  )
  const availableLocalModels = local.data ?? noLocalModels
  const availableOpenRouterModels = router.data ?? noRouterModels
  const refreshingModels = !!(
    settings.loading ||
    proxy.loading ||
    router.loading ||
    local.loading
  )
  const pending = useRef(new Set<PendingSelection>())
  useEffect(() => {
    const selections = pending.current
    return () => selections.forEach(selection => selection.finish())
  }, [])
  useEffect(() => {
    // A restored conversation can be ready before its provider. Release
    // that request as soon as its own model appears, or after all fail.
    pending.current.forEach(selection => {
      const match =
        availableHostedModels.find(m => m.modelId === selection.id) ??
        availableLocalModels.find(m => m.modelId === selection.id) ??
        availableOpenRouterModels.find(m => m.modelId === selection.id)
      if (match || !refreshingModels) selection.finish(match)
    })
  }, [
    availableHostedModels,
    availableLocalModels,
    availableOpenRouterModels,
    refreshingModels
  ])
  const waitForModel = (id: string, signal: AbortSignal) =>
    new Promise<LLM | undefined>(resolve => {
      if (!refreshingModels || signal.aborted) return resolve(undefined)
      const cancel = () => selection.finish()
      const selection: PendingSelection = {
        id,
        finish(model) {
          pending.current.delete(selection)
          signal.removeEventListener("abort", cancel)
          resolve(model)
        }
      }
      pending.current.add(selection)
      signal.addEventListener("abort", cancel, { once: true })
    })
  return {
    envKeyMap: env,
    availableHostedModels,
    availableLocalModels,
    availableOpenRouterModels,
    refreshingModels,
    waitForModel,
    failedCatalogs: [
      ...(settings.failed ? ["MentorOS"] : []),
      ...(proxy.failed ? ["OpenAI"] : []),
      ...(router.failed ? ["OpenRouter"] : []),
      ...(local.failed ? ["Ollama"] : [])
    ],
    refreshModels: () => setRevision(n => n + 1)
  }
}
