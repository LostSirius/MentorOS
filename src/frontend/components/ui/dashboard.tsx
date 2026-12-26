"use client"

import { Button } from "@/components/ui/button"
import useHotkey from "@/lib/hooks/use-hotkey"
import { cn } from "@/lib/utils"
import { IconMessage, IconLayoutDashboard } from "@tabler/icons-react"
import { useCompactViewport } from "@/lib/hooks/use-compact-viewport"
import { useParams } from "next/navigation"
import { useTranslation } from "react-i18next"
import { FC, useContext, useState } from "react"
import { useSelectFileHandler } from "../chat/chat-hooks/use-select-file-handler"
import { CommandK } from "../utility/command-k"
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
  const showChat = compact ? showMobileChat : showDesktopChat
  const showWorkspace = compact ? !showMobileChat : showCanvas

  const toggleChat = () => {
    if (compact) setShowMobileChat(v => !v)
    else {
      setShowDesktopChat(v => !v)
      setShowCanvas(true)
    }
  }
  useHotkey("e", toggleChat)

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
    <div className="relative flex size-full flex-col overflow-hidden bg-stone-50 dark:bg-[#0a0a0f] xl:flex-row">
      <CommandK />

      <header className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2 xl:hidden">
        <span className="text-sm font-semibold tracking-tight">MentorOS</span>
        <div className="flex gap-1 rounded-xl bg-stone-100 p-1 dark:bg-white/5">
          {[
            {
              chat: false,
              label: t("research.load.researchTab"),
              icon: IconLayoutDashboard
            },
            { chat: true, label: t("research.load.chatTab"), icon: IconMessage }
          ].map(({ chat, label, icon: Icon }) => (
            <button
              key={label}
              type="button"
              aria-pressed={showMobileChat === chat}
              aria-controls={chat ? "chat-panel" : "research-panel"}
              onClick={() => setShowMobileChat(chat)}
              className={cn(
                "flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium",
                showMobileChat === chat &&
                  "bg-white text-teal-800 shadow-sm dark:bg-teal-400/15 dark:text-teal-200"
              )}
            >
              <Icon size={16} /> {label}
            </button>
          ))}
        </div>
      </header>

      <div
        id="research-panel"
        className={cn(
          "relative z-10 min-h-0 min-w-0 flex-1 overflow-hidden",
          showWorkspace ? "flex" : "hidden"
        )}
      >
        <ModuleWorkspace />
      </div>

      {/* Keep both panels mounted so changing tabs preserves drafts and attachments. */}
      <div
        id="chat-panel"
        className={cn(
          "relative z-10 min-h-0 flex-col overflow-hidden bg-white dark:bg-[#0e1014] xl:h-full xl:border-l xl:border-stone-200 xl:dark:border-white/[0.06]",
          showChat ? "flex" : "hidden",
          showWorkspace && !compact ? "w-[420px] shrink-0" : "flex-1"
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
          {children}
        </div>
      </div>

      {/* Toggle chat — sit left of the chat panel when open so it never covers the input */}
      <Button
        className={cn(
          "absolute bottom-4 z-30 hidden size-10 rounded-full border border-stone-200 bg-white text-stone-600 shadow-sm dark:border-white/10 dark:bg-[#14141a] dark:text-white/70 xl:inline-flex"
        )}
        style={{
          right: showChat && showCanvas ? "436px" : "1rem"
        }}
        variant="ghost"
        size="icon"
        aria-controls="chat-panel"
        aria-expanded={showChat}
        title={
          showChat ? t("research.load.hideChat") : t("research.load.openChat")
        }
        aria-label={
          showChat ? t("research.load.hideChat") : t("research.load.openChat")
        }
        onClick={toggleChat}
      >
        <IconMessage size={18} />
      </Button>
    </div>
  )
}
