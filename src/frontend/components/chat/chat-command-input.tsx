import { ChatbotUIContext } from "@/context/context"
import { ChatDraftContext } from "@/context/chat-draft-context"
import { FC, useContext } from "react"
import { AssistantPicker } from "./assistant-picker"
import { usePromptAndCommand } from "./chat-hooks/use-prompt-and-command"
import { FilePicker } from "./file-picker"
import { PromptPicker } from "./prompt-picker"
import { ToolPicker } from "./tool-picker"

interface ChatCommandInputProps {
  returnFocus: () => void
}

export const ChatCommandInput: FC<ChatCommandInputProps> = ({
  returnFocus
}) => {
  const { newMessageFiles, chatFiles } = useContext(ChatbotUIContext)
  const { isFilePickerOpen, setIsFilePickerOpen, hashtagCommand } =
    useContext(ChatDraftContext)

  const { handleSelectUserFile, handleSelectUserCollection } =
    usePromptAndCommand()

  return (
    <>
      <PromptPicker />

      <FilePicker
        isOpen={isFilePickerOpen}
        searchQuery={hashtagCommand}
        onOpenChange={open => {
          setIsFilePickerOpen(open)
          if (!open) returnFocus()
        }}
        selectedFileIds={[...newMessageFiles, ...chatFiles].map(
          file => file.id
        )}
        selectedCollectionIds={[]}
        onSelectFile={handleSelectUserFile}
        onSelectCollection={handleSelectUserCollection}
      />

      <ToolPicker />

      <AssistantPicker />
    </>
  )
}
