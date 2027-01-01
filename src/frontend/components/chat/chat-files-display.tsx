import { ChatbotUIContext } from "@/context/context"
import { ChatPanelVisible } from "@/context/workspace-view"
import { readStoredFile } from "@/db/storage/files"
import { downloadBlob } from "@/lib/research-export"
import { detachChatFile } from "@/db/chat-files"
import useHotkey from "@/lib/hooks/use-hotkey"
import { ChatFile, MessageImage } from "@/types"
import {
  IconSearch,
  IconFileFilled,
  IconFileTypeCsv,
  IconFileTypeDocx,
  IconFileTypePdf,
  IconFileTypeTxt,
  IconJson,
  IconLoader2,
  IconMarkdown,
  IconX
} from "@tabler/icons-react"
import Image from "next/image"
import { useContext, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { FilePreview } from "../ui/file-preview"
import { ChatRetrievalSettings } from "./chat-retrieval-settings"

const fileIcons: Record<string, typeof IconFileFilled> = {
  pdf: IconFileTypePdf,
  md: IconMarkdown,
  markdown: IconMarkdown,
  txt: IconFileTypeTxt,
  plain: IconFileTypeTxt,
  json: IconJson,
  csv: IconFileTypeCsv,
  docx: IconFileTypeDocx
}

export function ChatFilesDisplay() {
  const { t } = useTranslation()
  const visible = useContext(ChatPanelVisible)
  const {
    files,
    selectedChat,
    loadedChatRoute,
    isGenerating,
    newMessageImages,
    setNewMessageImages,
    newMessageFiles,
    setNewMessageFiles,
    setShowFilesDisplay,
    showFilesDisplay,
    chatFiles,
    setChatFiles,
    useRetrieval,
    setUseRetrieval
  } = useContext(ChatbotUIContext)
  const [preview, setPreview] = useState<MessageImage | null>(null)
  const [detaching, setDetaching] = useState<string | null>(null)
  const documents = [
    ...newMessageFiles.filter(file => !chatFiles.some(c => c.id === file.id)),
    ...chatFiles
  ]
  const count = newMessageImages.length + documents.length
  useHotkey(
    "f",
    () => setShowFilesDisplay(previous => !previous),
    visible && count > 0
  )
  useHotkey(
    "u",
    () => setUseRetrieval(previous => !previous),
    visible && documents.length > 0
  )
  if (!count) return null

  const openFile = async (file: ChatFile) => {
    try {
      const record = files.find(f => f.id === file.id)
      if (!record) throw new Error("Missing file")
      const data = await readStoredFile(record.file_path)
      downloadBlob(file.name, data)
    } catch {
      toast.error(t("research.ui.files.fileMissing"))
    }
  }

  const removeDocument = async (id: string) => {
    const route = loadedChatRoute.current
    if (selectedChat && chatFiles.some(file => file.id === id)) {
      try {
        setDetaching(id)
        await detachChatFile(selectedChat.id, id)
        if (loadedChatRoute.current !== route) return
      } catch {
        toast.error(t("research.ui.files.detachError"))
        return
      } finally {
        setDetaching(null)
      }
    }
    setNewMessageFiles(previous => previous.filter(item => item.id !== id))
    setChatFiles(previous => previous.filter(item => item.id !== id))
  }

  return (
    <div className="chat-attachments">
      {preview && (
        <FilePreview
          type="image"
          allowAnnotation
          item={preview}
          isOpen
          onOpenChange={open => {
            if (!open) setPreview(null)
          }}
        />
      )}
      <div className="attachment-tools">
        <button
          type="button"
          aria-expanded={showFilesDisplay}
          aria-controls="chat-attachments"
          onClick={() => setShowFilesDisplay(!showFilesDisplay)}
        >
          {showFilesDisplay
            ? t("research.ui.files.hide")
            : t("research.ui.files.show", { count })}
        </button>
        {!!documents.length && (
          <>
            <button
              type="button"
              className="attachment-retrieval"
              aria-pressed={useRetrieval}
              onClick={() => setUseRetrieval(previous => !previous)}
            >
              <IconSearch aria-hidden="true" size={15} />
              {t(
                useRetrieval
                  ? "research.ui.files.retrievalOn"
                  : "research.ui.files.retrievalOff"
              )}
            </button>
            <ChatRetrievalSettings documents={documents} />
          </>
        )}
      </div>
      <ul id="chat-attachments" hidden={!showFilesDisplay}>
        {newMessageImages.map((image, index) => {
          const name = image.file?.name || String(index + 1)
          return (
            <li key={image.messageId}>
              <button
                type="button"
                onClick={() => setPreview(image)}
                aria-label={t("research.ui.files.open") + " · " + name}
              >
                <Image
                  className="size-12 rounded-lg object-cover"
                  src={image.base64}
                  alt=""
                  width={48}
                  height={48}
                />
              </button>
              <button
                type="button"
                className="attachment-remove"
                aria-label={t("research.ui.files.remove") + " · " + name}
                onClick={() =>
                  setNewMessageImages(previous =>
                    previous.filter(item => item !== image)
                  )
                }
              >
                <IconX aria-hidden="true" size={16} />
              </button>
            </li>
          )
        })}
        {documents.map(file => {
          const loading = file.id.startsWith("loading")
          const FileIcon =
            fileIcons[file.type.split("/").pop() || ""] || IconFileFilled
          return (
            <li key={file.id}>
              <button
                type="button"
                disabled={loading}
                aria-busy={loading}
                title={file.name}
                onClick={() => void openFile(file)}
              >
                {loading ? (
                  <IconLoader2
                    aria-hidden="true"
                    className="animate-spin"
                    size={20}
                  />
                ) : (
                  <FileIcon aria-hidden="true" size={20} />
                )}
                <span className="truncate">{file.name}</span>
              </button>
              {!loading && (
                <button
                  type="button"
                  className="attachment-remove"
                  aria-label={t("research.ui.files.remove") + " · " + file.name}
                  disabled={isGenerating || detaching !== null}
                  onClick={() => void removeDocument(file.id)}
                >
                  <IconX aria-hidden="true" size={16} />
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
