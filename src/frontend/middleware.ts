import { i18nRouter } from "next-i18n-router"
import i18nConfig from "./i18nConfig"
import type { NextRequest } from "next/server"

export function middleware(request: NextRequest) {
  // A redirect through NextURL can change 127.0.0.1 to localhost. That
  // silently changes the origin of research archives and language settings.
  // Respect explicit /en and /zh links. Resolve bare paths internally.
  const hasLocale = i18nConfig.locales.includes(
    request.nextUrl.pathname.split("/")[1]
  )
  return i18nRouter(request, {
    ...i18nConfig,
    prefixDefault: hasLocale,
    noPrefix: !hasLocale
  })
}

export const config = {
  matcher: "/((?!api|static|.*\\..*|_next|auth).*)"
}
