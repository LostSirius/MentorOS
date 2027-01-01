// Run after next build. Always use an isolated database and loopback provider.
// Pass --offline-cache <folder> to exercise a local Transformers.js cache too.
const assert = require("node:assert/strict")
const fs = require("node:fs")
const http = require("node:http")
const os = require("node:os")
const path = require("node:path")

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject)
    server.listen(0, "127.0.0.1", () => {
      resolve("http://127.0.0.1:" + server.address().port)
    })
  })
}

async function check() {
  const cache = process.argv[2] === "--offline-cache" && process.argv[3]
  if (cache) process.env.MENTOROS_EMBEDDING_CACHE = path.resolve(cache)
  process.env.NODE_ENV = "production"
  process.env.NEXT_TELEMETRY_DISABLED = "1"
  process.env.OPENAI_API_KEY = "local-placeholder"
  const parent = process.cwd()
  const dir = path.resolve(__dirname, "..")
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "mentoros-files-"))
  const store = path.join(scratch, "data", "local-db.json")
  const user = "00000000-0000-4000-8000-000000000001"
  const file = id => ({
    id,
    name: id + ".txt",
    user_id: user,
    file_path: user + "/" + id
  })
  const files = [file("a"), file("b"), { ...file("c"), name: "c.docx" }]
  fs.mkdirSync(path.dirname(store))
  fs.writeFileSync(store, JSON.stringify({ files }))
  process.chdir(scratch)
  const state = () => JSON.parse(fs.readFileSync(store, "utf8"))
  let fail = false
  let requests = 0
  const api = http.createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const { input, encoding_format } = JSON.parse(Buffer.concat(chunks))
    if (encoding_format !== "float" || req.url !== "/v1/embeddings") {
      res.writeHead(400).end()
      return
    }
    requests++
    const data = input
      .map((s, index) => ({
        index,
        embedding: s.includes("orchard") ? [1, 0] : [0, 1]
      }))
      .reverse()
    res.writeHead(200, { "Content-Type": "application/json" })
    res.end(JSON.stringify({ data: fail ? [] : data }))
  })
  let server, app
  try {
    process.env.OPENAI_API_BASE = (await listen(api)) + "/v1"
    app = require("next")({ dev: false, dir })
    await app.prepare()
    server = http.createServer(app.getRequestHandler())
    const url = (await listen(server)) + "/api/"

    async function post(route, data, status = 200) {
      const form = data instanceof FormData
      const response = await fetch(url + route, {
        method: "POST",
        body: form ? data : JSON.stringify(data),
        headers: form ? {} : { "Content-Type": "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(60000)
      })
      const text = await response.text()
      assert.equal(response.status, status, route + " " + text.slice(0, 140))
      return text
    }
    const first = "Cherry orchard fruit"
    const second = "Planets astronomy telescope"
    for (const [id, text] of [
      ["a", first],
      ["b", second]
    ]) {
      const form = new FormData()
      form.set("bucket", "files")
      form.set("path", file(id).file_path)
      form.set("file", new Blob([text]), id + ".txt")
      await post("local-storage", form)
    }
    function index(id, provider, status) {
      const form = new FormData()
      form.set("file_id", id)
      form.set("embeddingsProvider", provider)
      return post("retrieval/process", form, status)
    }
    const query = (provider, ids, input, status) =>
      post(
        "retrieval/retrieve",
        {
          embeddingsProvider: provider,
          fileIds: ids,
          userInput: input,
          sourceCount: 1
        },
        status
      )

    await index("absent", "openai", 404)
    await index("a", "unknown", 400)
    assert.equal(requests, 0)
    for (const provider of cache ? ["openai", "local"] : ["openai"]) {
      const before = requests
      await index("a", provider)
      // A hit on one attachment cannot hide a missing index on another.
      await query(provider, ["a", "b"], first, 422)
      await index("b", provider)
      await index("b", provider)
      const response = JSON.parse(
        await query(provider, ["a", "b", "b"], second)
      )
      assert.equal(response.results.length, 1)
      assert.equal(response.results[0].file_id, "b")
      assert.ok(response.results[0].similarity > 0.9999)
      assert.ok(!JSON.stringify(response).includes("_embedding"))
      assert.equal(
        JSON.parse(await query(provider, ["a"], second)).results[0].content,
        first
      )
      if (provider === "local") {
        assert.equal(requests, before)
        assert.equal(state().file_items[0].local_embedding.length, 384)
      }
    }
    assert.equal(state().file_items.length, 2)
    const docx = {
      text: first.repeat(160) + "\n\n" + second.repeat(150),
      fileId: "c",
      fileExtension: "docx",
      embeddingsProvider: "openai"
    }
    await post("retrieval/process/docx", docx)
    const stored = state()
    const items = stored.file_items.filter(item => item.file_id === "c")
    assert.ok(items.length > 1)
    for (const item of items) {
      assert.equal(
        item.openai_embedding[0],
        item.content.includes("orchard") ? 1 : 0
      )
    }
    assert.equal(
      stored.files[2].tokens,
      items.reduce((n, item) => n + item.tokens, 0)
    )
    fail = true
    await index("b", "openai", 502)
    await post("retrieval/process/docx", { ...docx, text: "" }, 422)
    assert.deepEqual(state(), stored)
    console.log(
      "Upload, indexing, selection, re-indexing, DOCX text and rollback passed."
    )
    if (cache) console.log("Offline 384-dimensional embedding checks passed.")
  } finally {
    server?.close()
    api.close()
    await app?.close()
    process.chdir(parent)
    fs.rmSync(scratch, { recursive: true, force: true })
  }
}

check().catch(error => {
  console.error(error)
  process.exitCode = 1
})
