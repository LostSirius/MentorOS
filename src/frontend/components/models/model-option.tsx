import { LLM } from "@/types"
import { FC } from "react"
import { useTranslation } from "react-i18next"
import { ModelIcon } from "./model-icon"
import { IconCheck } from "@tabler/icons-react"
import { WithTooltip } from "../ui/with-tooltip"

interface ModelOptionProps {
  model: LLM
  selected: boolean
  onSelect: () => void
}

export const ModelOption: FC<ModelOptionProps> = ({
  model,
  selected,
  onSelect
}) => {
  const { t } = useTranslation()
  const option = (
    <button
      type="button"
      className="model-option"
      aria-pressed={selected}
      onClick={onSelect}
    >
      <span aria-hidden="true">
        <ModelIcon provider={model.provider} width={22} height={22} />
      </span>
      <span className="min-w-0 grow">{model.modelName}</span>
      {selected && <IconCheck aria-hidden="true" size={18} />}
    </button>
  )
  if (model.provider === "ollama" || !model.pricing) return option
  const { inputCost, outputCost, currency, unit } = model.pricing
  return (
    <WithTooltip
      display={
        <div className="space-y-1 text-sm">
          <div>
            {t("research.ui.inputCost")} · {inputCost} {currency} / {unit}
          </div>
          {outputCost != null && (
            <div>
              {t("research.ui.outputCost")} · {outputCost} {currency} / {unit}
            </div>
          )}
        </div>
      }
      side="bottom"
      trigger={option}
    />
  )
}
