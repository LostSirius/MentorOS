"use client"

import { FC, ReactNode } from "react"
import { IconArrowUp } from "@tabler/icons-react"
import { useTranslation } from "react-i18next"
import { cn } from "@/lib/utils"

/** Use a real outline so forced-color modes can also show keyboard focus. */
export const RESEARCH_FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 dark:focus-visible:outline-teal-300"

/** Shared scrolling column for the research modules. */
export const ModulePageShell: FC<{
  children: ReactNode
  className?: string
  /** Extra class on the inner max-width column */
  contentClassName?: string
}> = ({ children, className, contentClassName }) => {
  const { t } = useTranslation()
  return (
    <div
      className={cn(
        "research-page relative size-full min-h-0 scroll-py-4 overflow-y-auto",
        className
      )}
    >
      <div
        className={cn(
          "research-content relative mx-auto w-full max-w-6xl [container-type:inline-size] [overflow-wrap:anywhere]",
          contentClassName
        )}
      >
        {children}
        <button
          type="button"
          className="research-jump research-back"
          onClick={event => {
            const page = event.currentTarget.closest(".research-page")
            page?.querySelector("h1")?.focus({ preventScroll: true })
            page?.scrollTo({ top: 0 })
          }}
        >
          <IconArrowUp aria-hidden="true" size={15} />
          {t("research.ui.backToStart")}
        </button>
      </div>
    </div>
  )
}
