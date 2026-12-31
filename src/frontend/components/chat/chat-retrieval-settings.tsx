import { ChatbotUIContext } from "@/context/context"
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

interface ChatRetrievalSettingsProps {}

export const ChatRetrievalSettings: FC<ChatRetrievalSettingsProps> = ({}) => {
  const { t } = useTranslation()
  const label = t("research.ui.files.setting")
  const { sourceCount, setSourceCount } = useContext(ChatbotUIContext)

  const [isOpen, setIsOpen] = useState(false)

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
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

        <DialogFooter>
          <Button
            type="button"
            className="workspace-save"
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
