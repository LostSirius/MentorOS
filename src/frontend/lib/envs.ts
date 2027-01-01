import { EnvKey } from "@/types/key-type"

// returns true if the key is found in the environment variables
export function isUsingEnvironmentKey(type: EnvKey) {
  return Boolean(process.env[type]?.trim())
}

/** A bare gateway origin refers to /v1. Explicit paths belong to the
 * gateway and must agree for discovery, chat, research and embeddings. */
export function openAIBaseURL(value = process.env.OPENAI_API_BASE) {
  const base = value?.trim().replace(/\/+$/, "")
  if (!base) return undefined
  return /^https?:\/\/[^/?#]+$/i.test(base) ? base + "/v1" : base
}
