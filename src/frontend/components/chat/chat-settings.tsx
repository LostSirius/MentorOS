import { workspaceModels } from "@/lib/models/workspace"
import { ChatbotUIContext } from "@/context/context"
import { ChatPanelVisible } from "@/context/workspace-view"
import { getChatSettingLimits } from "@/lib/chat-setting-limits"
import useHotkey from "@/lib/hooks/use-hotkey"
import { IconAdjustmentsHorizontal } from "@tabler/icons-react"
import { FC, useContext, useEffect, useRef } from "react"
import { Button } from "../ui/button"
import { useTranslation } from "react-i18next"
import { ChatSettingsForm } from "../ui/chat-settings-form"
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover"

interface ChatSettingsProps {}

export const ChatSettings: FC<ChatSettingsProps> = ({}) => {
  const { t } = useTranslation()
  const panelVisible = useContext(ChatPanelVisible)
  useHotkey("i", () => handleClick(), panelVisible)

  const {
    chatSettings,
    setChatSettings,
    models,
    availableHostedModels,
    availableLocalModels,
    availableOpenRouterModels
  } = useContext(ChatbotUIContext)

  const buttonRef = useRef<HTMLButtonElement>(null)

  const handleClick = () => {
    if (buttonRef.current) {
      buttonRef.current.click()
    }
  }

  useEffect(() => {
    if (!chatSettings) return
    const limits = getChatSettingLimits(chatSettings.model)
    const temperature = Math.min(
      chatSettings.temperature,
      limits.MAX_TEMPERATURE
    )
    const contextLength = Math.min(
      chatSettings.contextLength,
      limits.MAX_CONTEXT_LENGTH
    )
    if (
      temperature !== chatSettings.temperature ||
      contextLength !== chatSettings.contextLength
    ) {
      setChatSettings({ ...chatSettings, temperature, contextLength })
    }
  }, [chatSettings, setChatSettings])

  if (!chatSettings) return null

  const allModels = workspaceModels([
    models,
    availableHostedModels,
    availableLocalModels,
    availableOpenRouterModels
  ])

  const fullModel = allModels.find(llm => llm.modelId === chatSettings.model)

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          ref={buttonRef}
          className="chat-model flex items-center gap-1 px-1"
          aria-label={
            t("research.ui.modelSettings") +
            " · " +
            (fullModel?.modelName || chatSettings.model)
          }
          title={fullModel?.modelName || chatSettings.model}
          variant="ghost"
        >
          <div className="min-w-0 truncate text-[13px]">
            {fullModel?.modelName || chatSettings.model}
          </div>

          <IconAdjustmentsHorizontal size={16} />
        </Button>
      </PopoverTrigger>

      <PopoverContent
        aria-label={t("research.ui.modelSettings")}
        collisionPadding={12}
        className="workspace-popover chat-options relative flex flex-col space-y-4"
        align="end"
      >
        <ChatSettingsForm
          chatSettings={chatSettings}
          onChangeChatSettings={setChatSettings}
        />
      </PopoverContent>
    </Popover>
  )
}
