"use client"

import {
  IconLayoutColumns,
  IconLayoutDashboard,
  IconMessage
} from "@tabler/icons-react"
import Image from "next/image"
import { useTranslation } from "react-i18next"
import { ChatHelp } from "../chat/chat-help"
import { LanguageSwitcher } from "../utility/language-switcher"
import { ThemeSwitcher } from "../utility/theme-switcher"
import { ProfileSettings } from "../utility/profile-settings"
import { CommandK } from "../utility/command-k"
import type { ResearchModuleId } from "@/lib/research-modules"

export type WorkspaceView = "research" | "split" | "chat"

interface WorkspaceBarProps {
  compact: boolean
  view: WorkspaceView
  selectView: (view: WorkspaceView) => void
  openModule: (id: ResearchModuleId) => void
}

const modes = [
  { id: "research", label: "load.researchTab", icon: IconLayoutDashboard },
  { id: "split", label: "ui.split", icon: IconLayoutColumns },
  { id: "chat", label: "load.chatTab", icon: IconMessage }
] as const

export function WorkspaceBar({
  compact,
  view,
  selectView,
  openModule
}: WorkspaceBarProps) {
  const { t } = useTranslation()
  return (
    <header className="workspace-bar">
      <button
        type="button"
        onClick={() => openModule("overview")}
        title={`MentorOS · ${t("research.modules.overview.label")}`}
        aria-label={`MentorOS · ${t("research.modules.overview.label")}`}
        className="workspace-brand"
      >
        <Image src="/icon-192x192.png" width={40} height={40} alt="" priority />
        <span>
          Mentor<span>OS</span>
        </span>
      </button>
      <div
        role="group"
        className="workspace-modes"
        aria-label={t("research.ui.view")}
      >
        {modes.map(({ id, label, icon: Icon }) =>
          compact && id === "split" ? null : (
            <button
              key={id}
              type="button"
              aria-controls={
                id === "split" ? "research-panel chat-panel" : `${id}-panel`
              }
              aria-pressed={view === id}
              onClick={() => selectView(id)}
              title={t(`research.ui.mode.${id}`)}
            >
              <Icon size={17} aria-hidden="true" stroke={1.8} />
              {t(`research.${label}`)}
            </button>
          )
        )}
      </div>
      <div className="workspace-utils">
        <CommandK openModule={openModule} />
        <div className="hidden sm:flex">
          <ChatHelp />
        </div>
        <LanguageSwitcher />
        <ThemeSwitcher />
        <div className="hidden sm:flex">
          <ProfileSettings variant="nav" defaultTab="keys" />
        </div>
        <div id="mentor-pet-dock" className="hidden xl:block" />
      </div>
    </header>
  )
}
