import { IncompleteReplyError, throwIfAborted } from "@/lib/consume-stream"
import { ChatbotUIContext } from "@/context/context"
import { ChatDraftContext } from "@/context/chat-draft-context"
import { CopilotContext, CanvasMode } from "@/context/copilot-context"
import { getAssistantCollectionsByAssistantId } from "@/db/assistant-collections"
import { getAssistantFilesByAssistantId } from "@/db/assistant-files"
import { getAssistantToolsByAssistantId } from "@/db/assistant-tools"
import { getCollectionFilesByCollectionId } from "@/db/collection-files"
import { ChatChangedError } from "@/db/messages"
import {
  buildFinalMessages,
  ChatImageError,
  ContextLengthError
} from "@/lib/build-prompt"
import { emitPetEvent } from "@/lib/desktop-pet/events"
import { Tables } from "@/supabase/types"
import { ChatMessage, ChatPayload, LLMID } from "@/types"
import { useRouter } from "next/navigation"
import { useCallback, useContext, useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { workspaceModel } from "@/lib/models/workspace"
import {
  createTempMessages,
  saveChatTurn,
  handleHostedChat,
  handleLocalChat,
  handleRetrieval,
  processResponse,
  validateChatSettings
} from "../chat-helpers"

export const useChatHandler = () => {
  const router = useRouter()
  const { t, i18n } = useTranslation()
  const chatPath = (id: string) =>
    (i18n.language === "zh" ? "/zh/" : "/") + id + "/chat"

  const {
    chatFiles,
    setNewMessageImages,
    profile,
    setIsGenerating,
    setChatMessages,
    setFirstTokenReceived,
    selectedChat,
    selectedWorkspace,
    setSelectedChat,
    setChats,
    setSelectedTools,
    availableHostedModels,
    availableLocalModels,
    availableOpenRouterModels,
    waitForModel,
    chatRequest,
    loadedChatRoute,
    chatSettings,
    newMessageImages,
    selectedAssistant,
    chatMessages,
    chatImages,
    setChatImages,
    setChatFiles,
    setNewMessageFiles,
    setShowFilesDisplay,
    newMessageFiles,
    chatFileItems,
    setChatFileItems,
    setToolInUse,
    useRetrieval,
    sourceCount,
    selectedTools,
    selectedPreset,
    setChatSettings,
    models
  } = useContext(ChatbotUIContext)

  const {
    setUserInput,
    setIsPromptPickerOpen,
    setIsFilePickerOpen,
    isPromptPickerOpen,
    isFilePickerOpen,
    isToolPickerOpen
  } = useContext(ChatDraftContext)

  const {
    setAgentSystemPrompt,
    setCanvasMode,
    setCurrentIdea,
    agentReady,
    apiKey,
    uploadedFileContent,
    uploadedFileName
  } = useContext(CopilotContext)

  const chatInputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (
      !isPromptPickerOpen &&
      !isFilePickerOpen &&
      !isToolPickerOpen &&
      document.activeElement === document.body &&
      !window.matchMedia?.("(pointer: coarse)").matches
    ) {
      chatInputRef.current?.focus()
    }
  }, [isPromptPickerOpen, isFilePickerOpen, isToolPickerOpen])

  const handleNewChat = async () => {
    if (!selectedWorkspace) return

    chatRequest.current?.abort()
    chatRequest.current = null
    const startingRoute = loadedChatRoute.current
    setUserInput("")
    setChatMessages([])
    setSelectedChat(null)
    setChatFileItems([])

    setIsGenerating(false)
    setFirstTokenReceived(false)

    setChatFiles([])
    setChatImages([])
    setNewMessageFiles([])
    setNewMessageImages([])
    setShowFilesDisplay(false)
    setIsPromptPickerOpen(false)
    setIsFilePickerOpen(false)

    setSelectedTools([])
    setToolInUse("none")

    if (selectedAssistant) {
      setChatSettings({
        model: selectedAssistant.model as LLMID,
        prompt: selectedAssistant.prompt,
        temperature: selectedAssistant.temperature,
        contextLength: selectedAssistant.context_length,
        includeProfileContext: selectedAssistant.include_profile_context,
        includeWorkspaceInstructions:
          selectedAssistant.include_workspace_instructions,
        embeddingsProvider: selectedAssistant.embeddings_provider as
          | "openai"
          | "local"
      })

      let allFiles = []

      const assistantFiles = (
        await getAssistantFilesByAssistantId(selectedAssistant.id)
      ).files
      allFiles = [...assistantFiles]
      const assistantCollections = (
        await getAssistantCollectionsByAssistantId(selectedAssistant.id)
      ).collections
      for (const collection of assistantCollections) {
        const collectionFiles = (
          await getCollectionFilesByCollectionId(collection.id)
        ).files
        allFiles = [...allFiles, ...collectionFiles]
      }
      const assistantTools = (
        await getAssistantToolsByAssistantId(selectedAssistant.id)
      ).tools

      if (loadedChatRoute.current !== startingRoute || chatRequest.current)
        return
      setSelectedTools(assistantTools)
      setChatFiles(
        allFiles.map(file => ({
          id: file.id,
          name: file.name,
          type: file.type,
          file: null
        }))
      )

      if (allFiles.length > 0) setShowFilesDisplay(true)
    } else if (selectedPreset) {
      setChatSettings({
        model: selectedPreset.model as LLMID,
        prompt: selectedPreset.prompt,
        temperature: selectedPreset.temperature,
        contextLength: selectedPreset.context_length,
        includeProfileContext: selectedPreset.include_profile_context,
        includeWorkspaceInstructions:
          selectedPreset.include_workspace_instructions,
        embeddingsProvider: selectedPreset.embeddings_provider as
          | "openai"
          | "local"
      })
    }

    loadedChatRoute.current = selectedWorkspace.id + "/"
    return router.push(chatPath(selectedWorkspace.id))
  }

  const handleFocusChatInput = useCallback(() => {
    chatInputRef.current?.focus()
  }, [])

  const handleStopMessage = () => {
    if (chatRequest.current) {
      chatRequest.current.abort()
      emitPetEvent({ type: "chat-cancelled" })
    }
  }

  const handleSendMessage = async (
    messageContent: string,
    history: ChatMessage[],
    isRegeneration: boolean,
    editIndex?: number
  ) => {
    if (chatRequest.current || !messageContent.trim()) return
    const appending = !isRegeneration && editIndex === undefined
    const chatMessages =
      editIndex === undefined ? history : history.slice(0, editIndex)
    const pendingFiles = appending ? newMessageFiles : []
    const pendingImages = appending ? newMessageImages : []
    if (pendingFiles.some(file => file.id.startsWith("loading-"))) {
      toast.error(t("research.load.waitForFiles"))
      return
    }
    const newAbortController = new AbortController()
    const { signal } = newAbortController
    chatRequest.current = newAbortController
    try {
      if (appending) setUserInput("")
      setIsGenerating(true)
      setIsPromptPickerOpen(false)
      setIsFilePickerOpen(false)
      if (appending) setNewMessageImages([])

      let modelData = workspaceModel(chatSettings?.model, [
        models,
        availableHostedModels,
        availableLocalModels,
        availableOpenRouterModels
      ])
      if (!modelData && chatSettings?.model) {
        modelData = await waitForModel(chatSettings.model, signal)
        throwIfAborted(signal)
      }
      if (!modelData) throw new Error(t("research.load.missingModel"))

      validateChatSettings(
        chatSettings,
        modelData,
        profile,
        selectedWorkspace,
        messageContent
      )

      const b64Images =
        editIndex === undefined
          ? pendingImages.map(image => image.base64)
          : (history[editIndex].message.image_paths ?? [])
      if (b64Images.length && !modelData?.imageInput) throw new ChatImageError()

      let retrievedFileItems: Tables<"file_items">[] = []

      if ((pendingFiles.length > 0 || chatFiles.length > 0) && useRetrieval) {
        setToolInUse("retrieval")

        retrievedFileItems = await handleRetrieval(
          messageContent,
          pendingFiles,
          chatFiles,
          chatSettings!.embeddingsProvider,
          sourceCount,
          signal,
          status =>
            status === 422
              ? t("research.load.indexMissing")
              : t("research.load.retrievalError")
        )
        throwIfAborted(signal)
      }

      const { tempUserChatMessage, tempAssistantChatMessage } =
        createTempMessages(
          messageContent,
          chatMessages,
          chatSettings!,
          b64Images,
          isRegeneration,
          setChatMessages,
          selectedAssistant
        )

      // --- Silently detect & inject skill procedure (no UI chrome) ---
      setCurrentIdea(messageContent)
      let agentSkillPrompt: string | undefined
      if (agentReady) {
        try {
          const { detectAndResolveSkill } = await import("@/lib/skill-resolver")
          const detectMessages = (
            isRegeneration
              ? chatMessages.slice(0, -1)
              : [...chatMessages, tempUserChatMessage]
          ).map(cm => ({
            role: cm.message.role,
            content: cm.message.content
          }))

          const detected = await detectAndResolveSkill(detectMessages, apiKey)
          throwIfAborted(signal)
          agentSkillPrompt = detected.systemPrompt || undefined
          if (detected.systemPrompt) {
            setAgentSystemPrompt(detected.systemPrompt)
          }

          if (detected.skillId && detected.canvasMode) {
            const mode = detected.canvasMode
            if (
              [
                "evaluator",
                "drafting",
                "knowledge-graph",
                "brainstorm",
                "literature-review"
              ].includes(mode)
            ) {
              setCanvasMode(mode as CanvasMode)
            }
          }
        } catch {
          // Backend offline — continue without skill injection
        }
      }

      throwIfAborted(signal)
      let workspaceInstr = selectedWorkspace!.instructions || ""
      if (uploadedFileContent) {
        const fileCtx = `\n\n--- Uploaded Document: ${uploadedFileName} ---\n${uploadedFileContent.slice(0, 12000)}\n--- End of Document ---`
        workspaceInstr = workspaceInstr + fileCtx
      }

      const activeFiles = new Set(
        [...pendingFiles, ...chatFiles].map(file => file.id)
      )
      const payload: ChatPayload = {
        chatSettings: chatSettings!,
        workspaceInstructions: workspaceInstr,
        chatMessages: isRegeneration
          ? chatMessages.slice(0, -1)
          : [...chatMessages, tempUserChatMessage],
        assistant: selectedChat?.assistant_id ? selectedAssistant : null,
        messageFileItems: retrievedFileItems,
        // Keep prior citations visible, but don't reattach their source text
        // after a user disables retrieval or detaches a document.
        chatFileItems: useRetrieval
          ? chatFileItems.filter(item => activeFiles.has(item.file_id))
          : [],
        skillSystemPrompt: agentSkillPrompt,
        apiKey: apiKey || undefined
      }

      let generatedText = ""

      if (selectedTools.length > 0) {
        setToolInUse("Tools")

        const formattedMessages = await buildFinalMessages(
          payload,
          profile!,
          chatImages
        )

        const response = await fetch("/api/chat/tools", {
          signal,
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            chatSettings: payload.chatSettings,
            messages: formattedMessages,
            selectedTools
          })
        })

        throwIfAborted(signal)
        setToolInUse("none")

        generatedText = await processResponse(
          response,
          tempAssistantChatMessage,
          true,
          newAbortController,
          setFirstTokenReceived,
          setChatMessages,
          setToolInUse
        )
      } else {
        if (modelData!.provider === "ollama") {
          generatedText = await handleLocalChat(
            payload,
            profile!,
            chatSettings!,
            tempAssistantChatMessage,
            newAbortController,
            setFirstTokenReceived,
            setChatMessages,
            setToolInUse
          )
        } else {
          generatedText = await handleHostedChat(
            payload,
            profile!,
            modelData!,
            tempAssistantChatMessage,
            newAbortController,
            chatImages,
            setFirstTokenReceived,
            setChatMessages,
            setToolInUse
          )
        }
      }

      throwIfAborted(signal)
      const saved = await saveChatTurn({
        chat: selectedChat,
        workspace: selectedWorkspace!,
        settings: chatSettings!,
        history,
        editIndex,
        regenerate: isRegeneration,
        prompt: messageContent,
        reply: generatedText,
        images: pendingImages,
        files: pendingFiles,
        sources: retrievedFileItems,
        assistant: selectedAssistant,
        signal
      })
      if (chatRequest.current !== newAbortController) return
      setSelectedChat(saved.chat)
      setChats(prev => [
        saved.chat,
        ...prev.filter(chat => chat.id !== saved.chat.id)
      ])
      setChatMessages(saved.messages)
      const ids = new Set(saved.messages.map(entry => entry.message.id))
      const sourceIds = new Set(
        saved.messages.flatMap(entry => entry.fileItems)
      )
      setChatImages(prev => [
        ...prev.filter(image => ids.has(image.messageId)),
        ...saved.savedImages
      ])
      setChatFileItems(prev =>
        Array.from(
          new Map(
            [...prev, ...retrievedFileItems]
              .filter(item => sourceIds.has(item.id))
              .map(item => [item.id, item])
          ).values()
        )
      )
      if (pendingFiles.length) {
        const sent = new Set(pendingFiles.map(file => file.id))
        setChatFiles(prev =>
          Array.from(
            new Map(
              [...prev, ...pendingFiles].map(file => [file.id, file])
            ).values()
          )
        )
        setNewMessageFiles(prev => prev.filter(file => !sent.has(file.id)))
      }
      if (!selectedChat) {
        loadedChatRoute.current = selectedWorkspace!.id + "/" + saved.chat.id
        router.replace(chatPath(selectedWorkspace!.id) + "/" + saved.chat.id)
      }
      return true
    } catch (error) {
      if (chatRequest.current !== newAbortController) return
      setChatMessages(history)
      if (appending) {
        setUserInput(draft =>
          draft && draft !== messageContent
            ? messageContent + "\n" + draft
            : messageContent
        )
        setNewMessageImages(images => [...pendingImages, ...images])
      }
      if (!signal.aborted) {
        const message =
          error instanceof ChatChangedError
            ? t("research.load.chatChanged")
            : error instanceof ChatImageError
              ? t("research.ui.files.imageUnavailable")
              : error instanceof ContextLengthError
                ? t("research.load.contextFull")
                : error instanceof IncompleteReplyError
                  ? t("research.load.incompleteReply")
                  : error instanceof Error
                    ? error.message
                    : t("research.load.sendError")
        toast.error(message)
        emitPetEvent({ type: "chat-error", message })
      }
    } finally {
      if (chatRequest.current === newAbortController) {
        chatRequest.current = null
        setIsGenerating(false)
        setFirstTokenReceived(false)
        setToolInUse("none")
      }
    }
  }

  const handleSendEdit = async (
    editedContent: string,
    sequenceNumber: number
  ) => {
    if (!selectedChat || chatRequest.current) return
    const index = chatMessages.findIndex(
      ({ message }) =>
        message.sequence_number === sequenceNumber && message.role === "user"
    )
    if (index !== -1)
      return handleSendMessage(editedContent, chatMessages, false, index)
  }

  return {
    chatInputRef,
    prompt,
    handleNewChat,
    handleSendMessage,
    handleFocusChatInput,
    handleStopMessage,
    handleSendEdit
  }
}
