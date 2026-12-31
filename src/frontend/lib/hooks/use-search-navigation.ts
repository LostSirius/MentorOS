import { useRef, type KeyboardEvent } from "react"

/** Use actual button focus so Tab, screen reader activation and pointer input
 * still work in exactly the same way with or without arrow shortcuts. */
export function useSearchNavigation<T extends HTMLElement>() {
  const search = useRef<HTMLInputElement>(null)
  const results = useRef<T>(null)
  function onSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.defaultPrevented) return
    if (event.key !== "Enter" && event.key !== "ArrowDown") return
    event.preventDefault()
    const first =
      results.current?.querySelector<HTMLButtonElement>("button:enabled")
    if (event.key === "ArrowDown") first?.focus()
    else if (!event.repeat) first?.click()
  }
  function onResultKeyDown(event: KeyboardEvent<T>) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
    if (!(event.target instanceof HTMLButtonElement) || event.defaultPrevented)
      return
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled")
    )
    const index = buttons.indexOf(event.target)
    if (index < 0) return
    event.preventDefault()
    const next = buttons[index + (event.key === "ArrowDown" ? 1 : -1)]
    const target = next ?? search.current
    target?.focus()
  }
  return { search, results, onSearchKeyDown, onResultKeyDown }
}
