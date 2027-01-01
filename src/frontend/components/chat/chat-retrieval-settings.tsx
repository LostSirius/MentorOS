import { ChatbotUIContext } from "@/context/context"
import { indexAttachment } from "@/db/files"
import type { ChatFile } from "@/types"
import { IconAdjustmentsHorizontal } from "@tabler/icons-react"
import { FC, useContext, useState } from "react"
import { useTranslation } from "react-i18next"
import { Button } from "../ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogDescription,
  DialogTitle,
  DialogTrigger
} from "../ui/dialog"
import { Label } from "../ui/label"
import { Slider } from "../ui/slider"

interface ChatRetrievalSettingsProps {
  documents: ChatFile[]
}

export const ChatRetrievalSettings: FC<ChatRetrievalSettingsProps> = ({
  documents
}) => {
  const { t } = useTranslation()
  const label = t("research.ui.files.setting")
  const {
    sourceCount,
    setSourceCount,
    profile,
    chatSettings,
    isGenerating,
    loadedChatRoute
  } = useContext(ChatbotUIContext)

  const [isOpen, setIsOpen] = useState(false)
  const [indexing, setIndexing] = useState(false)
  const [status, setStatus] = useState("")
  const provider = chatSettings?.embeddingsProvider
  const providerName =
    provider === "local"
      ? t("research.ui.local")
      : profile?.use_azure_openai
        ? "Azure OpenAI"
        : "OpenAI"

  const reindex = async () => {
    if (!provider || indexing) return
    setIndexing(true)
    setStatus("")
    const route = loadedChatRoute.current
    const failed: string[] = []
    try {
      for (const doc of documents) {
        if (loadedChatRoute.current !== route) return
        try {
          await indexAttachment(doc.id, provider)
        } catch {
          failed.push(doc.name)
        }
      }
      setStatus(
        failed.length
          ? t("research.ui.files.indexFailed", { names: failed.join(", ") })
          : t("research.ui.files.indexDone")
      )
    } finally {
      setIndexing(false)
    }
  }

  return (
    <Dialog
      open={isOpen}
      onOpenChange={open => {
        if (indexing) return
        setStatus("")
        setIsOpen(open)
      }}
    >
      <DialogTrigger asChild>
        <button
          type="button"
          className="workspace-icon"
          title={label}
          aria-label={label}
        >
          <IconAdjustmentsHorizontal size={18} aria-hidden="true" />
        </button>
      </DialogTrigger>

      <DialogContent className="workspace-settings max-w-[min(92vw,420px)] rounded-2xl">
        <DialogTitle>{label}</DialogTitle>
        <DialogDescription>{t("research.ui.files.hint")}</DialogDescription>
        <div className="space-y-3">
          <Label className="flex items-center justify-between">
            <span>{t("research.ui.files.sourceCount")}</span>
            <span>{sourceCount}</span>
          </Label>
          <Slider
            aria-label={t("research.ui.files.sourceCount")}
            value={[sourceCount]}
            onValueChange={values => {
              setSourceCount(values[0])
            }}
            min={1}
            max={10}
            step={1}
          />
        </div>

        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            {t(
              provider === "local"
                ? "research.ui.files.indexLocal"
                : "research.ui.files.indexHosted",
              { provider: providerName, count: documents.length }
            )}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={
              !provider ||
              indexing ||
              isGenerating ||
              documents.some(file => file.id.startsWith("loading-"))
            }
            onClick={() => void reindex()}
          >
            {t(
              indexing
                ? "research.ui.files.indexing"
                : "research.ui.files.reindex"
            )}
          </Button>
          <p role="status" className="break-words text-sm">
            {status}
          </p>
        </div>
        <DialogFooter>
          <Button
            type="button"
            className="workspace-save"
            disabled={indexing}
            size="sm"
            onClick={() => setIsOpen(false)}
          >
            {t("research.ui.files.done")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
