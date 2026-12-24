// Port 6000 is blocked by Fetch in both browsers and Node.js.
const DEFAULT_BACKEND_URL = "http://127.0.0.1:8000"

function backendUrl(value?: string) {
  return value?.trim().replace(/\/+$/, "") || DEFAULT_BACKEND_URL
}

export function getBackendUrl() {
  return backendUrl(process.env.NEXT_PUBLIC_SUPERVISOR_SKILLS_BACKEND_URL)
}

export function getServerBackendUrl() {
  return backendUrl(process.env.SUPERVISOR_SKILLS_BACKEND_URL)
}

export type AgentStatus =
  | "checking"
  | "ready"
  | "partial"
  | "empty"
  | "unavailable"

/** A responsive server may still have an empty or misconfigured procedure directory. */
export async function checkAgent(): Promise<AgentStatus> {
  try {
    const response = await fetch(`${getBackendUrl()}/v1/skills`, {
      cache: "no-store",
      signal: AbortSignal.timeout?.(5000)
    })
    if (!response.ok) return "unavailable"
    const { skills } = await response.json()
    if (
      !Array.isArray(skills) ||
      !skills.every(
        s =>
          typeof s?.id === "string" && s.id && typeof s.available === "boolean"
      )
    ) {
      return "unavailable"
    }
    const available = skills.filter(s => s.available)
    if (!available.length) return "empty"
    return available.length === skills.length ? "ready" : "partial"
  } catch {
    return "unavailable"
  }
}
