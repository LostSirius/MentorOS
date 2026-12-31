import { ChatbotUIContext } from "@/context/context"
import { workspaceModel } from "@/lib/models/workspace"
import { cn } from "@/lib/utils"
import { Tables } from "@/supabase/types"
import { MessageImage } from "@/types"
import {
  IconBolt,
  IconCaretDownFilled,
  IconCaretRightFilled,
  IconCircleFilled,
  IconFileText,
  IconMoodSmile,
  IconPencil
} from "@tabler/icons-react"
import Image from "next/image"
import { useTranslation } from "react-i18next"
import { FC, useContext, useEffect, useRef, useState } from "react"
import { ModelIcon } from "../models/model-icon"
import { Button } from "../ui/button"
import { FileIcon } from "../ui/file-icon"
import { FilePreview } from "../ui/file-preview"
import { TextareaAutosize } from "../ui/textarea-autosize"
import { WithTooltip } from "../ui/with-tooltip"
import { MessageActions } from "./message-actions"
import { MessageMarkdown } from "./message-markdown"

const ICON_SIZE = 26

interface MessageProps {
  message: Tables<"messages">
  fileItems: Tables<"file_items">[]
  editText?: string
  onRegenerate: () => void
  isLast: boolean
  onStartEdit: (message: Tables<"messages">) => void
  onCancelEdit: () => void
  onSubmitEdit: (value: string, sequenceNumber: number) => void
}

export const Message: FC<MessageProps> = ({
  message,
  fileItems,
  editText,
  onRegenerate,
  isLast,
  onStartEdit,
  onCancelEdit,
  onSubmitEdit
}) => {
  const {
    assistants,
    profile,
    isGenerating,
    firstTokenReceived,
    availableHostedModels,
    availableLocalModels,
    availableOpenRouterModels,
    selectedAssistant,
    chatImages,
    assistantImages,
    toolInUse,
    files,
    models
  } = useContext(ChatbotUIContext)

  const editInputRef = useRef<HTMLTextAreaElement>(null)

  const { t } = useTranslation()
  const editedMessage = editText ?? message.content
  const isEditing = editText !== undefined

  const [showImagePreview, setShowImagePreview] = useState(false)
  const [selectedImage, setSelectedImage] = useState<MessageImage | null>(null)

  const [showFileItemPreview, setShowFileItemPreview] = useState(false)
  const [selectedFileItem, setSelectedFileItem] =
    useState<Tables<"file_items"> | null>(null)

  const [viewSources, setViewSources] = useState(false)

  const handleCopy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(message.content)
        return true
      }
      const textArea = document.createElement("textarea")
      textArea.value = message.content
      document.body.appendChild(textArea)
      try {
        textArea.select()
        return document.execCommand("copy")
      } finally {
        textArea.remove()
      }
    } catch {
      return false
    }
  }

  const handleSendEdit = () => {
    if (!editedMessage.trim() || isGenerating) return
    onSubmitEdit(editedMessage, message.sequence_number)
  }

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (
      isEditing &&
      !event.nativeEvent.isComposing &&
      event.key === "Enter" &&
      (event.metaKey || event.ctrlKey)
    ) {
      event.preventDefault()
      handleSendEdit()
    }
  }

  const handleStartEdit = () => onStartEdit(message)

  useEffect(() => {
    if (isEditing && editInputRef.current) {
      const input = editInputRef.current
      input.focus()
      input.setSelectionRange(input.value.length, input.value.length)
    }
  }, [isEditing])

  const modelDetails = workspaceModel(message.model, [
    models,
    availableHostedModels,
    availableLocalModels,
    availableOpenRouterModels
  ])

  const messageAssistantImage = assistantImages.find(
    image => image.assistantId === message.assistant_id
  )?.base64

  const selectedAssistantImage = assistantImages.find(
    image => image.path === selectedAssistant?.image_path
  )?.base64

  const fileAccumulator: Record<
    string,
    {
      id: string
      name: string
      count: number
      type: string
      description: string
    }
  > = {}

  const fileSummary = fileItems.reduce((acc, fileItem) => {
    const parentFile = files.find(file => file.id === fileItem.file_id)
    if (parentFile) {
      if (!acc[parentFile.id]) {
        acc[parentFile.id] = {
          id: parentFile.id,
          name: parentFile.name,
          count: 1,
          type: parentFile.type,
          description: parentFile.description
        }
      } else {
        acc[parentFile.id].count += 1
      }
    }
    return acc
  }, fileAccumulator)

  return (
    <div
      className={cn(
        "message-row group/message flex w-full min-w-0 shrink-0 justify-center transition-colors",
        message.role === "user" ? "message-user" : "message-reply"
      )}
      onKeyDown={handleKeyDown}
    >
      <div className="message-body relative flex w-full min-w-0 flex-col break-words">
        <div
          className={cn(
            "message-actions absolute right-2 top-2",
            !isLast &&
              "xl:opacity-0 xl:focus-within:opacity-100 xl:group-hover/message:opacity-100"
          )}
        >
          <MessageActions
            onCopy={handleCopy}
            onEdit={handleStartEdit}
            isAssistant={message.role === "assistant"}
            isLast={isLast}
            isEditing={isEditing}
            onRegenerate={onRegenerate}
          />
        </div>
        <div className="space-y-2">
          {message.role === "system" ? (
            <div className="flex items-center space-x-4">
              <IconPencil
                className="rounded border-DEFAULT border-primary bg-primary p-1 text-secondary"
                size={ICON_SIZE}
              />

              <div className="text-sm font-semibold">
                {t("research.ui.parameters.prompt")}
              </div>
            </div>
          ) : (
            <div className="message-author flex items-center gap-2">
              {message.role === "assistant" ? (
                messageAssistantImage ? (
                  <Image
                    style={{
                      width: `${ICON_SIZE}px`,
                      height: `${ICON_SIZE}px`
                    }}
                    className="rounded"
                    src={messageAssistantImage}
                    alt="assistant image"
                    height={ICON_SIZE}
                    width={ICON_SIZE}
                  />
                ) : (
                  <WithTooltip
                    display={
                      <div>{modelDetails?.modelName || message.model}</div>
                    }
                    trigger={
                      <span aria-hidden="true">
                        <ModelIcon
                          provider={modelDetails?.provider || "custom"}
                          height={ICON_SIZE}
                          width={ICON_SIZE}
                        />
                      </span>
                    }
                  />
                )
              ) : profile?.image_url ? (
                <Image
                  className={`size-[32px] rounded`}
                  src={profile?.image_url}
                  height={32}
                  width={32}
                  alt="user image"
                />
              ) : (
                <IconMoodSmile
                  className="rounded border-DEFAULT border-primary bg-primary p-1 text-secondary"
                  size={ICON_SIZE}
                />
              )}

              <div className="min-w-0 truncate pr-16 text-sm font-semibold">
                {message.role === "assistant"
                  ? message.assistant_id
                    ? assistants.find(
                        assistant => assistant.id === message.assistant_id
                      )?.name
                    : selectedAssistant
                      ? selectedAssistant?.name
                      : modelDetails?.modelName || message.model
                  : profile?.display_name ||
                    profile?.username ||
                    t("research.ui.you")}
              </div>
            </div>
          )}
          {!firstTokenReceived &&
          isGenerating &&
          isLast &&
          message.role === "assistant" ? (
            <div className="flex items-center space-x-2 py-2 text-sm text-muted-foreground">
              <IconCircleFilled className="animate-pulse" size={10} />
              <span>{t("research.load.thinking")}</span>
            </div>
          ) : isEditing ? (
            <TextareaAutosize
              aria-label={t("research.load.editMessage")}
              textareaRef={editInputRef}
              className="text-md"
              value={editedMessage}
              onValueChange={content => onStartEdit({ ...message, content })}
              maxRows={20}
            />
          ) : (
            <MessageMarkdown content={message.content} />
          )}
        </div>

        {fileItems.length > 0 && (
          <div className="mt-6 border-t border-primary pt-4 font-bold">
            {!viewSources ? (
              <div
                className="flex cursor-pointer items-center text-lg hover:opacity-50"
                onClick={() => setViewSources(true)}
              >
                {fileItems.length}
                {fileItems.length > 1 ? " Sources " : " Source "}
                from {Object.keys(fileSummary).length}{" "}
                {Object.keys(fileSummary).length > 1 ? "Files" : "File"}{" "}
                <IconCaretRightFilled className="ml-1" />
              </div>
            ) : (
              <>
                <div
                  className="flex cursor-pointer items-center text-lg hover:opacity-50"
                  onClick={() => setViewSources(false)}
                >
                  {fileItems.length}
                  {fileItems.length > 1 ? " Sources " : " Source "}
                  from {Object.keys(fileSummary).length}{" "}
                  {Object.keys(fileSummary).length > 1 ? "Files" : "File"}{" "}
                  <IconCaretDownFilled className="ml-1" />
                </div>

                <div className="mt-3 space-y-4">
                  {Object.values(fileSummary).map((file, index) => (
                    <div key={index}>
                      <div className="flex items-center space-x-2">
                        <div>
                          <FileIcon type={file.type} />
                        </div>

                        <div className="truncate">{file.name}</div>
                      </div>

                      {fileItems
                        .filter(fileItem => {
                          const parentFile = files.find(
                            parentFile => parentFile.id === fileItem.file_id
                          )
                          return parentFile?.id === file.id
                        })
                        .map((fileItem, index) => (
                          <div
                            key={index}
                            className="ml-8 mt-1.5 flex cursor-pointer items-center space-x-2 hover:opacity-50"
                            onClick={() => {
                              setSelectedFileItem(fileItem)
                              setShowFileItemPreview(true)
                            }}
                          >
                            <div className="text-sm font-normal">
                              <span className="mr-1 text-lg font-bold">-</span>{" "}
                              {fileItem.content.substring(0, 200)}...
                            </div>
                          </div>
                        ))}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          {message.image_paths.map((path, index) => {
            const item = chatImages.find(image => image.path === path)

            return (
              <Image
                key={index}
                className="cursor-pointer rounded hover:opacity-50"
                src={path.startsWith("data") ? path : item?.base64}
                alt="message image"
                width={300}
                height={300}
                onClick={() => {
                  setSelectedImage({
                    messageId: message.id,
                    path,
                    base64: path.startsWith("data") ? path : item?.base64 || "",
                    url: path.startsWith("data") ? "" : item?.url || "",
                    file: null
                  })

                  setShowImagePreview(true)
                }}
                loading="lazy"
              />
            )
          })}
        </div>
        {isEditing && (
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <p className="w-full text-sm text-muted-foreground">
              {t("research.load.editNotice")}
            </p>
            <Button
              size="sm"
              disabled={isGenerating || !editedMessage.trim()}
              onClick={handleSendEdit}
            >
              {t("research.load.saveSend")}
            </Button>

            <Button size="sm" variant="outline" onClick={onCancelEdit}>
              {t("research.load.cancel")}
            </Button>
          </div>
        )}
      </div>

      {showImagePreview && selectedImage && (
        <FilePreview
          type="image"
          item={selectedImage}
          isOpen={showImagePreview}
          onOpenChange={(isOpen: boolean) => {
            setShowImagePreview(isOpen)
            setSelectedImage(null)
          }}
        />
      )}

      {showFileItemPreview && selectedFileItem && (
        <FilePreview
          type="file_item"
          item={selectedFileItem}
          isOpen={showFileItemPreview}
          onOpenChange={(isOpen: boolean) => {
            setShowFileItemPreview(isOpen)
            setSelectedFileItem(null)
          }}
        />
      )}
    </div>
  )
}
