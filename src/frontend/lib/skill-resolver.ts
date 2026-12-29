import { getBackendUrl } from "./skills-backend"
import type { CopilotMode } from "./copilot-prompts"
import {
  inferSkillIdFromText,
  procedureIdsForMode
} from "./research-workflow"

export { getBackendUrl }

/**
 * Silently load a skill system prompt by id from the Supervisor backend.
 * Returns "" if backend is offline or skill missing — callers should fall back.
 */
export async function fetchSkillSystemPrompt(
  skillId: string,
  apiKey?: string
): Promise<string> {
  if (!skillId) return ""
  try {
    const headers: Record<string, string> = {}
    if (apiKey) headers["X-API-Key"] = apiKey
    const res = await fetch(`${getBackendUrl()}/v1/skills/${skillId}`, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout?.(5000)
    })
    if (!res.ok) return ""
    const data = await res.json()
    if (data.content === "") return ""
    return typeof data.system_prompt === "string" ? data.system_prompt : ""
  } catch {
    return ""
  }
}

async function composeModePrompt(
  mode: string,
  apiKey?: string
): Promise<string> {
  const ids = procedureIdsForMode(mode)
  if (!ids.length) return ""
  const prompts = await Promise.all(
    ids.map(id => fetchSkillSystemPrompt(id, apiKey))
  )
  const parts = prompts.filter(Boolean)
  if (!parts.length) return ""
  if (parts.length === 1) return parts[0]
  return (
    parts[0] +
    "\n\n--- SUPPLEMENTARY RESEARCH GUIDANCE ---\n\n" +
    parts.slice(1).join("\n\n---\n\n") +
    "\n\n--- END SUPPLEMENTARY ---\n\n" +
    "Never name internal procedure identifiers in your reply."
  )
}

/** Resolve skill prompt for a canvas generation mode. */
export async function resolveSkillPromptForMode(
  mode: CopilotMode | "literature-review" | "brainstorm",
  apiKey?: string
): Promise<string> {
  return composeModePrompt(mode, apiKey)
}

/**
 * Detect skill from conversation and return system prompt + optional canvas mode.
 * Used by chat send path — no UI side effects here.
 */
export async function detectAndResolveSkill(
  messages: { role: string; content: string }[],
  apiKey?: string
): Promise<{
  systemPrompt: string
  canvasMode: string | null
  skillId: string | null
}> {
  // Local intent hint (works even if backend detect misses newer skills)
  // Intent detection needs a request, not an entire unpublished chat history.
  // Retain one preceding request only for an explicit continuation.
  const recent = messages.filter(m => m.role === "user" && typeof m.content === "string" && m.content.trim())
  const lastUser = recent.at(-1)
  if (!lastUser) return { systemPrompt: "", canvasMode: null, skillId: null }
  const continuation = /^(continue|more|继续|接着说)[.。!！]*$/i.test(lastUser.content.trim())
  const context = recent.slice(continuation ? -2 : -1)
  const localHint = inferSkillIdFromText(context[0].content)

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json"
    }
    if (apiKey) headers["X-API-Key"] = apiKey

    const res = await fetch(`${getBackendUrl()}/v1/agent/detect`, {
      method: "POST",
      headers,
      body: JSON.stringify({ messages: context }),
      cache: "no-store",
      signal: AbortSignal.timeout?.(5000)
    })
    if (res.ok) {
      const data = await res.json()
      // A negative detection also returns a generic prompt. It must not
      // override the frontend's more specific multilingual intent match.
      if (data.detected && typeof data.skill?.id === "string" && data.skill.id) {
        const skillId = data.skill.id
        const systemPrompt =
          typeof data.system_prompt === "string" && data.system_prompt
            ? data.system_prompt
            : await fetchSkillSystemPrompt(skillId, apiKey)
        return {
          systemPrompt,
          canvasMode: data.skill.canvas_mode || null,
          skillId
        }
      }
    }
  } catch {
    // The catalog endpoint may still work when detection is unavailable.
  }
  return {
    systemPrompt: await fetchSkillSystemPrompt(localHint, apiKey),
    canvasMode: null,
    skillId: localHint || null
  }
}

/** Compose skill procedure with a hard output-format constraint for Canvas JSON tools. */
export function composeSkillWithFormat(
  skillPrompt: string,
  formatPrompt: string
): string {
  if (!skillPrompt) return formatPrompt
  return `${skillPrompt}

---
OUTPUT CONTRACT (must follow exactly — overrides conflicting format notes above):
${formatPrompt}`
}
