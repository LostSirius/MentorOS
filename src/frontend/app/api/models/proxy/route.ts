import { getServerProfile } from "@/lib/server/server-chat-helpers"
import { openAIBaseURL } from "@/lib/envs"
import { NextResponse } from "next/server"

export const runtime = "nodejs"
// The no-proxy branch must not become a permanent empty catalog at build time.
export const dynamic = "force-dynamic"

/**
 * List models from OPENAI_API_BASE (/v1/models) when a proxy is configured.
 * Falls back to an empty list if unavailable — UI still shows the static catalog.
 */
export async function GET() {
  const base = openAIBaseURL()
  if (!base) {
    return NextResponse.json({ models: [], proxy: Boolean(base) })
  }

  try {
    const profile = await getServerProfile()
    const apiKey = profile.openai_api_key?.trim()
    if (!apiKey || profile.use_azure_openai)
      return NextResponse.json({ models: [], proxy: true })
    const res = await fetch(base + "/models", {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      // Avoid caching stale proxy catalogs during development
      cache: "no-store",
      signal: AbortSignal.timeout(6000)
    })

    if (!res.ok) {
      return NextResponse.json({ models: [], proxy: true, error: res.status })
    }

    const json = await res.json()
    const raw = Array.isArray(json?.data) ? json.data : json
    if (!Array.isArray(raw)) throw new Error("Invalid model catalog")

    const models = raw
      .map((item: any) => {
        const rawId = item?.id || item?.model || item?.name
        if (typeof rawId !== "string" || !rawId.trim()) return null
        const id = rawId.trim()
        // Skip embeddings / audio / moderation when obvious
        const lower = id.toLowerCase()
        if (
          lower.includes("embed") ||
          lower.includes("whisper") ||
          lower.includes("tts") ||
          lower.includes("dall-e") ||
          lower.includes("gpt-image") ||
          lower.includes("transcribe") ||
          lower.includes("realtime") ||
          lower.includes("moderation")
        ) {
          return null
        }
        return {
          id,
          name: item?.owned_by ? `${id} (${item.owned_by})` : id
        }
      })
      .filter(Boolean)

    return NextResponse.json({ models, proxy: true })
  } catch {
    return NextResponse.json({ models: [], proxy: true, error: "fetch_failed" })
  }
}
