"use client"

import { moduleAccent } from "@/lib/research-module-accents"
import { RESEARCH_MODULES, ResearchModuleId } from "@/lib/research-modules"
import { cn } from "@/lib/utils"
import {
  IconArchive,
  IconBook2,
  IconBulb,
  IconFileText,
  IconFlask,
  IconLayoutDashboard,
  IconPencil,
  IconPhoto,
  IconScale
} from "@tabler/icons-react"
import Image from "next/image"
import { FC } from "react"
import { useTranslation } from "react-i18next"
import { ProfileSettings } from "../utility/profile-settings"
import { RESEARCH_FOCUS } from "./module-page-shell"

const ICONS: Record<ResearchModuleId, typeof IconBook2> = {
  overview: IconLayoutDashboard,
  literature: IconBook2,
  idea: IconBulb,
  experiment: IconFlask,
  writing: IconFileText,
  polish: IconPencil,
  figures: IconPhoto,
  review: IconScale
}

interface ModuleNavProps {
  archiveOpen: boolean
  onToggleArchive: () => void
  active: ResearchModuleId
  onSelect: (id: ResearchModuleId) => void
}

export const ModuleNav: FC<ModuleNavProps> = ({
  active,
  onSelect,
  archiveOpen,
  onToggleArchive
}) => {
  const { t } = useTranslation()

  return (
    <>
      <nav
        aria-label={t("research.load.researchTab")}
        className="flex shrink-0 items-center gap-2 border-b px-3 py-2 xl:hidden"
      >
        <select
          value={archiveOpen ? "" : active}
          aria-label={t("research.load.module")}
          className={cn(
            RESEARCH_FOCUS,
            "h-10 min-w-0 flex-1 rounded-lg border bg-white px-2 text-sm font-medium dark:bg-stone-900"
          )}
          onChange={event => onSelect(event.target.value as ResearchModuleId)}
        >
          {archiveOpen && (
            <option value="" disabled>
              {t("research.load.module")}
            </option>
          )}
          {RESEARCH_MODULES.map(mod => (
            <option
              key={mod.id}
              value={mod.id}
              disabled={mod.status === "coming"}
            >
              {t(`research.modules.${mod.id}.label`)}
            </option>
          ))}
        </select>
        <button
          id="research-archive-toggle"
          type="button"
          className={cn(
            RESEARCH_FOCUS,
            "flex h-10 shrink-0 items-center gap-1 rounded-lg border px-3 text-xs",
            archiveOpen && "bg-teal-500/10 text-teal-700 dark:text-teal-200"
          )}
          aria-expanded={archiveOpen}
          aria-controls="research-archives"
          onClick={onToggleArchive}
          onKeyDown={event => {
            if (archiveOpen && event.key === "Escape") onToggleArchive()
          }}
        >
          <IconArchive aria-hidden="true" size={16} />
          {t("research.archive.short")}
        </button>
        <ProfileSettings variant="header" defaultTab="keys" />
      </nav>
      <nav
        aria-label={t("research.load.researchTab")}
        className="relative z-10 hidden h-full w-[88px] shrink-0 flex-col items-center gap-1 border-r border-gray-200 bg-white/80 py-3 backdrop-blur-md dark:border-white/[0.06] dark:bg-[#0c0c12]/95 xl:flex"
      >
        <button
          type="button"
          onClick={() =>
            document.getElementById(`research-heading-${active}`)?.focus()
          }
          className={cn(
            RESEARCH_FOCUS,
            "sr-only rounded-lg bg-white text-sm font-medium text-teal-800 shadow-md focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-10 focus:w-max focus:max-w-sm focus:px-3 focus:py-2 dark:bg-stone-900 dark:text-teal-200"
          )}
        >
          {t("research.nav.skipToModule", {
            module: t(`research.modules.${active}.label`),
            interpolation: { escapeValue: false }
          })}
        </button>
        <button
          type="button"
          onClick={() => onSelect("overview")}
          aria-label={`MentorOS · ${t("research.modules.overview.label")}`}
          className={cn(
            RESEARCH_FOCUS,
            "mb-3 flex w-[80px] flex-col items-center gap-1 rounded-xl px-1 py-1.5 transition-opacity hover:opacity-80"
          )}
        >
          <span className="relative flex size-12 items-center justify-center overflow-hidden">
            <Image
              src="/logo-mark.png"
              alt=""
              width={590}
              height={455}
              priority
              className="size-full object-contain object-center"
            />
          </span>
          <span className="relative h-4 w-[76px] overflow-hidden">
            <Image
              src="/logo-wordmark.png"
              alt="MentorOS"
              width={809}
              height={159}
              priority
              className="size-full object-contain object-center"
            />
          </span>
        </button>

        <div className="flex w-full flex-1 scroll-py-1 flex-col items-center gap-1 overflow-y-auto px-1.5 py-1">
          {RESEARCH_MODULES.map(mod => {
            const Icon = ICONS[mod.id]
            const isActive = active === mod.id
            const disabled = mod.status === "coming"
            const accent = moduleAccent(mod.id)
            const label = t(`research.modules.${mod.id}.label`)
            const short = t(`research.modules.${mod.id}.short`)
            const suffix =
              mod.status === "placeholder"
                ? t("research.nav.placeholder")
                : disabled
                  ? t("research.nav.coming")
                  : ""
            return (
              <button
                key={mod.id}
                type="button"
                title={`${label}${suffix}`}
                disabled={disabled}
                aria-current={isActive ? "page" : undefined}
                onClick={() => onSelect(mod.id)}
                className={cn(
                  RESEARCH_FOCUS,
                  "group relative flex w-full flex-col items-center gap-1 rounded-xl px-1 py-2.5 text-center motion-safe:transition-transform motion-safe:active:scale-[0.98]",
                  isActive
                    ? accent.primary
                    : "text-gray-600 hover:bg-gray-100 dark:text-white/65 dark:hover:bg-white/[0.06]",
                  disabled &&
                    "cursor-not-allowed opacity-40 hover:bg-transparent"
                )}
              >
                <Icon
                  aria-hidden="true"
                  size={22}
                  stroke={isActive ? 2 : 1.5}
                />
                <span className="text-xs font-medium leading-tight">
                  {short}
                </span>
                {mod.status === "placeholder" && !isActive && (
                  <span className="absolute right-1 top-1 size-1.5 rounded-full bg-amber-400" />
                )}
              </button>
            )
          })}
        </div>

        <div className="mt-auto w-full border-t border-gray-200/80 px-1.5 pt-2 dark:border-white/[0.06]">
          <ProfileSettings variant="nav" defaultTab="keys" />
        </div>
      </nav>
    </>
  )
}
