"use client"

import { Dashboard } from "@/components/ui/dashboard"
import { ChatbotUIContext } from "@/context/context"
import { ChatDraftContext } from "@/context/chat-draft-context"
import { getChatsByWorkspaceId } from "@/db/chats"
import { getFoldersByWorkspaceId } from "@/db/folders"
import { getAssistantImageFromStorage } from "@/db/storage/assistant-images"
import { getWorkspaceById } from "@/db/workspaces"
import { convertBlobToBase64 } from "@/lib/blob-to-b64"
import { LLMID } from "@/types"
import { useParams, useSearchParams } from "next/navigation"
import { ReactNode, useContext, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import Loading from "../loading"

interface WorkspaceLayoutProps {
  children: ReactNode
}

export default function WorkspaceLayout({ children }: WorkspaceLayoutProps) {
  const params = useParams()
  const model = useSearchParams().get("model")
  const { t } = useTranslation()
  const workspaceId = params.workspaceid as string

  const {
    setChatSettings,
    setAssistants,
    setAssistantImages,
    setChats,
    setCollections,
    setFolders,
    setFiles,
    setPresets,
    setPrompts,
    setTools,
    setModels,
    loadedWorkspace,
    loadedChatRoute,
    chatRequest,
    setSelectedTools,
    setToolInUse,
    setChatFileItems,
    setSelectedAssistant,
    setSelectedPreset,
    setSelectedWorkspace,
    setSelectedChat,
    setChatMessages,
    setIsGenerating,
    setFirstTokenReceived,
    setChatFiles,
    setChatImages,
    setNewMessageFiles,
    setNewMessageImages,
    setShowFilesDisplay
  } = useContext(ChatbotUIContext)

  const { setUserInput } = useContext(ChatDraftContext)

  const [ready, setReady] = useState(loadedWorkspace.current)
  const [failed, setFailed] = useState<string | null>(null)

  useEffect(() => {
    // Selection can change before navigation. Only a completed load is warm.
    if (loadedWorkspace.current === workspaceId) {
      setReady(workspaceId)
      setFailed(null)
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    if (loadedWorkspace.current !== null) {
      chatRequest.current?.abort()
      chatRequest.current = null
      loadedChatRoute.current = null
      setUserInput("")
      setChatMessages([])
      setSelectedChat(null)
      setSelectedAssistant(null)
      setSelectedPreset(null)
      setSelectedTools([])
      setToolInUse("none")
      setIsGenerating(false)
      setFirstTokenReceived(false)
      setChatFiles([])
      setChatImages([])
      setChatFileItems([])
      setNewMessageFiles([])
      setNewMessageImages([])
      setShowFilesDisplay(false)
      loadedWorkspace.current = null
    }
    setReady(null)
    setFailed(null)

    async function load() {
      const [data, chats, folders] = await Promise.all([
        getWorkspaceById(workspaceId),
        getChatsByWorkspaceId(workspaceId),
        getFoldersByWorkspaceId(workspaceId)
      ])
      if (signal.aborted) return
      const {
        assistants,
        collections,
        files,
        presets,
        prompts,
        tools,
        models,
        ...workspace
      } = data
      const images = await Promise.all(
        assistants.map(async assistant => {
          const path = assistant.image_path
          const url = (path && (await getAssistantImageFromStorage(path))) || ""
          let base64 = ""
          if (url) {
            try {
              const response = await fetch(url, { signal })
              if (response.ok)
                base64 = await convertBlobToBase64(await response.blob())
            } catch (error) {
              if (signal.aborted) throw error
            }
          }
          return { assistantId: assistant.id, path, base64, url }
        })
      )
      if (signal.aborted) return
      setSelectedWorkspace(workspace)
      setAssistants(assistants)
      setAssistantImages(images)
      setChats(chats)
      setCollections(collections)
      setFolders(folders)
      setFiles(files)
      setPresets(presets)
      setPrompts(prompts)
      setTools(tools)
      setModels(models)
      setChatSettings({
        model: (model || workspace.default_model || "gpt-4o") as LLMID,
        prompt:
          workspace.default_prompt ??
          "You are a friendly, helpful AI assistant.",
        temperature: workspace.default_temperature ?? 0.5,
        contextLength: workspace.default_context_length ?? 4096,
        includeProfileContext: workspace.include_profile_context ?? true,
        includeWorkspaceInstructions:
          workspace.include_workspace_instructions ?? true,
        embeddingsProvider: (workspace.embeddings_provider || "openai") as
          | "openai"
          | "local"
      })
      loadedWorkspace.current = workspaceId
      setReady(workspaceId)
    }

    void load().catch(() => {
      if (!signal.aborted) setFailed(workspaceId)
    })
    return () => controller.abort()
  }, [
    workspaceId,
    model,
    loadedWorkspace,
    loadedChatRoute,
    chatRequest,
    setUserInput,
    setChatMessages,
    setSelectedChat,
    setIsGenerating,
    setFirstTokenReceived,
    setChatFiles,
    setChatImages,
    setChatFileItems,
    setNewMessageFiles,
    setNewMessageImages,
    setShowFilesDisplay,
    setSelectedWorkspace,
    setAssistants,
    setAssistantImages,
    setChats,
    setCollections,
    setFolders,
    setFiles,
    setPresets,
    setPrompts,
    setTools,
    setModels,
    setChatSettings,
    setSelectedAssistant,
    setSelectedPreset,
    setSelectedTools,
    setToolInUse
  ])

  if (failed === workspaceId) {
    return (
      <main className="workspace-status">
        <div>
          <h1 className="mb-2 text-xl font-semibold">{t("research.ui.tryAgain")}</h1>
          <p role="alert">{t("research.load.workspace")}</p>
          <button type="button" onClick={() => window.location.reload()}>
            {t("research.load.retry")}
          </button>
        </div>
      </main>
    )
  }
  if (ready !== workspaceId) return <Loading />

  return <Dashboard>{children}</Dashboard>
}
