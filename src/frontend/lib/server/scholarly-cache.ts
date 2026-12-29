import type { ScholarlyPaper } from "./scholarly-records"

const HOUR = 60 * 60 * 1000
const MAX_ENTRIES = 96
const MAX_RECORD_CHARS = 150_000

// Single-user server, bounded process-local cache. Store public records only,
// before merging or attaching private notes. Failures and empty responses are
// retried on the next run. A refresh evicts a hit even if the new request fails.
export const scholarlyCache = new Map<
  string,
  { rows: ScholarlyPaper[]; time: number }
>()

export async function readIndex(
  source: string,
  query: string,
  count: number,
  refresh: boolean,
  fetchRows: () => Promise<ScholarlyPaper[]>
) {
  const key = JSON.stringify([source, query, count])
  const entry = scholarlyCache.get(key)
  if (entry) {
    const age = Date.now() - entry.time
    if (!refresh && age >= 0 && age < HOUR) {
      return { rows: entry.rows, cachedAt: new Date(entry.time).toISOString() }
    }
    scholarlyCache.delete(key)
  }

  const rows = await fetchRows()
  if (
    rows.length &&
    key.length <= 2048 &&
    JSON.stringify(rows).length <= MAX_RECORD_CHARS
  ) {
    if (scholarlyCache.size >= MAX_ENTRIES) {
      const oldest = scholarlyCache.keys().next()
      if (!oldest.done) scholarlyCache.delete(oldest.value)
    }
    scholarlyCache.set(key, { rows, time: Date.now() })
  }
  return { rows }
}
