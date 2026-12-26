import { ChatbotUIContext } from "@/context/context"
import { getChatSettingLimits } from "@/lib/chat-setting-limits"
import useHotkey from "@/lib/hooks/use-hotkey"
import { LLMID, ModelProvider } from "@/types"
import { IconAdjustmentsHorizontal } from "@tabler/icons-react"
import { FC, useContext, useEffect, useRef } from "react"
import { Button } from "../ui/button"
import { ChatSettingsForm } from "../ui/chat-settings-form"
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover"

interface ChatSettingsProps {}

export const ChatSettings: FC<ChatSettingsProps> = ({}) => {
  useHotkey("i", () => handleClick())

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
    const temperature = Math.min(chatSettings.temperature, limits.MAX_TEMPERATURE)
    const contextLength = Math.min(chatSettings.contextLength, limits.MAX_CONTEXT_LENGTH)
    if (temperature !== chatSettings.temperature || contextLength !== chatSettings.contextLength) {
      setChatSettings({ ...chatSettings, temperature, contextLength })
    }
  }, [chatSettings, setChatSettings])

  if (!chatSettings) return null

  const allModels = [
    ...models.map(model => ({
      modelId: model.model_id as LLMID,
      modelName: model.name,
      provider: "custom" as ModelProvider,
      hostedId: model.id,
      platformLink: "",
      imageInput: false
    })),
    ...availableHostedModels,
    ...availableLocalModels,
    ...availableOpenRouterModels
  ]

  const fullModel = allModels.find(llm => llm.modelId === chatSettings.model)

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          ref={buttonRef}
          className="flex items-center gap-1 px-1"
          title={fullModel?.modelName || chatSettings.model}
          variant="ghost"
        >
          <div className="max-w-14 truncate text-sm sm:max-w-24">
            {fullModel?.modelName || chatSettings.model}
          </div>

          <IconAdjustmentsHorizontal size={20} />
        </Button>
      </PopoverTrigger>

      <PopoverContent
        className="relative flex max-h-[calc(100vh-60px)] w-[300px] flex-col space-y-4 overflow-auto rounded-lg border-2 border-input bg-background p-6 dark:border-none sm:w-[350px] md:w-[400px] lg:w-[500px]"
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
