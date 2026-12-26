import Loading from "@/app/[locale]/loading"
import { useChatHandler } from "@/components/chat/chat-hooks/use-chat-handler"
import { CopilotContext } from "@/context/copilot-context"
import { ChatbotUIContext } from "@/context/context"
import useHotkey from "@/lib/hooks/use-hotkey"
import {
  IconLayoutSidebarRight,
  IconLayoutSidebarRightCollapse
} from "@tabler/icons-react"
import { useParams } from "next/navigation"
import { FC, useContext } from "react"
import { useTranslation } from "react-i18next"
import { useChatSession } from "./chat-hooks/use-chat-session"
import { LanguageSwitcher } from "../utility/language-switcher"
import { ProfileSettings } from "../utility/profile-settings"
import { ChatHelp } from "./chat-help"
import { useScroll } from "./chat-hooks/use-scroll"
import { ChatInput } from "./chat-input"
import { ChatMessages } from "./chat-messages"
import { ChatScrollButtons } from "./chat-scroll-buttons"
import { ChatSecondaryButtons } from "./chat-secondary-buttons"
import { ChatSettings } from "./chat-settings"

interface ChatUIProps {}

export const ChatUI: FC<ChatUIProps> = ({}) => {
  useHotkey("o", () => handleNewChat())

  const params = useParams()
  const { showCanvas, setShowCanvas } = useContext(CopilotContext)

  const { selectedChat } = useContext(ChatbotUIContext)
  const { handleNewChat } = useChatHandler()
  const { t } = useTranslation()
  const { loading, failed, retry } = useChatSession(
    params.workspaceid as string,
    params.chatid as string | undefined
  )

  const {
    viewport,
    content,
    handleScroll,
    scrollToBottom,
    isAtTop,
    isAtBottom,
    isOverflowing,
    scrollToTop
  } = useScroll(!loading && !failed)

  if (failed) {
    return (
      <div
        role="alert"
        className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm"
      >
        <p>{t("research.load.chat")}</p>
        <button
          type="button"
          className="rounded-md border px-3 py-2"
          onClick={retry}
        >
          {t("research.load.retry")}
        </button>
        <button type="button" className="underline" onClick={handleNewChat}>
          {t("research.load.newChat")}
        </button>
      </div>
    )
  }

  if (loading) {
    return <Loading />
  }

  return (
    <div className="relative flex h-full flex-col items-center bg-transparent">
      <div className="flex min-h-[50px] w-full shrink-0 flex-wrap items-center gap-1 border-b border-gray-200 bg-gray-50/80 px-2 py-1 font-bold backdrop-blur-sm dark:border-white/[0.06] dark:bg-white/[0.02]">
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <div className="size-2 shrink-0 rounded-full bg-emerald-500/60" />
          <div
            className="truncate text-sm text-gray-700 dark:text-white/70"
            title={selectedChat?.name || "Agent Chat"}
          >
            {selectedChat?.name || "Agent Chat"}
          </div>
        </div>

        <div className="flex items-center gap-1">
          <div className="flex shrink-0 items-center gap-1">
            <ChatScrollButtons
              isAtTop={isAtTop}
              isAtBottom={isAtBottom}
              isOverflowing={isOverflowing}
              scrollToTop={scrollToTop}
              scrollToBottom={scrollToBottom}
            />
          </div>
          <ProfileSettings variant="header" defaultTab="keys" />
          <LanguageSwitcher />
          <ChatSettings />
          <ChatSecondaryButtons />
          <button
            type="button"
            title={t(
              showCanvas
                ? "research.load.expandChat"
                : "research.load.restoreSplit"
            )}
            aria-label={t(
              showCanvas
                ? "research.load.expandChat"
                : "research.load.restoreSplit"
            )}
            className="hidden rounded-md p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 dark:text-white/30 dark:hover:bg-white/5 dark:hover:text-white/60 xl:inline-flex"
            onClick={() => setShowCanvas(prev => !prev)}
          >
            {showCanvas ? (
              <IconLayoutSidebarRightCollapse size={18} />
            ) : (
              <IconLayoutSidebarRight size={18} />
            )}
          </button>
        </div>
      </div>

      <div
        ref={viewport}
        className="min-h-0 w-full min-w-0 flex-1 overflow-auto overscroll-contain"
        onScroll={handleScroll}
      >
        <div ref={content}>
          <ChatMessages />
        </div>
      </div>

      <div className="relative w-full shrink-0 items-end border-t border-gray-200 bg-gray-50/80 p-3 backdrop-blur-sm dark:border-white/[0.06] dark:bg-white/[0.02]">
        <ChatInput />
      </div>

      <div className="absolute bottom-[76px] right-2 hidden md:block">
        <ChatHelp />
      </div>
    </div>
  )
}
