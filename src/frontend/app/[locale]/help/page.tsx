"use client"

import { LanguageSwitcher } from "@/components/utility/language-switcher"
import { ThemeSwitcher } from "@/components/utility/theme-switcher"
import { LOCAL_WORKSPACE_ID } from "@/lib/local/constants"
import {
  IconArchive,
  IconArrowLeft,
  IconBooks,
  IconChartBar,
  IconExternalLink,
  IconFileCheck
} from "@tabler/icons-react"
import Image from "next/image"
import { useTranslation } from "react-i18next"
import "./help.css"

const docs = "https://github.com/LostSirius/MentorOS/blob/main/docs/"
const checks = [
  ["paper", IconBooks],
  ["data", IconChartBar],
  ["review", IconFileCheck]
] as const

export default function HelpPage() {
  const { t, i18n } = useTranslation()
  const copy = (name: string) => t("research.ui.handbook." + name)
  const locale = i18n.language?.startsWith("zh") ? "zh" : "en"
  const home = `/${locale}/${LOCAL_WORKSPACE_ID}/chat`
  const links = [
    [copy("manual"), "research-checks.md#demo"],
    [copy("sourceFile"), "examples/mentoros-demo.json"],
    [t("research.ui.sources"), "research-methods.md"]
  ]
  return (
    <div className="workspace help-page">
      <header className="workspace-bar">
        <a className="workspace-brand" href={home} aria-label="MentorOS">
          <Image
            src="/icon-192x192.png"
            width={40}
            height={40}
            alt=""
            priority
          />
          <span>
            Mentor<span>OS</span>
          </span>
        </a>
        <div className="workspace-utils">
          <LanguageSwitcher />
          <ThemeSwitcher />
          <div id="mentor-pet-dock" className="hidden xl:block" />
        </div>
      </header>
      <main className="help-body">
        <a className="help-home" href={home}>
          <IconArrowLeft size={17} aria-hidden="true" />
          {copy("home")}
        </a>
        <h1>{copy("title")}</h1>
        <p>{copy("intro")}</p>
        <section className="help-start">
          <h2>{copy("sample")}</h2>
          <ol>
            {[0, 1, 2].map(index => (
              <li key={index}>{copy(`steps.${index}`)}</li>
            ))}
          </ol>
          <p>{copy("keep")}</p>
        </section>
        <section>
          <h2>{copy("follow")}</h2>
          <div className="help-checks">
            {checks.map(([key, Icon]) => (
              <article key={key}>
                <Icon size={23} aria-hidden="true" stroke={1.7} />
                <h3>{copy(key)}</h3>
                <p>{copy(key + "Note")}</p>
              </article>
            ))}
          </div>
        </section>
        <section>
          <h2>
            <IconArchive size={20} aria-hidden="true" />
            {copy("save")}
          </h2>
          <p>{copy("note")}</p>
        </section>
        <nav aria-label={copy("links")}>
          {links.map(([label, path]) => (
            <a
              key={path}
              href={docs + path}
              target="_blank"
              rel="noopener noreferrer"
            >
              {label}
              <IconExternalLink size={15} aria-hidden="true" />
            </a>
          ))}
        </nav>
      </main>
    </div>
  )
}
