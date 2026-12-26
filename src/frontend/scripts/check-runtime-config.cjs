// Run after next build. Both the app and the synthetic model catalog use loopback.
const assert = require("node:assert/strict")
const http = require("node:http")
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
  const catalog = http.createServer((req, res) => {
    res.writeHead(req.url === "/v1/models" ? 200 : 404, {
      "Content-Type": "application/json"
    })
    res.end(JSON.stringify({ data: [{ id: "local-test-model" }] }))
  })
  process.env.NODE_ENV = "production"
  process.env.NEXT_TELEMETRY_DISABLED = "1"
  process.env.OPENAI_API_BASE = await listen(catalog)
  process.env.OPENAI_API_KEY = "synthetic-for-loopback-only"
  process.env.ANTHROPIC_MODEL = "local-config-test"

  const next = require("next")
  const app = next({ dev: false, dir: path.resolve(__dirname, "..") })
  const server = http.createServer(app.getRequestHandler())
  try {
    await app.prepare()
    const url = await listen(server)
    const get = async path => {
      const response = await fetch(url + path, {
        signal: AbortSignal.timeout(30000),
        redirect: "error"
      })
      assert.equal(response.status, 200, path)
      return response
    }
    const keys = await (await get("/api/keys")).json()
    assert.equal(keys.configured.anthropicModel, process.env.ANTHROPIC_MODEL)
    assert.equal(keys.configured.openaiProxy, true)
    assert.equal(keys.isUsingEnvKeyMap.openai, true)
    assert.equal(
      JSON.stringify(keys).includes(process.env.OPENAI_API_KEY),
      false
    )

    const result = await (await get("/api/models/proxy")).json()
    assert.deepEqual(result.models, [
      { id: "local-test-model", name: "local-test-model" }
    ])
    // Receiving the response headers is insufficient: an unresolved
    // translation promise can keep a streamed layout open indefinitely.
    const workspace = "00000000-0000-4000-8000-000000000003"
    // The default English locale is served without a language prefix.
    const chat = "/" + workspace + "/chat"
    for (const route of ["/zh", chat, "/zh" + chat]) {
      const html = await (await get(route)).text()
      assert.match(html, /<\/html>\s*$/i, route)
      assert.doesNotMatch(
        html,
        /NEXT_HTTP_ERROR_FALLBACK|NEXT_NOT_FOUND|NEXT_REDIRECT/
      )
    }
    console.log("Production settings, local models and both locales passed.")
  } finally {
    server.close()
    catalog.close()
    await app.close()
  }
}

check().catch(error => {
  console.error(error)
  process.exitCode = 1
})
