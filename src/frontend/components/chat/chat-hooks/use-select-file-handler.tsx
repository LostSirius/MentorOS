import { ChatbotUIContext } from "@/context/context"
import { createDocXFile, createFile } from "@/db/files"
import { LLM_LIST } from "@/lib/models/llm/llm-list"
import mammoth from "mammoth"
import { useContext } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

export const ACCEPTED_FILE_TYPES = [
  "text/csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/json",
  "text/markdown",
  "application/pdf",
  "text/plain"
].join(",")

const ACCEPTED_EXTENSIONS = [
  ".csv",
  ".docx",
  ".json",
  ".md",
  ".markdown",
  ".pdf",
  ".txt"
]

function isAcceptedFile(file: File): boolean {
  if (file.type && ACCEPTED_FILE_TYPES.split(",").includes(file.type)) {
    return true
  }
  const ext = file.name.toLowerCase().slice(file.name.lastIndexOf("."))
  return ACCEPTED_EXTENSIONS.includes(ext)
}

const EXT_TYPE_MAP: Record<string, string> = {
  ".csv": "csv",
  ".docx": "vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".json": "json",
  ".md": "markdown",
  ".markdown": "markdown",
  ".pdf": "pdf",
  ".txt": "plain"
}

function resolveFileType(file: File): string {
  const dotIdx = file.name.lastIndexOf(".")
  if (dotIdx !== -1) {
    const ext = file.name.toLowerCase().slice(dotIdx)
    if (EXT_TYPE_MAP[ext]) return EXT_TYPE_MAP[ext]
  }
  if (file.type && file.type !== "application/octet-stream") {
    return file.type.split("/")[1]
  }
  return "plain"
}

function isPdfFile(file: File, simplifiedFileType: string): boolean {
  return (
    simplifiedFileType === "pdf" ||
    file.type.includes("pdf") ||
    file.name.toLowerCase().endsWith(".pdf")
  )
}

function isDocxFile(file: File, simplifiedFileType: string): boolean {
  return (
    simplifiedFileType.includes(
      "vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) ||
    simplifiedFileType.includes("docx") ||
    file.type.includes(
      "vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) ||
    file.type.includes("docx") ||
    file.name.toLowerCase().endsWith(".docx")
  )
}

export const useSelectFileHandler = () => {
  const { t } = useTranslation()
  const {
    selectedWorkspace,
    loadedChatRoute,
    loadedWorkspace,
    profile,
    chatSettings,
    setNewMessageImages,
    setNewMessageFiles,
    setShowFilesDisplay,
    setFiles,
    setUseRetrieval
  } = useContext(ChatbotUIContext)

  const acceptsImages = LLM_LIST.find(
    llm => llm.modelId === chatSettings?.model
  )?.imageInput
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
    if (!file.type.startsWith("image/") && !isAcceptedFile(file)) {
      toast.error(t("research.ui.files.unsupported"))
      return
    }

    setShowFilesDisplay(true)
    setUseRetrieval(true)

    let simplifiedFileType = resolveFileType(file)
    const reader = new FileReader()

    if (file.type.startsWith("image/")) {
      reader.readAsDataURL(file)
    } else {
      if (simplifiedFileType.includes("vnd.adobe.pdf")) {
        simplifiedFileType = "pdf"
      } else if (isDocxFile(file, simplifiedFileType)) {
        simplifiedFileType = "docx"
      }

      const loadingId = `loading-${crypto.randomUUID()}`

      setNewMessageFiles(prev => [
        ...prev,
        {
          id: loadingId,
          name: file.name,
          type: simplifiedFileType,
          file: file
        }
      ])

      if (isDocxFile(file, simplifiedFileType)) {
        try {
          const arrayBuffer = await file.arrayBuffer()
          const result = await mammoth.extractRawText({
            arrayBuffer
          })

          const createdFile = await createDocXFile(
            result.value,
            file,
            {
              user_id: profile.user_id,
              description: "",
              file_path: "",
              name: file.name,
              size: file.size,
              tokens: 0,
              type: simplifiedFileType
            },
            selectedWorkspace.id,
            chatSettings.embeddingsProvider
          )

          if (loadedWorkspace.current !== selectedWorkspace.id) return
          setFiles(prev => [...prev, createdFile])

          setNewMessageFiles(prev =>
            prev.map(item =>
              item.id === loadingId
                ? {
                    id: createdFile.id,
                    name: createdFile.name,
                    type: createdFile.type,
                    file: file
                  }
                : item
            )
          )
        } catch (error: any) {
          toast.error(
            t("research.ui.files.uploadError", {
              reason: error?.message || String(error)
            }),
            {
              duration: 10000
            }
          )
          setNewMessageFiles(prev => {
            const next = prev.filter(f => f.id !== loadingId)
            if (next.length === 0) setShowFilesDisplay(false)
            return next
          })
        }
        return
      }

      if (isPdfFile(file, simplifiedFileType)) {
        reader.readAsArrayBuffer(file)
      } else {
        reader.readAsText(file)
      }

      reader.onload = async function () {
        try {
          const createdFile = await createFile(
            file,
            {
              user_id: profile.user_id,
              description: "",
              file_path: "",
              name: file.name,
              size: file.size,
              tokens: 0,
              type: simplifiedFileType
            },
            selectedWorkspace.id,
            chatSettings.embeddingsProvider
          )

          if (loadedWorkspace.current !== selectedWorkspace.id) return
          setFiles(prev => [...prev, createdFile])

          setNewMessageFiles(prev =>
            prev.map(item =>
              item.id === loadingId
                ? {
                    id: createdFile.id,
                    name: createdFile.name,
                    type: createdFile.type,
                    file: file
                  }
                : item
            )
          )
        } catch (error: any) {
          toast.error(
            t("research.ui.files.uploadError", {
              reason: error?.message || String(error)
            }),
            {
              duration: 10000
            }
          )
          setNewMessageFiles(prev => prev.filter(f => f.id !== loadingId))
        }
      }

      reader.onerror = () => {
        toast.error(t("research.ui.files.readError"))
        setNewMessageFiles(prev => prev.filter(f => f.id !== loadingId))
      }
      return
    }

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
  }

  return {
    handleSelectDeviceFile,
    filesToAccept
  }
}
