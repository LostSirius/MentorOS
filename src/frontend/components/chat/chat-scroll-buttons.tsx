import {
  IconCircleArrowDownFilled,
  IconCircleArrowUpFilled
} from "@tabler/icons-react"
import { FC } from "react"
import { useTranslation } from "react-i18next"

interface ChatScrollButtonsProps {
  isAtTop: boolean
  isAtBottom: boolean
  isOverflowing: boolean
  scrollToTop: () => void
  scrollToBottom: () => void
}

export const ChatScrollButtons: FC<ChatScrollButtonsProps> = ({
  isAtTop,
  isAtBottom,
  isOverflowing,
  scrollToTop,
  scrollToBottom
}) => {
  const { t } = useTranslation()
  return (
    <>
      {!isAtTop && isOverflowing && (
        <button
          type="button"
          aria-label={t("research.load.toTop")}
          className="rounded-full bg-white/80 text-stone-600 shadow-sm hover:text-teal-600 dark:bg-stone-900/80 dark:text-stone-300"
          onClick={scrollToTop}
        >
          <IconCircleArrowUpFilled size={26} />
        </button>
      )}

      {!isAtBottom && isOverflowing && (
        <button
          type="button"
          aria-label={t("research.load.toBottom")}
          className="rounded-full bg-white/80 text-stone-600 shadow-sm hover:text-teal-600 dark:bg-stone-900/80 dark:text-stone-300"
          onClick={scrollToBottom}
        >
          <IconCircleArrowDownFilled size={26} />
        </button>
      )}
    </>
  )
}
