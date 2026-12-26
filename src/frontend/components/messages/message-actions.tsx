import { ChatbotUIContext } from "@/context/context"
import { IconCheck, IconCopy, IconEdit, IconRepeat } from "@tabler/icons-react"
import { FC, useContext, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

export const MESSAGE_ICON_SIZE = 18

interface MessageActionsProps {
  isAssistant: boolean
  isLast: boolean
  isEditing: boolean
  onCopy: () => Promise<boolean>
  onEdit: () => void
  onRegenerate: () => void
}

export const MessageActions: FC<MessageActionsProps> = ({
  isAssistant,
  isLast,
  isEditing,
  onCopy,
  onEdit,
  onRegenerate
}) => {
  const { isGenerating } = useContext(ChatbotUIContext)

  const [showCheckmark, setShowCheckmark] = useState(false)

  const { t } = useTranslation()
  useEffect(() => {
    if (!showCheckmark) return
    const timer = setTimeout(() => setShowCheckmark(false), 2000)
    return () => clearTimeout(timer)
  }, [showCheckmark])

  if (isEditing || (isLast && isGenerating)) return null
  const copyLabel = t(
    showCheckmark ? "research.load.copied" : "research.load.copyMessage"
  )
  const style =
    "rounded-md p-2 hover:bg-black/5 focus-visible:ring-2 dark:hover:bg-white/10"
  return (
    <div className="flex items-center text-muted-foreground">
      {!isAssistant && !isGenerating && (
        <button
          type="button"
          className={style}
          onClick={onEdit}
          aria-label={t("research.load.editMessage")}
          title={t("research.load.editMessage")}
        >
          <IconEdit size={MESSAGE_ICON_SIZE} />
        </button>
      )}
      <button
        type="button"
        className={style}
        aria-label={copyLabel}
        title={copyLabel}
        onClick={async () => {
          if (await onCopy()) setShowCheckmark(true)
          else toast.error(t("research.load.copyError"))
        }}
      >
        {showCheckmark ? (
          <IconCheck size={MESSAGE_ICON_SIZE} />
        ) : (
          <IconCopy size={MESSAGE_ICON_SIZE} />
        )}
      </button>
      {isLast && isAssistant && (
        <button
          type="button"
          className={style}
          onClick={onRegenerate}
          aria-label={t("research.load.regenerate")}
          title={t("research.load.regenerate")}
        >
          <IconRepeat size={MESSAGE_ICON_SIZE} />
        </button>
      )}
    </div>
  )
}
