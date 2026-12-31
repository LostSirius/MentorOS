import { useEffect, useState } from "react"

export function useCommandKey() {
  const [key, setKey] = useState("Ctrl")
  useEffect(() => {
    if (/Mac|iPhone|iPad|iPod/.test(navigator.platform)) setKey("⌘")
  }, [])
  return key
}

const useHotkey = (key: string, callback: () => void, enabled = true): void => {
  useEffect(() => {
    if (!enabled) return
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (
        event.isComposing ||
        event.defaultPrevented ||
        event.repeat ||
        event.altKey
      )
        return
      if (
        event.target instanceof Element &&
        event.target.closest('[role="dialog"]')
      )
        return
      const matches =
        key === "/"
          ? event.code === "Slash" || event.key === key
          : event.key.toLowerCase() === key.toLowerCase()
      const quickJump = key === "k" && (event.ctrlKey || event.metaKey)
      const shortcut =
        event.shiftKey &&
        (event.metaKey || (event.ctrlKey && key !== "Backspace"))
      if (matches && (quickJump || shortcut)) {
        event.preventDefault()
        callback()
      }
    }

    window.addEventListener("keydown", handleKeyDown)

    return () => {
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [key, callback, enabled])
}

export default useHotkey
