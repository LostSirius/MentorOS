import { ChatbotUIContext } from "@/context/context"
import { createFile } from "@/db/files"
import { workspaceModel } from "@/lib/models/workspace"
import { MESSAGE_IMAGE_LIMIT } from "@/db/storage/message-images"
import { useContext } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

const documentTypes = [
  "text/csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/json",
  "text/markdown",
  "application/pdf",
  "text/plain"
]

const EXT_TYPE_MAP: Record<string, string> = {
  ".csv": "csv",
  ".docx": "docx",
  ".json": "json",
  ".md": "markdown",
  ".markdown": "markdown",
  ".pdf": "pdf",
  ".txt": "plain"
}

// Native pickers may not register Markdown or may report an empty MIME
// type. Advertise the same extensions that the indexer accepts.
export const ACCEPTED_FILE_TYPES = [
  ...documentTypes,
  ...Object.keys(EXT_TYPE_MAP)
].join(",")

function isAcceptedFile(file: File): boolean {
  const dot = file.name.lastIndexOf(".")
  return (
    documentTypes.includes(file.type) ||
    (dot >= 0 &&
      Object.hasOwn(EXT_TYPE_MAP, file.name.slice(dot).toLowerCase()))
  )
}

function resolveFileType(file: File): string {
  const dotIdx = file.name.lastIndexOf(".")
  if (dotIdx !== -1) {
    const ext = file.name.toLowerCase().slice(dotIdx)
    if (EXT_TYPE_MAP[ext]) return EXT_TYPE_MAP[ext]
  }
  if (file.type.includes("wordprocessingml")) return "docx"
  if (file.type && file.type !== "application/octet-stream") {
    return file.type.split("/")[1]
  }
  return "plain"
}

export const useSelectFileHandler = () => {
  const { t } = useTranslation()
  const {
    selectedWorkspace,
    loadedChatRoute,
    loadedWorkspace,
    profile,
    chatSettings,
    models,
    availableHostedModels,
    availableLocalModels,
    availableOpenRouterModels,
    setNewMessageImages,
    setNewMessageFiles,
    setShowFilesDisplay,
    setFiles,
    setUseRetrieval
  } = useContext(ChatbotUIContext)

  const acceptsImages = workspaceModel(chatSettings?.model, [
    models,
    availableHostedModels,
    availableLocalModels,
    availableOpenRouterModels
  ])?.imageInput
  const filesToAccept = acceptsImages
    ? ACCEPTED_FILE_TYPES + ",image/*"
    : ACCEPTED_FILE_TYPES

  const handleSelectDeviceFile = async (file: File) => {
    const startingRoute = loadedChatRoute.current
    if (!file) return

    if (!profile || !selectedWorkspace || !chatSettings) {
      toast.error(t("research.ui.files.notReady"))
      return
    }
    if (file.type.startsWith("image/") && !acceptsImages) {
      toast.error(t("research.ui.files.imageUnavailable"))
      return
    }
    if (!file.type.startsWith("image/") && !isAcceptedFile(file)) {
      toast.error(t("research.ui.files.unsupported"))
      return
    }

    const image = file.type.startsWith("image/")
    if (image && file.size > MESSAGE_IMAGE_LIMIT) {
      toast.error(t("research.ui.files.imageTooLarge"))
      return
    }
    setShowFilesDisplay(true)
    if (!image) {
      setUseRetrieval(true)
      const type = resolveFileType(file)
      const loadingId = `loading-${crypto.randomUUID()}`
      setNewMessageFiles(prev => [
        ...prev,
        { id: loadingId, name: file.name, type, file }
      ])
      try {
        const saved = await createFile(
          file,
          {
            user_id: profile.user_id,
            description: "",
            file_path: "",
            name: file.name,
            size: file.size,
            tokens: 0,
            type
          },
          selectedWorkspace.id,
          chatSettings.embeddingsProvider
        )
        if (loadedWorkspace.current !== selectedWorkspace.id) return
        setFiles(prev => [...prev, saved])
        if (loadedChatRoute.current !== startingRoute) return
        setNewMessageFiles(prev =>
          prev.map(item =>
            item.id === loadingId
              ? { id: saved.id, name: saved.name, type: saved.type, file }
              : item
          )
        )
        if (!saved.tokens) toast.warning(t("research.load.indexMissing"))
      } catch (error) {
        setNewMessageFiles(prev => prev.filter(item => item.id !== loadingId))
        if (loadedChatRoute.current === startingRoute)
          toast.error(
            t("research.ui.files.uploadError", {
              reason: error instanceof Error ? error.message : String(error)
            }),
            { duration: 10000 }
          )
      }
      return
    }

    const reader = new FileReader()
    // Images
    reader.onload = function () {
      if (
        loadedChatRoute.current !== startingRoute ||
        typeof reader.result !== "string"
      )
        return
      try {
        const imageUrl = reader.result
        setNewMessageImages(prev => [
          ...prev,
          {
            messageId: `pending-${crypto.randomUUID()}`,
            path: "",
            base64: imageUrl,
            url: imageUrl,
            file
          }
        ])
      } catch (error: any) {
        toast.error(
          t("research.ui.files.uploadError", {
            reason: error?.message || String(error)
          }),
          {
            duration: 10000
          }
        )
      }
    }

    reader.onerror = () => {
      toast.error(t("research.ui.files.readError"))
    }
    reader.readAsDataURL(file)
  }

  return {
    handleSelectDeviceFile,
    filesToAccept
  }
}
