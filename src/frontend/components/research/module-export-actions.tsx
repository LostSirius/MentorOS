"use client"

import { cn } from "@/lib/utils"
import type { ResearchModuleId } from "@/lib/research-modules"
import { IconArrowDown, IconDownload } from "@tabler/icons-react"
import { FC, ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { RESEARCH_FOCUS } from "./module-page-shell"

export const HEADER_ACTION_BTN = cn(
  RESEARCH_FOCUS,
  "header-action inline-flex items-center gap-1.5 text-xs font-medium disabled:cursor-not-allowed"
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
        "module-exports inline-flex shrink-0 items-center",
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
 * A single heading per module, with space for status and document exports.
 */
export const ModulePageHeader: FC<{
  moduleId: ResearchModuleId
  badge: ReactNode
  title: string
  subtitle: string
  hasResults?: boolean
  actions?: ReactNode
}> = ({ moduleId, badge, title, subtitle, hasResults, actions }) => {
  const { t } = useTranslation()
  const outputId = "research-output-" + moduleId
  return (
    <div className="module-heading">
      <div className="module-heading-title">
        {badge}
        <h1
          id={`research-heading-${moduleId}`}
          tabIndex={-1}
          className={cn(RESEARCH_FOCUS, "min-w-0 rounded-sm")}
        >
          {title}
        </h1>
      </div>
      <div className="module-intro">
        <p>{subtitle}</p>
        {hasResults && (
          <button
            type="button"
            className="research-jump"
            aria-controls={outputId}
            onClick={() => {
              const output = document.getElementById(outputId)
              output?.focus({ preventScroll: true })
              output?.scrollIntoView({ block: "start" })
            }}
          >
            <IconArrowDown aria-hidden="true" size={15} />
            {t("research.ui.jump." + moduleId)}
          </button>
        )}
      </div>
      {actions ? <div className="module-heading-actions">{actions}</div> : null}
    </div>
  )
}
