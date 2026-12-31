import { ChatbotUIContext } from "@/context/context"
import { ChatDraftContext } from "@/context/chat-draft-context"
import { ChatPanelVisible } from "@/context/workspace-view"
import useHotkey from "@/lib/hooks/use-hotkey"
import { LLM_LIST } from "@/lib/models/llm/llm-list"
import { cn } from "@/lib/utils"
import {
  IconBolt,
  IconCirclePlus,
  IconPlayerStopFilled,
  IconSend
} from "@tabler/icons-react"
import Image from "next/image"
import { FC, useContext, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { Input } from "../ui/input"
import { TextareaAutosize } from "../ui/textarea-autosize"
import { VoiceInputButton } from "../copilot/voice-input"
import { ChatSettings } from "./chat-settings"
import { ChatCommandInput } from "./chat-command-input"
import { ChatFilesDisplay } from "./chat-files-display"
import { useChatHandler } from "./chat-hooks/use-chat-handler"
import { useChatHistoryHandler } from "./chat-hooks/use-chat-history"
import { usePromptAndCommand } from "./chat-hooks/use-prompt-and-command"
import { useSelectFileHandler } from "./chat-hooks/use-select-file-handler"

interface ChatInputProps {}

export const ChatInput: FC<ChatInputProps> = ({}) => {
  const { t } = useTranslation()

  const panelVisible = useContext(ChatPanelVisible)

  const [isTyping, setIsTyping] = useState<boolean>(false)

  const {
    chatMessages,
    isGenerating,
    selectedAssistant,
    chatSettings,
    selectedTools,
    setSelectedTools,
    assistantImages
  } = useContext(ChatbotUIContext)

  const {
    isAssistantPickerOpen,
    focusAssistant,
    setFocusAssistant,
    userInput,
    focusPrompt,
    setFocusPrompt,
    focusFile,
    focusTool,
    setFocusTool,
    isToolPickerOpen,
    isPromptPickerOpen,
    setIsPromptPickerOpen,
    isFilePickerOpen,
    setFocusFile
  } = useContext(ChatDraftContext)

  const {
    chatInputRef,
    handleSendMessage,
    handleStopMessage,
    handleFocusChatInput
  } = useChatHandler()
  useHotkey("l", handleFocusChatInput, panelVisible)

  const { handleInputChange } = usePromptAndCommand()

  const { filesToAccept, handleSelectDeviceFile } = useSelectFileHandler()

  const {
    setNewMessageContentToNextUserMessage,
    setNewMessageContentToPreviousUserMessage
  } = useChatHistoryHandler()

  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (
      isTyping ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229
    )
      return
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault()
      if (isGenerating || !userInput.trim()) return
      setIsPromptPickerOpen(false)
      handleSendMessage(userInput, chatMessages, false)
    }

    // Consolidate conditions to avoid TypeScript error
    if (
      isPromptPickerOpen ||
      isFilePickerOpen ||
      isToolPickerOpen ||
      isAssistantPickerOpen
    ) {
      if (
        event.key === "Tab" ||
        event.key === "ArrowUp" ||
        event.key === "ArrowDown"
      ) {
        event.preventDefault()
        // Toggle focus based on picker type
        if (isPromptPickerOpen) setFocusPrompt(!focusPrompt)
        if (isFilePickerOpen) setFocusFile(!focusFile)
        if (isToolPickerOpen) setFocusTool(!focusTool)
        if (isAssistantPickerOpen) setFocusAssistant(!focusAssistant)
      }
    }

    if (event.key === "ArrowUp" && event.shiftKey && event.ctrlKey) {
      event.preventDefault()
      setNewMessageContentToPreviousUserMessage()
    }

    if (event.key === "ArrowDown" && event.shiftKey && event.ctrlKey) {
      event.preventDefault()
      setNewMessageContentToNextUserMessage()
    }

    if (
      isAssistantPickerOpen &&
      (event.key === "Tab" ||
        event.key === "ArrowUp" ||
        event.key === "ArrowDown")
    ) {
      event.preventDefault()
      setFocusAssistant(!focusAssistant)
    }
  }

  const handlePaste = (event: React.ClipboardEvent) => {
    const imagesAllowed = LLM_LIST.find(
      llm => llm.modelId === chatSettings?.model
    )?.imageInput

    const items = event.clipboardData.items
    for (const item of items) {
      if (item.type.indexOf("image") === 0) {
        if (!imagesAllowed) {
          toast.error(t("research.ui.files.imageUnavailable"))
          return
        }
        const file = item.getAsFile()
        if (!file) return
        handleSelectDeviceFile(file)
      }
    }
  }

  return (
    <>
      <div className="flex flex-col flex-wrap justify-center gap-2">
        <ChatFilesDisplay />

        {selectedTools &&
          selectedTools.map((tool, index) => (
            <div
              key={index}
              className="flex justify-center"
              onClick={() =>
                setSelectedTools(
                  selectedTools.filter(
                    selectedTool => selectedTool.id !== tool.id
                  )
                )
              }
            >
              <div className="flex cursor-pointer items-center justify-center space-x-1 rounded-lg bg-purple-600 px-3 py-1 hover:opacity-50">
                <IconBolt size={20} />

                <div>{tool.name}</div>
              </div>
            </div>
          ))}

        {selectedAssistant && (
          <div className="mx-auto flex w-fit items-center space-x-2 rounded-lg border border-primary p-1.5">
            {selectedAssistant.image_path && (
              <Image
                className="rounded"
                src={
                  assistantImages.find(
                    img => img.path === selectedAssistant.image_path
                  )?.base64
                }
                width={28}
                height={28}
                alt={selectedAssistant.name}
              />
            )}

            <div className="text-sm font-bold">{selectedAssistant.name}</div>
          </div>
        )}
      </div>

      <div className="chat-composer">
        <div className="absolute bottom-full left-0 z-10 mb-1 max-h-[min(40dvh,300px)] w-full overflow-auto rounded-xl">
          <ChatCommandInput />
        </div>
        <TextareaAutosize
          textareaRef={chatInputRef}
          className="chat-compose-field"
          aria-label={t("research.load.message")}
          placeholder={t("research.load.placeholder")}
          onValueChange={handleInputChange}
          value={userInput}
          minRows={1}
          maxRows={10}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          onCompositionStart={() => setIsTyping(true)}
          onCompositionEnd={() => setIsTyping(false)}
        />

        <div className="chat-compose-actions">
          <button
            type="button"
            aria-label={t("research.load.attachFile")}
            title={t("research.load.attachFile")}
            className="workspace-icon"
            onClick={() => fileInputRef.current?.click()}
          >
            <IconCirclePlus aria-hidden="true" size={21} />
          </button>

          {/* Hidden input to select files from device */}
          <Input
            ref={fileInputRef}
            className="hidden"
            type="file"
            onChange={e => {
              const file = e.target.files?.[0]
              if (file) void handleSelectDeviceFile(file)
              e.target.value = ""
            }}
            accept={filesToAccept}
          />
          <ChatSettings />
          <div className="flex-1" />
          <VoiceInputButton />

          <button
            type="button"
            className={cn(
              "chat-submit hover:opacity-85 disabled:cursor-not-allowed",
              isGenerating ? "hover:bg-background" : "bg-primary text-secondary"
            )}
            aria-label={t(
              isGenerating ? "research.load.stop" : "research.load.send"
            )}
            title={t(
              isGenerating ? "research.load.stop" : "research.load.send"
            )}
            disabled={!isGenerating && !userInput.trim()}
            onClick={() => {
              if (isGenerating) handleStopMessage()
              else if (userInput.trim())
                void handleSendMessage(userInput, chatMessages, false)
            }}
          >
            {isGenerating ? (
              <IconPlayerStopFilled aria-hidden="true" size={20} />
            ) : (
              <IconSend aria-hidden="true" size={20} />
            )}
          </button>
        </div>
      </div>
    </>
  )
}
