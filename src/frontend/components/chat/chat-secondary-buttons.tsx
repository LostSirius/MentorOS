import { ChatDraftContext } from "@/context/chat-draft-context"
import { ChatPanelVisible } from "@/context/workspace-view"
import { ChatbotUIContext } from "@/context/context"
import useHotkey from "@/lib/hooks/use-hotkey"
import {
  IconCheck,
  IconHistory,
  IconInfoCircle,
  IconMessagePlus
} from "@tabler/icons-react"
import { useRouter } from "next/navigation"
import { useContext, useState } from "react"
import { useTranslation } from "react-i18next"
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover"
import { useChatHandler } from "./chat-hooks/use-chat-handler"

export function ChatSecondaryButtons() {
  const { t, i18n } = useTranslation()
  const {
    chats,
    selectedWorkspace,
    selectedChat,
    isGenerating,
    newMessageFiles,
    newMessageImages
  } = useContext(ChatbotUIContext)
  const { userInput } = useContext(ChatDraftContext)
  const { handleNewChat } = useChatHandler()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const router = useRouter()
  const canLeave = () => {
    if (isGenerating) return false
    const dirty =
      userInput ||
      newMessageImages.length ||
      newMessageFiles.length ||
      document.querySelector(".chat-transcript textarea")
    return !dirty || window.confirm(t("research.ui.leaveChat"))
  }
  const newChat = () => {
    if (canLeave()) void handleNewChat()
  }
  const panelVisible = useContext(ChatPanelVisible)
  useHotkey("o", newChat, panelVisible)
  const history = t("research.ui.history")
  const info = t("research.ui.info")
  const visible = open
    ? chats
        .filter(
          c =>
            c.workspace_id === selectedWorkspace?.id &&
            c.name
              .toLocaleLowerCase()
              .includes(query.trim().toLocaleLowerCase())
        )
        .sort((a, b) =>
          (b.updated_at || b.created_at).localeCompare(
            a.updated_at || a.created_at
          )
        )
    : []
  const yn = (value: boolean) => t(value ? "research.ui.on" : "research.ui.off")

  return (
    <>
      {selectedChat && (
        <Popover>
          <PopoverTrigger asChild>
            <button
              className="workspace-icon"
              type="button"
              title={info}
              aria-label={info}
            >
              <IconInfoCircle size={18} aria-hidden="true" />
            </button>
          </PopoverTrigger>
          <PopoverContent
            className="workspace-popover"
            align="end"
            collisionPadding={12}
            aria-label={info}
          >
            <h3>{info}</h3>
            <dl className="chat-info">
              {[
                ["model", selectedChat.model],
                ["temperature", selectedChat.temperature],
                ["context", selectedChat.context_length],
                ["profile", yn(selectedChat.include_profile_context)],
                [
                  "instructions",
                  yn(selectedChat.include_workspace_instructions)
                ],
                ["embeddings", selectedChat.embeddings_provider],
                ["prompt", selectedChat.prompt || "—"]
              ].map(([key, value]) => (
                <div key={key}>
                  <dt>{t(`research.ui.parameters.${key}`)}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </PopoverContent>
        </Popover>
      )}
      <Popover
        open={open}
        onOpenChange={next => {
          setOpen(next)
          if (!next) setQuery("")
        }}
      >
        <PopoverTrigger asChild>
          <button
            className="workspace-icon"
            title={history}
            type="button"
            aria-label={history}
          >
            <IconHistory size={19} aria-hidden="true" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          className="workspace-popover"
          align="end"
          collisionPadding={12}
          aria-label={history}
        >
          <h3>{history}</h3>
          <input
            type="search"
            placeholder={t("research.ui.searchChats")}
            aria-label={t("research.ui.searchChats")}
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
          {visible.length ? (
            <ul className="chat-choices">
              {visible.map(chat => (
                <li key={chat.id}>
                  <button
                    type="button"
                    aria-current={chat.id === selectedChat?.id || undefined}
                    disabled={isGenerating}
                    onClick={() => {
                      if (chat.id !== selectedChat?.id) {
                        if (!canLeave()) return
                        const locale = i18n.language.startsWith("zh")
                          ? "/zh"
                          : ""
                        router.push(
                          `${locale}/${chat.workspace_id}/chat/${encodeURIComponent(chat.id)}`
                        )
                      }
                      setOpen(false)
                      setQuery("")
                    }}
                  >
                    <span className="truncate" title={chat.name}>
                      {chat.name}
                    </span>
                    {chat.id === selectedChat?.id && (
                      <IconCheck size={16} aria-hidden="true" />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>
              {t(query ? "research.ui.noChatMatch" : "research.ui.noHistory")}
            </p>
          )}
        </PopoverContent>
      </Popover>
      {selectedChat && (
        <button
          className="workspace-icon"
          type="button"
          onClick={newChat}
          disabled={isGenerating}
          aria-label={t("research.load.newChat")}
          title={t("research.load.newChat")}
        >
          <IconMessagePlus size={19} aria-hidden="true" />
        </button>
      )}
    </>
  )
}
