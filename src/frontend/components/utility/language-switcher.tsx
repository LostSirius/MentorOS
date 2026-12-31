"use client"

import { usePathname } from "next/navigation"
import { useTranslation } from "react-i18next"
import { FC, useState, useRef, useEffect } from "react"
import { IconLanguage } from "@tabler/icons-react"
import i18nConfig from "@/i18nConfig"

const LANGUAGES = [
  { code: "en", label: "English", flag: "EN" },
  { code: "zh", label: "中文", flag: "中" }
]

function pathWithLocale(pathname: string, code: string) {
  const segments = pathname.split("/")
  if (i18nConfig.locales.includes(segments[1])) segments.splice(1, 1)
  if (code !== i18nConfig.defaultLocale) segments.splice(1, 0, code)
  return segments.join("/") || "/"
}

export const LanguageSwitcher: FC = () => {
  const { i18n, t } = useTranslation()
  const pathname = usePathname()
  const currentLang = i18n.language?.startsWith("zh") ? "zh" : "en"
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  const switchLanguage = async (code: string) => {
    setOpen(false)
    if (pending || code === currentLang) {
      opener.current?.focus()
      return
    }

    setPending(true)
    try {
      // Both bundles are preloaded. A navigation through [locale] would
      // unmount active editors, file pickers and their unsaved input.
      await i18n.changeLanguage(code)
      document.documentElement.lang = code === "zh" ? "zh-CN" : "en"
      const url = new URL(window.location.href)
      url.pathname = pathWithLocale(pathname, code)
      window.history.replaceState(null, "", url)
      // Mirror next-i18n-router's locale choice for future full navigations.
      document.cookie = `NEXT_LOCALE=${code}; Path=/; SameSite=Lax; Max-Age=31536000`
    } finally {
      setPending(false)
      requestAnimationFrame(() => opener.current?.focus())
    }
  }

  const current = LANGUAGES.find(l => l.code === currentLang) || LANGUAGES[0]

  return (
    <div
      ref={ref}
      className="workspace-language relative"
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
      onKeyDown={event => {
        if (open && event.key === "Escape") {
          setOpen(false)
          opener.current?.focus()
        }
      }}
    >
      <button
        type="button"
        ref={opener}
        aria-expanded={open}
        aria-label={t("research.ui.language")}
        disabled={pending}
        onClick={() => setOpen(prev => !prev)}
        className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-100 px-2.5 py-1.5 text-xs text-gray-600 transition-all hover:border-gray-300 hover:bg-gray-200 hover:text-gray-800 disabled:opacity-50 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-white/60 dark:hover:border-white/15 dark:hover:bg-white/[0.08] dark:hover:text-white/80"
      >
        <IconLanguage aria-hidden="true" size={18} />
        <span className="font-medium">{current.flag}</span>
      </button>

      {open ? (
        <div className="absolute right-0 top-full z-50 mt-1.5 w-36 overflow-hidden rounded-xl border border-gray-200 bg-white/95 p-1 shadow-xl backdrop-blur-xl dark:border-white/10 dark:bg-[#1a1a2e]/95">
          {LANGUAGES.map(lang => (
            <button
              key={lang.code}
              type="button"
              disabled={pending}
              aria-pressed={lang.code === currentLang}
              lang={lang.code}
              onClick={() => void switchLanguage(lang.code)}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors disabled:opacity-50 ${
                lang.code === currentLang
                  ? "bg-teal-500/15 text-teal-700 dark:text-teal-300"
                  : "text-gray-600 hover:bg-gray-100 hover:text-gray-800 dark:text-white/60 dark:hover:bg-white/[0.06] dark:hover:text-white/80"
              }`}
            >
              <span className="flex size-6 items-center justify-center rounded-md bg-gray-100 text-xs font-bold dark:bg-white/[0.06]">
                {lang.flag}
              </span>
              <span>{lang.label}</span>
              {lang.code === currentLang ? (
                <span className="ml-auto inline-block size-1.5 rounded-full bg-teal-500" />
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
