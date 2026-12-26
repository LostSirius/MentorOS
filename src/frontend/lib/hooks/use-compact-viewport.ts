import { useSyncExternalStore } from "react"

// Matches Tailwind's xl breakpoint. One panel at a time below desktop width.
const query = "(max-width: 1279px)"
const subscribe = (notify: () => void) => {
  const media = window.matchMedia(query)
  media.addEventListener("change", notify)
  return () => media.removeEventListener("change", notify)
}
const compact = () => window.matchMedia(query).matches

export function useCompactViewport() {
  return useSyncExternalStore(subscribe, compact, () => false)
}
