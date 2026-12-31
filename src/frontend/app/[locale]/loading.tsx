"use client"

import { IconLoader2 } from "@tabler/icons-react"
import { useTranslation } from "react-i18next"

export default function Loading() {
  const { t } = useTranslation()
  return (
    <div className="workspace-status" role="status">
      <div>
        <IconLoader2
          aria-hidden="true"
          className="mx-auto mb-3 size-7 motion-safe:animate-spin"
        />
        {t("research.ui.opening")}
      </div>
    </div>
  )
}
