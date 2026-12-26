import { pipeline } from "@xenova/transformers"

function loadExtractor() {
  const cache = process.env.MENTOROS_EMBEDDING_CACHE?.trim()
  return pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", {
    ...(cache ? { cache_dir: cache, local_files_only: true } : {})
  })
}

// Concurrent uploads share one model load. A failed download can be retried.
let extractor: ReturnType<typeof loadExtractor> | undefined

export async function generateLocalEmbedding(content: string) {
  extractor ??= loadExtractor().catch(error => {
    extractor = undefined
    throw error
  })
  const embed = await extractor
  const output = await embed(content, { pooling: "mean", normalize: true })
  return Array.from(output.data, Number)
}
