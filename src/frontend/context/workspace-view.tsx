"use client"

import { createContext, startTransition, useCallback, useState } from "react"
import {
  DEFAULT_RESEARCH_MODULE,
  type ResearchModuleId
} from "@/lib/research-modules"

/** The assistant can offer a relevant question without reading private drafts. */
export const ActiveResearchModule = createContext<ResearchModuleId>(
  DEFAULT_RESEARCH_MODULE
)

export const ChatPanelVisible = createContext(true)

export function useModuleNavigation() {
  const [mobileArchive, setMobileArchive] = useState(false)
  const [active, setActive] = useState(DEFAULT_RESEARCH_MODULE)
  const [mounted, setMounted] = useState<Set<ResearchModuleId>>(
    () => new Set([DEFAULT_RESEARCH_MODULE])
  )
  const selectModule = useCallback((id: ResearchModuleId) => {
    setMobileArchive(false)
    startTransition(() => {
      // The writing and revision editors share one document and one flush hook.
      setMounted(prev => {
        if (prev.has(id)) return prev
        const next = new Set(prev)
        next.add(id)
        if (id === "writing") next.delete("polish")
        if (id === "polish") next.delete("writing")
        return next
      })
      setActive(id)
    })
  }, [])
  return { active, mounted, mobileArchive, setMobileArchive, selectModule }
}
