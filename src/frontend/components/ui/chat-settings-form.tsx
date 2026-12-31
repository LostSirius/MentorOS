"use client"

import { ChatbotUIContext } from "@/context/context"
import { getChatSettingLimits } from "@/lib/chat-setting-limits"
import { ChatSettings } from "@/types"
import { IconInfoCircle } from "@tabler/icons-react"
import { FC, useContext, useId } from "react"
import { useTranslation } from "react-i18next"
import { ModelSelect } from "../models/model-select"
import { AdvancedSettings } from "./advanced-settings"
import { Checkbox } from "./checkbox"
import { Label } from "./label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "./select"
import { Slider } from "./slider"
import { TextareaAutosize } from "./textarea-autosize"
import { WithTooltip } from "./with-tooltip"

interface ChatSettingsFormProps {
  chatSettings: ChatSettings
  onChangeChatSettings: (value: ChatSettings) => void
  useAdvancedDropdown?: boolean
  showTooltip?: boolean
}

export const ChatSettingsForm: FC<ChatSettingsFormProps> = ({
  chatSettings,
  onChangeChatSettings,
  useAdvancedDropdown = true,
  showTooltip = true
}) => {
  const { t } = useTranslation()
  const { profile } = useContext(ChatbotUIContext)

  if (!profile) return null

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label>{t("research.ui.parameters.model")}</Label>

        <ModelSelect
          selectedModelId={chatSettings.model}
          onSelectModel={model => {
            onChangeChatSettings({ ...chatSettings, model })
          }}
        />
      </div>

      <div className="space-y-1">
        <Label>{t("research.ui.parameters.prompt")}</Label>

        <TextareaAutosize
          className="border-2 border-input bg-background"
          aria-label={t("research.ui.parameters.prompt")}
          placeholder={t("research.ui.promptExample")}
          onValueChange={prompt => {
            onChangeChatSettings({ ...chatSettings, prompt })
          }}
          value={chatSettings.prompt}
          minRows={3}
          maxRows={6}
        />
      </div>

      {useAdvancedDropdown ? (
        <AdvancedSettings>
          <AdvancedContent
            chatSettings={chatSettings}
            onChangeChatSettings={onChangeChatSettings}
            showTooltip={showTooltip}
          />
        </AdvancedSettings>
      ) : (
        <div>
          <AdvancedContent
            chatSettings={chatSettings}
            onChangeChatSettings={onChangeChatSettings}
            showTooltip={showTooltip}
          />
        </div>
      )}
    </div>
  )
}

interface AdvancedContentProps {
  chatSettings: ChatSettings
  onChangeChatSettings: (value: ChatSettings) => void
  showTooltip: boolean
}

const AdvancedContent: FC<AdvancedContentProps> = ({
  chatSettings,
  onChangeChatSettings,
  showTooltip
}) => {
  const { t } = useTranslation()
  const field = useId()
  const { profile, selectedWorkspace, availableOpenRouterModels, models } =
    useContext(ChatbotUIContext)

  const isCustomModel = models.some(
    model => model.model_id === chatSettings.model
  )

  function findOpenRouterModel(modelId: string) {
    return availableOpenRouterModels.find(model => model.modelId === modelId)
  }

  const MODEL_LIMITS = getChatSettingLimits(chatSettings.model)

  return (
    <div className="mt-5">
      <div className="space-y-3">
        <Label className="flex items-center space-x-1">
          <span>{t("research.ui.parameters.temperature")}</span>

          <div>{chatSettings.temperature}</div>
        </Label>

        <Slider
          aria-label={t("research.ui.parameters.temperature")}
          value={[chatSettings.temperature]}
          onValueChange={temperature => {
            onChangeChatSettings({
              ...chatSettings,
              temperature: temperature[0]
            })
          }}
          min={MODEL_LIMITS.MIN_TEMPERATURE}
          max={MODEL_LIMITS.MAX_TEMPERATURE}
          step={0.01}
        />
      </div>

      <div className="mt-6 space-y-3">
        <Label className="flex items-center space-x-1">
          <span>{t("research.ui.parameters.context")}</span>

          <div>{chatSettings.contextLength}</div>
        </Label>

        <Slider
          aria-label={t("research.ui.parameters.context")}
          value={[chatSettings.contextLength]}
          onValueChange={contextLength => {
            onChangeChatSettings({
              ...chatSettings,
              contextLength: contextLength[0]
            })
          }}
          min={0}
          max={
            isCustomModel
              ? models.find(model => model.model_id === chatSettings.model)
                  ?.context_length
              : MODEL_LIMITS.MAX_CONTEXT_LENGTH
          }
          step={1}
        />
      </div>

      <div className="mt-5 flex items-center space-x-2">
        <Checkbox
          id={field + "-Profile"}
          checked={chatSettings.includeProfileContext}
          onCheckedChange={(value: boolean) =>
            onChangeChatSettings({
              ...chatSettings,
              includeProfileContext: value
            })
          }
        />

        <Label htmlFor={field + "-Profile"}>
          {t("research.ui.includeProfile")}
        </Label>

        {showTooltip && (
          <WithTooltip
            delayDuration={0}
            display={
              <div className="max-h-60 w-[min(360px,75vw)] overflow-auto break-words p-3">
                {profile?.profile_context || t("research.ui.noProfile")}
              </div>
            }
            trigger={
              <button
                type="button"
                className="workspace-icon"
                aria-label={t("research.ui.parameters.profile")}
              >
                <IconInfoCircle size={18} aria-hidden="true" />
              </button>
            }
          />
        )}
      </div>

      <div className="mt-1 flex items-center space-x-2">
        <Checkbox
          id={field + "-Instructions"}
          checked={chatSettings.includeWorkspaceInstructions}
          onCheckedChange={(value: boolean) =>
            onChangeChatSettings({
              ...chatSettings,
              includeWorkspaceInstructions: value
            })
          }
        />

        <Label htmlFor={field + "-Instructions"}>
          {t("research.ui.includeInstructions")}
        </Label>

        {showTooltip && (
          <WithTooltip
            delayDuration={0}
            display={
              <div className="max-h-60 w-[min(360px,75vw)] overflow-auto break-words p-3">
                {selectedWorkspace?.instructions ||
                  t("research.ui.noInstructions")}
              </div>
            }
            trigger={
              <button
                type="button"
                className="workspace-icon"
                aria-label={t("research.ui.parameters.instructions")}
              >
                <IconInfoCircle size={18} aria-hidden="true" />
              </button>
            }
          />
        )}
      </div>

      <div className="mt-5">
        <Label htmlFor={field + "-embeddings"}>
          {t("research.ui.parameters.embeddings")}
        </Label>

        <Select
          value={chatSettings.embeddingsProvider}
          onValueChange={(embeddingsProvider: "openai" | "local") => {
            onChangeChatSettings({
              ...chatSettings,
              embeddingsProvider
            })
          }}
        >
          <SelectTrigger id={field + "-embeddings"}>
            <SelectValue defaultValue="openai" />
          </SelectTrigger>

          <SelectContent>
            <SelectItem value="openai">
              {profile?.use_azure_openai ? "Azure OpenAI" : "OpenAI"}
            </SelectItem>

            {window.location.hostname === "localhost" && (
              <SelectItem value="local">{t("research.ui.local")}</SelectItem>
            )}
          </SelectContent>
        </Select>
      </div>
    </div>
  )
}
