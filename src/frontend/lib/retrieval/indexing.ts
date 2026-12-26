import {
  replaceFileItems,
  validVectors,
  type Provider
} from "@/lib/local/file-items"
import { readDb, writeDb, type LocalRow } from "@/lib/local/store"
import type { Tables } from "@/supabase/types"
import type { FileItemChunk } from "@/types"
import OpenAI from "openai"

export class RetrievalError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message)
  }
}

export function failure(error: unknown) {
  // Provider and parser exceptions may contain document text or credentials.
  const known = error instanceof RetrievalError
  return Response.json(
    { message: known ? error.message : "Unable to process the selected file." },
    { status: known ? error.status : 500 }
  )
}

export function providerFor(value: unknown): Provider {
  if (value !== "local" && value !== "openai") {
    throw new RetrievalError("Choose local or OpenAI embeddings.")
  }
  return value
}

export function getSource(fileId: unknown, userId: string) {
  if (typeof fileId !== "string" || !fileId) {
    throw new RetrievalError("A file ID is required.")
  }
  const file = readDb().files.find(f => f.id === fileId && f.user_id === userId)
  if (!file) throw new RetrievalError("File not found.", 404)
  return file
}

export async function embed(
  inputs: string[],
  provider: Provider,
  profile: Tables<"profiles">
) {
  if (!inputs.length || inputs.some(input => !input.trim())) {
    throw new RetrievalError("No readable text found.", 422)
  }
  const embeddings: number[][] = []
  if (provider === "local") {
    try {
      const { generateLocalEmbedding } =
        await import("@/lib/generate-local-embedding")
      // Bound memory on long documents and wait for each chunk to succeed.
      for (const input of inputs) {
        embeddings.push(await generateLocalEmbedding(input))
      }
    } catch {
      throw new RetrievalError(
        "Local embeddings failed. Check the model download or MENTOROS_EMBEDDING_CACHE.",
        503
      )
    }
  } else {
    const azure = profile.use_azure_openai
    const key = azure ? profile.azure_openai_api_key : profile.openai_api_key
    if (!key)
      throw new RetrievalError(
        "Configure the embedding API key or use local embeddings."
      )
    if (
      azure &&
      (!profile.azure_openai_endpoint || !profile.azure_openai_embeddings_id)
    ) {
      throw new RetrievalError(
        "Configure the Azure embedding endpoint and deployment."
      )
    }
    const base = profile.azure_openai_endpoint?.replace(/\/+$/, "")
    const client = new OpenAI(
      azure
        ? {
            apiKey: key,
            baseURL:
              base +
              "/openai/deployments/" +
              profile.azure_openai_embeddings_id,
            defaultQuery: { "api-version": "2023-12-01-preview" },
            defaultHeaders: { "api-key": key }
          }
        : {
            apiKey: key,
            organization: profile.openai_organization_id,
            baseURL: process.env.OPENAI_API_BASE || undefined
          }
    )
    try {
      const { data } = await client.embeddings.create({
        model: "text-embedding-3-small",
        encoding_format: "float",
        input: inputs
      })
      for (const row of data) {
        if (
          !Number.isInteger(row.index) ||
          row.index < 0 ||
          row.index >= inputs.length ||
          embeddings[row.index]
        ) {
          throw new Error("Invalid embedding order")
        }
        embeddings[row.index] = Array.from(row.embedding)
      }
    } catch {
      throw new RetrievalError(
        "The embedding service did not return a complete result.",
        502
      )
    }
  }
  if (!validVectors(embeddings, inputs.length)) {
    throw new RetrievalError("Incomplete or invalid embeddings.", 502)
  }
  return embeddings
}

export async function indexFile(
  file: LocalRow,
  chunks: FileItemChunk[],
  provider: Provider,
  profile: Tables<"profiles">
) {
  const embeddings = await embed(
    chunks.map(c => c.content),
    provider,
    profile
  )
  // No async gap between re-reading, checking the version and committing.
  const db = readDb()
  if (!replaceFileItems(db, file, chunks, provider, embeddings)) {
    throw new RetrievalError(
      "File changed during indexing. Reopen it and retry.",
      409
    )
  }
  writeDb(db)
  return new Response("Embed Successful")
}
