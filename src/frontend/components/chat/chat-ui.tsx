import Loading from "@/app/[locale]/loading"
import { useChatHandler } from "@/components/chat/chat-hooks/use-chat-handler"
import { ChatbotUIContext } from "@/context/context"
import { IconMessages } from "@tabler/icons-react"
import { useParams } from "next/navigation"
import { FC, useContext } from "react"
import { useTranslation } from "react-i18next"
import { useChatSession } from "./chat-hooks/use-chat-session"
import { ChatWelcome } from "./chat-welcome"
import { ProfileSettings } from "../utility/profile-settings"
import { useScroll } from "./chat-hooks/use-scroll"
import { ChatInput } from "./chat-input"
import { ChatMessages } from "./chat-messages"
import { ChatScrollButtons } from "./chat-scroll-buttons"
import { ChatSecondaryButtons } from "./chat-secondary-buttons"

interface ChatUIProps {}

export const ChatUI: FC<ChatUIProps> = ({}) => {
  const params = useParams()

  const { selectedChat, chatMessages } = useContext(ChatbotUIContext)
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

  const title = selectedChat?.name || t("research.ui.assistant")
  return (
    <div className="assistant-body relative flex h-full min-w-0 flex-col">
      <div className="assistant-tools">
        <div className="assistant-name" title={title}>
          <IconMessages aria-hidden="true" size={19} stroke={1.8} />
          <span className="truncate">{title}</span>
        </div>
        <ChatScrollButtons
          isAtTop={isAtTop}
          isAtBottom={isAtBottom}
          isOverflowing={isOverflowing}
          scrollToTop={scrollToTop}
          scrollToBottom={scrollToBottom}
        />
        <ChatSecondaryButtons />
        <ProfileSettings variant="header" defaultTab="keys" />
      </div>

      <div
        ref={viewport}
        className="min-h-0 w-full min-w-0 flex-1 overflow-auto overscroll-contain"
        onScroll={handleScroll}
      >
        <div
          ref={content}
          className={
            chatMessages.length ? "chat-transcript" : "assistant-start"
          }
        >
          {chatMessages.length ? <ChatMessages /> : <ChatWelcome />}
        </div>
      </div>

      <div className="assistant-compose-wrap">
        <ChatInput />
      </div>
    </div>
  )
}
