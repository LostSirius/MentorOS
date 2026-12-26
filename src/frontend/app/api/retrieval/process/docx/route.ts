import {
  failure,
  getSource,
  indexFile,
  providerFor,
  RetrievalError
} from "@/lib/retrieval/indexing"
import { processDocX } from "@/lib/retrieval/processing"
import { getServerProfile } from "@/lib/server/server-chat-helpers"

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null)
    if (body?.fileExtension !== "docx" || typeof body?.text !== "string") {
      throw new RetrievalError("Supply the extracted DOCX text.")
    }
    const provider = providerFor(body.embeddingsProvider)
    const profile = await getServerProfile()
    const file = getSource(body.fileId, profile.user_id)
    if (!file.name.toLowerCase().endsWith(".docx")) {
      throw new RetrievalError("Expected a DOCX file.")
    }
    const chunks = await processDocX(body.text)
    return await indexFile(file, chunks, provider, profile)
  } catch (error) {
    return failure(error)
  }
}
