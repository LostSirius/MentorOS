import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from "@/components/ui/collapsible"
import { IconChevronDown, IconChevronRight } from "@tabler/icons-react"
import { FC, useState } from "react"
import { useTranslation } from "react-i18next"

interface AdvancedSettingsProps {
  children: React.ReactNode
}

export const AdvancedSettings: FC<AdvancedSettingsProps> = ({ children }) => {
  const [isOpen, setIsOpen] = useState(false)
  const { t } = useTranslation()

  return (
    <Collapsible className="pt-2" open={isOpen} onOpenChange={setIsOpen}>
      <CollapsibleTrigger className="flex min-h-9 w-full items-center justify-between rounded-lg text-sm font-medium text-[var(--brand)] hover:bg-[var(--inset)]">
        <span>{t("research.ui.advanced")}</span>
        {isOpen ? (
          <IconChevronDown size={18} aria-hidden="true" />
        ) : (
          <IconChevronRight size={18} aria-hidden="true" />
        )}
      </CollapsibleTrigger>

      <CollapsibleContent className="mt-4">{children}</CollapsibleContent>
    </Collapsible>
  )
}
