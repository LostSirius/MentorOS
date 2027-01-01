import {
  processCSV,
  processDocX,
  processJSON,
  processMarkdown,
  processPdf,
  processTxt
} from "@/lib/retrieval/processing"
import { createLocalClient } from "@/lib/local/client"
import {
  failure,
  getSource,
  indexFile,
  providerFor,
  RetrievalError
} from "@/lib/retrieval/indexing"
import { getServerProfile } from "@/lib/server/server-chat-helpers"
import type { FileItemChunk } from "@/types"
import { extractRawText } from "mammoth"

export async function POST(req: Request) {
  try {
    const form = await req.formData()
    const provider = providerFor(form.get("embeddingsProvider"))
    const profile = await getServerProfile()
    const file = getSource(form.get("file_id"), profile.user_id)
    const { data: blob, error } = await createLocalClient()
      .storage.from("files")
      .download(file.file_path)
    if (error || !blob)
      throw new RetrievalError("Uploaded file not found.", 404)
    const fileExtension =
      file.name
        .match(/\.(csv|docx|json|md|markdown|pdf|txt)$/i)?.[1]
        .toLowerCase() || file.type
    let chunks: FileItemChunk[] = []

    switch (fileExtension) {
      case "csv":
        chunks = await processCSV(blob)
        break
      case "json":
        chunks = await processJSON(blob)
        break
      case "docx": {
        try {
          const { value } = await extractRawText({
            buffer: Buffer.from(await blob.arrayBuffer())
          })
          chunks = await processDocX(value)
        } catch {
          throw new RetrievalError("Could not read this DOCX file.", 422)
        }
        break
      }
      case "markdown":
      case "md":
        chunks = await processMarkdown(blob)
        break
      case "pdf":
        chunks = await processPdf(blob)
        break
      case "plain":
      case "txt":
        chunks = await processTxt(blob)
        break
      default:
        throw new RetrievalError("Unsupported file type.")
    }

    return await indexFile(file, chunks, provider, profile)
  } catch (error) {
    return failure(error)
  }
}
