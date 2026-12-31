import useHotkey, { useCommandKey } from "@/lib/hooks/use-hotkey"
import {
  IconBook2,
  IconExternalLink,
  IconHelpCircle,
  IconListCheck
} from "@tabler/icons-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover"

export function ChatHelp() {
  const [open, setOpen] = useState(false)
  const { t, i18n } = useTranslation()
  const title = t("research.ui.help")
  const command = useCommandKey()
  const shifted = command === "⌘" ? "⌘ ⇧" : "Ctrl Shift"
  useHotkey("/", () => setOpen(prev => !prev))
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={title}
          aria-label={title}
          className="workspace-icon"
        >
          <IconHelpCircle size={19} aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="workspace-popover"
        align="end"
        collisionPadding={12}
        aria-label={title}
      >
        <h3>{title}</h3>
        <p>{t("research.ui.helpTip")}</p>
        <div className="workspace-guides">
          <a
            href={i18n.language?.startsWith("zh") ? "/zh/help" : "/en/help"}
            target="_blank"
            rel="noopener noreferrer"
          >
            <IconListCheck size={18} aria-hidden="true" />
            {t("research.ui.guide")}
            <IconExternalLink size={15} aria-hidden="true" />
          </a>
          <a
            href="https://github.com/LostSirius/MentorOS/blob/main/docs/research-methods.md"
            target="_blank"
            rel="noopener noreferrer"
          >
            <IconBook2 size={18} aria-hidden="true" />
            {t("research.ui.sources")}
            <IconExternalLink size={15} aria-hidden="true" />
          </a>
        </div>
        <dl className="workspace-keys">
          {[
            ["Enter", "research.load.send"],
            ["Shift + Enter", "research.ui.newLine"],
            [`${command} K`, "research.ui.quick"],
            [`${shifted} E`, "research.ui.toggle"],
            [`${shifted} O`, "research.load.newChat"],
            [`${shifted} I`, "research.ui.modelSettings"],
            [`${shifted} L`, "research.ui.focusChat"]
          ].map(([key, label]) => (
            <div key={key}>
              <dt>{t(label)}</dt>
              <dd>
                <kbd>{key}</kbd>
              </dd>
            </div>
          ))}
        </dl>
      </PopoverContent>
    </Popover>
  )
}
