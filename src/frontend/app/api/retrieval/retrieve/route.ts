import { createLocalClient } from "@/lib/local/client"
import { readDb } from "@/lib/local/store"
import {
  embed,
  failure,
  providerFor,
  RetrievalError
} from "@/lib/retrieval/indexing"
import { getServerProfile } from "@/lib/server/server-chat-helpers"

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null)
    const provider = providerFor(body?.embeddingsProvider)
    const { userInput, fileIds, sourceCount = 4 } = body
    if (
      typeof userInput !== "string" ||
      !userInput.trim() ||
      !Array.isArray(fileIds) ||
      fileIds.some(id => typeof id !== "string" || !id) ||
      !Number.isSafeInteger(sourceCount) ||
      sourceCount < 1
    )
      throw new RetrievalError("Invalid query or source selection.")
    const ids = [...new Set<string>(fileIds)]
    if (!ids.length) return Response.json({ results: [] })

    const profile = await getServerProfile()
    const owned = new Set(
      readDb()
        .files.filter(f => f.user_id === profile.user_id)
        .map(f => f.id)
    )
    if (ids.some(id => !owned.has(id))) {
      throw new RetrievalError("Selected file not found.", 404)
    }
    const [query] = await embed([userInput], provider, profile)
    const { data, error } = await createLocalClient().rpc(
      "match_file_items_" + provider,
      {
        query_embedding: query,
        require_all_files: true,
        match_count: sourceCount,
        file_ids: ids
      }
    )
    if (error) throw new RetrievalError("File search failed.", 422)
    if (!data.length) {
      throw new RetrievalError(
        "No indexed text for this embedding provider. Re-index the selected files.",
        422
      )
    }
    return Response.json({ results: data })
  } catch (error) {
    return failure(error)
  }
}
