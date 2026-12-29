"use client"

import { cn } from "@/lib/utils"
import type { ResearchModuleId } from "@/lib/research-modules"
import { IconDownload } from "@tabler/icons-react"
import { FC, ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { RESEARCH_FOCUS } from "./module-page-shell"

export const HEADER_ACTION_BTN = cn(
  RESEARCH_FOCUS,
  "inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-stone-300/90 bg-white px-3 text-xs font-medium text-stone-700 shadow-sm transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/25 dark:bg-[#1a1d24] dark:text-white/90 dark:shadow-none dark:hover:border-white/35 dark:hover:bg-white/[0.12] xl:min-h-8"
)

/** Shared MD / JSON export controls — place at top-right of module headers. */
export const ModuleExportActions: FC<{
  onExportMd: () => void
  onExportJson: () => void
  disabled?: boolean
  className?: string
}> = ({ onExportMd, onExportJson, disabled, className }) => {
  const { t } = useTranslation()
  return (
    <div
      className={cn(
        "flex shrink-0 flex-wrap items-center justify-end gap-2",
        className
      )}
    >
      <button
        type="button"
        aria-label={t("research.nav.exportMd")}
        title={t("research.nav.exportMd")}
        onClick={onExportMd}
        disabled={disabled}
        className={HEADER_ACTION_BTN}
      >
        <IconDownload aria-hidden="true" size={14} stroke={1.75} />
        MD
      </button>
      <button
        type="button"
        aria-label={t("research.nav.exportJson")}
        title={t("research.nav.exportJson")}
        onClick={onExportJson}
        disabled={disabled}
        className={HEADER_ACTION_BTN}
      >
        <IconDownload aria-hidden="true" size={14} stroke={1.75} />
        JSON
      </button>
    </div>
  )
}

/**
 * Module page header: theme badge + neutral title left, actions top-right.
 */
export const ModulePageHeader: FC<{
  moduleId: ResearchModuleId
  badge: ReactNode
  title: string
  subtitle: string
  actions?: ReactNode
}> = ({ moduleId, badge, title, subtitle, actions }) => {
  return (
    <div className="flex flex-col items-start justify-between gap-2 pane-md:flex-row pane-md:gap-4">
      <div className="min-w-0 pane-md:flex-1">
        {badge}
        <h1
          id={`research-heading-${moduleId}`}
          tabIndex={-1}
          className={cn(
            RESEARCH_FOCUS,
            "rounded-sm font-serif text-[1.75rem] leading-tight tracking-tight text-stone-900 dark:text-white/95"
          )}
        >
          {title}
        </h1>
        <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-stone-600 dark:text-stone-300">
          {subtitle}
        </p>
      </div>
      {actions ? (
        <div className="flex max-w-full shrink-0 flex-wrap items-center justify-end gap-2 pt-1">
          {actions}
        </div>
      ) : null}
    </div>
  )
}
