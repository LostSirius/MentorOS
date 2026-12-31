"use client"

import { WorkspaceBar, type WorkspaceView } from "./workspace-bar"
import {
  ActiveResearchModule,
  ChatPanelVisible,
  useModuleNavigation
} from "@/context/workspace-view"
import useHotkey from "@/lib/hooks/use-hotkey"
import { cn } from "@/lib/utils"
import { useCompactViewport } from "@/lib/hooks/use-compact-viewport"
import { useParams } from "next/navigation"
import { useTranslation } from "react-i18next"
import { FC, useContext, useState } from "react"
import { useSelectFileHandler } from "../chat/chat-hooks/use-select-file-handler"
import { CopilotContext } from "@/context/copilot-context"
import { ModuleWorkspace } from "../research/module-workspace"

export const SIDEBAR_WIDTH = 300

interface DashboardProps {
  children: React.ReactNode
}

export const Dashboard: FC<DashboardProps> = ({ children }) => {
  const { t } = useTranslation()
  const { showCanvas, setShowCanvas } = useContext(CopilotContext)
  const { chatid } = useParams()
  const compact = useCompactViewport()
  const [showDesktopChat, setShowDesktopChat] = useState(true)
  const [showMobileChat, setShowMobileChat] = useState(Boolean(chatid))
  const navigation = useModuleNavigation()
  const view: WorkspaceView = compact
    ? showMobileChat
      ? "chat"
      : "research"
    : !showCanvas
      ? "chat"
      : showDesktopChat
        ? "split"
        : "research"
  const showChat = view !== "research"
  const showWorkspace = view !== "chat"

  const selectView = (next: WorkspaceView) => {
    if (compact) setShowMobileChat(next === "chat")
    else {
      setShowDesktopChat(next !== "research")
      setShowCanvas(next !== "chat")
    }
  }
  useHotkey("e", () =>
    selectView(showChat ? "research" : compact ? "chat" : "split")
  )

  const { handleSelectDeviceFile } = useSelectFileHandler()
  const [isDragging, setIsDragging] = useState(false)

  const onFileDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    const files = event.dataTransfer.files
    const file = files[0]
    if (file) handleSelectDeviceFile(file)
    setIsDragging(false)
  }

  return (
    <div
      className="workspace relative flex size-full flex-col overflow-hidden"
      data-view={view}
    >
      <WorkspaceBar
        compact={compact}
        view={view}
        selectView={selectView}
        openModule={id => {
          if (!showWorkspace) selectView(compact ? "research" : "split")
          navigation.selectModule(id)
        }}
      />

      <div className="flex min-h-0 flex-1">
        <div
          id="research-panel"
          className={cn(
            "relative z-10 min-h-0 min-w-0 flex-1 overflow-hidden",
            showWorkspace ? "flex" : "hidden"
          )}
        >
          <ModuleWorkspace {...navigation} />
        </div>

        {/* Keep both panels mounted so changing tabs preserves drafts and attachments. */}
        <div
          id="chat-panel"
          className={cn(
            "assistant-panel relative z-10 min-h-0 min-w-0 flex-col overflow-hidden",
            showChat ? "flex" : "hidden",
            view === "split" ? "assistant-split shrink-0" : "flex-1"
          )}
          onDrop={onFileDrop}
          onDragOver={e => e.preventDefault()}
          onDragEnter={() => setIsDragging(true)}
          onDragLeave={() => setIsDragging(false)}
        >
          <div className="relative flex size-full min-h-0 min-w-0 flex-1 flex-col">
            {/* Keep chat mounted — overlay only (avoids insertBefore on remount) */}
            <div
              className={
                isDragging
                  ? "absolute inset-0 z-20 flex items-center justify-center bg-white/90 text-stone-400 dark:bg-[#0a0a0f]/90"
                  : "hidden"
              }
            >
              {t("research.load.dropFile")}
            </div>
            <ActiveResearchModule.Provider value={navigation.active}>
              <ChatPanelVisible.Provider value={showChat}>
                {children}
              </ChatPanelVisible.Provider>
            </ActiveResearchModule.Provider>
          </div>
        </div>
      </div>
    </div>
  )
}
