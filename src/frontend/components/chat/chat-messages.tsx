import { useChatHandler } from "@/components/chat/chat-hooks/use-chat-handler"
import { ChatbotUIContext } from "@/context/context"
import { Tables } from "@/supabase/types"
import { FC, useContext, useMemo, useState } from "react"
import { Message } from "../messages/message"

interface ChatMessagesProps {}

export const ChatMessages: FC<ChatMessagesProps> = ({}) => {
  const { chatMessages, chatFileItems, isGenerating } = useContext(ChatbotUIContext)

  const { handleSendEdit, handleSendMessage } = useChatHandler()
  const regenerate = () => {
    const question = chatMessages[chatMessages.length - 2]?.message
    if (question?.role === "user" && !isGenerating) {
      void handleSendMessage(question.content, chatMessages, true)
    }
  }

  const [editingMessage, setEditingMessage] = useState<Tables<"messages">>()

  const filesById = useMemo(
    () => new Map(chatFileItems.map(item => [item.id, item])),
    [chatFileItems]
  )

  return [...chatMessages]
    .sort((a, b) => a.message.sequence_number - b.message.sequence_number)
    .map((chatMessage, index, array) => {
      const messageFileItems = Array.from(new Set(chatMessage.fileItems))
        .map(id => filesById.get(id))
        .filter((item): item is Tables<"file_items"> => Boolean(item))

      return (
        <Message
          key={chatMessage.message.id || chatMessage.message.sequence_number}
          message={chatMessage.message}
          fileItems={messageFileItems}
          editText={!isGenerating && editingMessage?.id === chatMessage.message.id ? editingMessage.content : undefined}
          onRegenerate={regenerate}
          isLast={index === array.length - 1}
          onStartEdit={setEditingMessage}
          onCancelEdit={() => setEditingMessage(undefined)}
          onSubmitEdit={async (content, sequence) => {
            if (await handleSendEdit(content, sequence)) setEditingMessage(undefined)
          }}
        />
      )
    })
}
