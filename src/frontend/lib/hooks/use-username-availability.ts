import { PROFILE_USERNAME_MAX, PROFILE_USERNAME_MIN } from "@/db/limits"
import { useEffect, useState } from "react"

type Result = "available" | "unavailable" | "error"

export function useUsernameAvailability(username: string, current?: string) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{
    username: string
    attempt: number
    status: Result
  } | null>(null)
  const valid =
    username.length >= PROFILE_USERNAME_MIN &&
    username.length <= PROFILE_USERNAME_MAX &&
    /^[a-zA-Z0-9_]+$/.test(username)
  const unchanged = current !== undefined && username === current

  useEffect(() => {
    setResult(null)
    if (unchanged || !valid) return
    const controller = new AbortController()
    const { signal } = controller
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/username/available", {
          method: "POST",
          signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username })
        })
        if (!response.ok) throw new Error("Username check failed")
        const { isAvailable } = await response.json()
        if (typeof isAvailable !== "boolean")
          throw new Error("Invalid response")
        if (!signal.aborted)
          setResult({
            username,
            attempt,
            status: isAvailable ? "available" : "unavailable"
          })
      } catch {
        if (!signal.aborted) setResult({ username, attempt, status: "error" })
      }
    }, 500)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [username, unchanged, valid, attempt])

  const status = unchanged
    ? "unchanged"
    : !valid
      ? "invalid"
      : result?.username === username && result.attempt === attempt
        ? result.status
        : "checking"
  return {
    status,
    canSave: status === "available" || status === "unchanged",
    retry: () => setAttempt(n => n + 1)
  }
}
