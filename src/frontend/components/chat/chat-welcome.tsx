"use client"

import { ActiveResearchModule } from "@/context/workspace-view"
import { ChatDraftContext } from "@/context/chat-draft-context"
import {
  IconArrowUpLeft,
  IconMessages,
  IconZoomQuestion
} from "@tabler/icons-react"
import { useContext } from "react"
import { useTranslation } from "react-i18next"

/** Suggestions are local copy. Only the module ID, never a draft, selects them. */
export function ChatWelcome() {
  const { t } = useTranslation()
  const moduleId = useContext(ActiveResearchModule)
  const { setUserInput, userInput } = useContext(ChatDraftContext)
  const questions = [0, 1].map(i => t(`research.ui.prompts.${moduleId}.${i}`))
  return (
    <div className="assistant-welcome">
      <div className="assistant-orbit" aria-hidden="true">
        <span>
          <IconMessages size={30} stroke={1.55} />
        </span>
      </div>
      <h2>{t("research.ui.chatTitle")}</h2>
      <p>{t("research.ui.chatHint")}</p>
      <div className="assistant-prompts">
        <p>
          <IconZoomQuestion size={16} aria-hidden="true" />
          {t("research.ui.questions", {
            module: t(`research.modules.${moduleId}.label`),
            interpolation: { escapeValue: false }
          })}
        </p>
        {questions.map(question => (
          <button
            key={question}
            type="button"
            onClick={() => {
              setUserInput(previous =>
                previous ? previous + "\n" + question : question
              )
              requestAnimationFrame(() => {
                const field = document.querySelector<HTMLTextAreaElement>(
                  ".chat-composer textarea"
                )
                field?.focus()
                field?.setSelectionRange(field.value.length, field.value.length)
              })
            }}
          >
            {question}
            <IconArrowUpLeft size={17} aria-hidden="true" />
          </button>
        ))}
        <small>
          {t(userInput ? "research.ui.append" : "research.ui.insert")}
        </small>
      </div>
    </div>
  )
}
