import { IconMoon, IconSun } from "@tabler/icons-react"
import { useTheme } from "next-themes"
import { useTranslation } from "react-i18next"

export function ThemeSwitcher() {
  const { t } = useTranslation()
  const { resolvedTheme, setTheme } = useTheme()
  const name = t("research.ui.theme")
  return (
    <button
      type="button"
      aria-label={name}
      title={name}
      className="workspace-icon"
      onClick={() => setTheme(resolvedTheme === "light" ? "dark" : "light")}
    >
      <IconSun size={19} aria-hidden="true" className="hidden dark:block" />
      <IconMoon size={18} aria-hidden="true" className="dark:hidden" />
    </button>
  )
}
