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
    const keys = await (await fetch(url + "/api/keys")).json()
    assert.equal(keys.configured.anthropicModel, process.env.ANTHROPIC_MODEL)
    assert.equal(keys.configured.openaiProxy, true)
    assert.equal(keys.isUsingEnvKeyMap.openai, true)
    assert.equal(JSON.stringify(keys).includes(process.env.OPENAI_API_KEY), false)

    const result = await (await fetch(url + "/api/models/proxy")).json()
    assert.deepEqual(result.models, [
      { id: "local-test-model", name: "local-test-model" }
    ])
    console.log("Production runtime configuration and local model catalog passed.")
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
