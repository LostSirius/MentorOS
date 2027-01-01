import { streamCompatibleChat } from "@/lib/server/compatible-chat"

export const runtime = "nodejs"

export async function POST(request: Request) {
  return streamCompatibleChat(request, "perplexity")
}
