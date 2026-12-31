"use client"

import { IconAlertTriangle } from "@tabler/icons-react"
import { useTranslation } from "react-i18next"

export default function Error({
  error,
  reset
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const { t } = useTranslation()
  return (
    <main className="workspace-status">
      <div>
        <IconAlertTriangle aria-hidden="true" className="mx-auto mb-3 size-8" />
        <h1 role="alert" className="mb-2 text-xl font-semibold">
          {t("research.ui.tryAgain")}
        </h1>
        <p>{t("research.ui.failureTip")}</p>
        {(error.message || error.digest) && (
          <details>
            <summary className="cursor-pointer">
              {t("research.ui.details")}
            </summary>
            <p>{error.message}</p>
            {error.digest && <code>{error.digest}</code>}
          </details>
        )}
        <button type="button" onClick={reset}>
          {t("research.load.retry")}
        </button>
      </div>
    </main>
  )
}
