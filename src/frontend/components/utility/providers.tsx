"use client"

import { TooltipProvider } from "@/components/ui/tooltip"
import { ThemeProvider as NextThemesProvider } from "next-themes"
import { ThemeProviderProps } from "next-themes/dist/types"
import { FC, useEffect } from "react"

export const Providers: FC<ThemeProviderProps> = ({ children, ...props }) => {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      // Private browsing and embedded webviews may block service workers.
      // Caching must never be required to open a workspace.
      void Promise.resolve()
        .then(() => navigator.serviceWorker.register("/sw.js"))
        .catch(() => {})
    }
  }, [])

  return (
    <NextThemesProvider {...props}>
      <TooltipProvider>{children}</TooltipProvider>
    </NextThemesProvider>
  )
}
