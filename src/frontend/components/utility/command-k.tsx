import { useSearchNavigation } from "@/lib/hooks/use-search-navigation"
import { ChatbotUIContext } from "@/context/context"
import useHotkey, { useCommandKey } from "@/lib/hooks/use-hotkey"
import { RESEARCH_MODULES, type ResearchModuleId } from "@/lib/research-modules"
import { MODULE_ICONS } from "@/components/research/module-nav"
import { IconArrowUpRight, IconSearch, IconX } from "@tabler/icons-react"
import { useContext, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger
} from "../ui/dialog"
import { TextareaAutosize } from "../ui/textarea-autosize"

interface CommandKProps {
  openModule: (id: ResearchModuleId) => void
}

export function CommandK({ openModule }: CommandKProps) {
  const { t } = useTranslation()
  const { profile } = useContext(ChatbotUIContext)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const { search, results, onSearchKeyDown, onResultKeyDown } =
    useSearchNavigation<HTMLUListElement>()
  const destination = useRef<ResearchModuleId | null>(null)
  const title = t("research.ui.quick")
  const command = useCommandKey()
  const quickQuestion = useQuickQuestion()
  const options = RESEARCH_MODULES.filter(module => {
    if (module.status === "coming") return false
    const name = t(`research.modules.${module.id}.label`)
    return (name + " " + module.id)
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  })

  const changeOpen = (next: boolean) => {
    setOpen(next)
    if (!next) setQuery("")
  }
  useHotkey("k", () => changeOpen(!open))
  const choose = (id: ResearchModuleId) => {
    destination.current = id
    openModule(id)
    changeOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="workspace-icon quick-trigger"
          aria-keyshortcuts="Control+k Meta+k"
          title={t("research.ui.jumpSearch")}
          aria-label={title}
        >
          <IconSearch size={18} aria-hidden="true" />
          <kbd aria-hidden="true">{command} K</kbd>
        </button>
      </DialogTrigger>
      <DialogContent
        className="workspace-settings quick-picker"
        onOpenAutoFocus={event => {
          event.preventDefault()
          search.current?.focus()
        }}
        onCloseAutoFocus={event => {
          const id = destination.current
          if (id) {
            event.preventDefault()
            destination.current = null
            requestAnimationFrame(() =>
              document.getElementById("research-heading-" + id)?.focus()
            )
          }
        }}
      >
        <div className="flex items-center justify-between">
          <DialogTitle>{title}</DialogTitle>
          <DialogClose
            aria-label={t("research.ui.close")}
            className="workspace-icon"
          >
            <IconX size={20} aria-hidden="true" />
          </DialogClose>
        </div>
        <DialogDescription className="text-sm text-stone-500">
          {t("research.ui.quickHelp")}
        </DialogDescription>
        <input
          type="search"
          ref={search}
          value={query}
          aria-label={t("research.ui.findModule")}
          placeholder={t("research.ui.findModule")}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={onSearchKeyDown}
        />
        {!options.length && (
          <p role="status" className="p-2 text-sm">
            {t("research.ui.noModule")}
          </p>
        )}
        <ul
          ref={results}
          onKeyDown={onResultKeyDown}
          aria-label={t("research.ui.modules")}
        >
          {options.map(({ id }) => {
            const Icon = MODULE_ICONS[id]
            return (
              <li key={id}>
                <button type="button" onClick={() => choose(id)}>
                  <Icon size={18} aria-hidden="true" />
                  <span>{t(`research.modules.${id}.label`)}</span>
                  <IconArrowUpRight
                    size={16}
                    aria-hidden="true"
                    className="ml-auto"
                  />
                </button>
              </li>
            )
          })}
        </ul>
        {profile?.openai_api_key && quickQuestion}
      </DialogContent>
    </Dialog>
  )
}

// Keep the existing OpenAI command separate from the local filter. Navigating
// the module list must never submit the search text or research material.
function useQuickQuestion() {
  const { t } = useTranslation()
  const [value, setValue] = useState("")
  const [loading, setLoading] = useState(false)
  const [answer, setAnswer] = useState("")
  const submit = async () => {
    if (loading || !value.trim()) return
    setLoading(true)
    try {
      const response = await fetch("/api/command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: value })
      })
      const data = await response.json()
      if (!response.ok || !data.content) throw new Error()
      setAnswer(data.content)
      setValue(previous => (previous === value ? "" : previous))
    } catch {
      setAnswer(t("research.ui.askFailed"))
    } finally {
      setLoading(false)
    }
  }
  return (
    <details className="space-y-2 border-t pt-2 text-sm">
      <summary className="cursor-pointer font-medium">
        {t("research.ui.ask")}
      </summary>
      <p>{t("research.ui.askHint")}</p>
      <TextareaAutosize
        minRows={2}
        aria-label={t("research.ui.question")}
        placeholder={t("research.ui.question")}
        value={value}
        onValueChange={setValue}
      />
      <button
        type="button"
        disabled={loading || !value.trim()}
        className="workspace-action"
        onClick={submit}
      >
        {t(loading ? "research.load.thinking" : "research.load.send")}
      </button>
      <p className="whitespace-pre-wrap [overflow-wrap:anywhere]" role="status">
        {answer}
      </p>
    </details>
  )
}
