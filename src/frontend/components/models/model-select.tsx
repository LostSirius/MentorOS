import { workspaceModels } from "@/lib/models/workspace"
import { useSearchNavigation } from "@/lib/hooks/use-search-navigation"
import { ChatbotUIContext } from "@/context/context"
import { LLM, LLMID } from "@/types"
import { IconChevronDown } from "@tabler/icons-react"
import { FC, useContext, useState } from "react"
import { useTranslation } from "react-i18next"
import { Button } from "../ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover"
import { Input } from "../ui/input"
import { ModelIcon } from "./model-icon"
import { ModelOption } from "./model-option"

const PROVIDER_LABELS: Record<string, string> = {
  openai: "OpenAI",
  azure: "Azure OpenAI",
  anthropic: "Anthropic",
  google: "Google",
  mistral: "Mistral",
  groq: "Groq",
  perplexity: "Perplexity",
  ollama: "Ollama (Local)",
  openrouter: "OpenRouter",
  custom: "Custom"
}

function providerLabel(provider: string, useAzure?: boolean) {
  if (provider === "openai" && useAzure) return "Azure OpenAI"
  return PROVIDER_LABELS[provider] || provider.toUpperCase()
}

interface ModelSelectProps {
  selectedModelId: string
  onSelectModel: (modelId: LLMID) => void
}

export const ModelSelect: FC<ModelSelectProps> = ({
  selectedModelId,
  onSelectModel
}) => {
  const { t } = useTranslation()
  const {
    profile,
    models,
    availableHostedModels,
    availableLocalModels,
    availableOpenRouterModels,
    refreshingModels
  } = useContext(ChatbotUIContext)

  const {
    search: inputRef,
    results,
    onSearchKeyDown,
    onResultKeyDown
  } = useSearchNavigation<HTMLDivElement>()
  const [isOpen, setIsOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [source, setSource] = useState<"hosted" | "local" | null>(null)

  const handleSelectModel = (modelId: LLMID) => {
    onSelectModel(modelId)
    setIsOpen(false)
    setSearch("")
    setSource(null)
  }

  const allModels = workspaceModels([
    models,
    availableHostedModels,
    availableLocalModels,
    availableOpenRouterModels
  ])

  if (!profile) return null
  if (!allModels.length)
    return (
      <p className="model-unavailable" role="status">
        {t(
          refreshingModels
            ? "research.settings.modelsLoading"
            : "research.ui.unlock"
        )}
      </p>
    )

  const selected = allModels.find(model => model.modelId === selectedModelId)
  const local = allModels.some(model => model.provider === "ollama")
  const hosted = allModels.some(model => model.provider !== "ollama")
  const both = local && hosted
  const tab = both
    ? (source ?? (selected?.provider === "ollama" ? "local" : "hosted"))
    : local
      ? "local"
      : "hosted"
  const query = search.trim().toLowerCase()
  const groups = new Map<string, LLM[]>()
  for (const model of allModels) {
    if ((model.provider === "ollama") !== (tab === "local")) continue
    const label = providerLabel(model.provider, profile.use_azure_openai)
    if (
      ![model.modelName, model.modelId, label].some(value =>
        value.toLowerCase().includes(query)
      )
    )
      continue
    const group = groups.get(label) ?? []
    group.push(model)
    groups.set(label, group)
  }
  const choose = t("research.ui.chooseModel")

  return (
    <Popover
      open={isOpen}
      onOpenChange={next => {
        setIsOpen(next)
        if (!next) {
          setSearch("")
          setSource(null)
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          className="model-selector flex w-full items-center justify-between gap-2"
          aria-label={selected ? `${choose} · ${selected.modelName}` : choose}
          variant="outline"
        >
          {selected && (
            <span aria-hidden="true">
              <ModelIcon provider={selected.provider} width={22} height={22} />
            </span>
          )}
          <span className="min-w-0 grow truncate text-left">
            {selected?.modelName || choose}
          </span>
          <IconChevronDown size={17} aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="workspace-popover model-library"
        align="start"
        aria-label={choose}
        collisionPadding={12}
        onOpenAutoFocus={event => {
          event.preventDefault()
          inputRef.current?.focus()
        }}
      >
        {both && (
          <div className="model-sources">
            {(["hosted", "local"] as const).map(key => (
              <button
                key={key}
                type="button"
                aria-pressed={key === tab}
                onClick={() => setSource(key)}
              >
                {t("research.ui." + key)}
              </button>
            ))}
          </div>
        )}
        <Input
          ref={inputRef}
          type="search"
          placeholder={t("research.ui.searchModel")}
          aria-label={t("research.ui.searchModel")}
          value={search}
          onKeyDown={onSearchKeyDown}
          onChange={event => setSearch(event.target.value)}
        />
        {groups.size ? (
          <div
            className="model-results"
            ref={results}
            onKeyDown={onResultKeyDown}
          >
            {Array.from(groups, ([label, options]) => (
              <div key={label} role="group" aria-label={label}>
                <h4>{label}</h4>
                {options.map(model => (
                  <ModelOption
                    key={model.modelId}
                    model={model}
                    selected={selectedModelId === model.modelId}
                    onSelect={() => handleSelectModel(model.modelId)}
                  />
                ))}
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3" role="status">
            {t("research.ui.noModel")}
          </p>
        )}
      </PopoverContent>
    </Popover>
  )
}
