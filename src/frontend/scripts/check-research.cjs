// Run after next build. Exercise the installed parsers and the SDK over
// loopback, away from the user's database and live providers.
const assert = require("node:assert/strict")
const fs = require("node:fs")
const http = require("node:http")
const os = require("node:os")
const path = require("node:path")
const { createRequire } = require("node:module")
const study = require("../__tests__/fixtures/research-study.json")

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject)
    server.listen(0, "127.0.0.1", () => {
      resolve("http://127.0.0.1:" + server.address().port)
    })
  })
}

// A one-page PDF with a real cross-reference table and selectable text.
function pdf() {
  const commands = "BT /F1 14 Tf 54 720 Td (Synthetic field log) Tj ET\n"
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + commands.length + " >>\nstream\n" + commands + "endstream"
  ]
  let text = "%PDF-1.4\n"
  let index = "xref\n0 6\n0000000000 65535 f \n"
  objects.forEach((object, i) => {
    index += String(text.length).padStart(10, "0") + " 00000 n \n"
    text += i + 1 + " 0 obj\n" + object + "\nendobj\n"
  })
  return (
    text +
    index +
    "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" +
    text.length +
    "\n%%EOF\n"
  )
}

async function docx() {
  // Use the zip writer already installed with the reader.
  const Zip = createRequire(require.resolve("mammoth"))("jszip")
  const zip = new Zip()
  zip.file(
    "[Content_Types].xml",
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
  )
  zip.file(
    "_rels/.rels",
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
  )
  zip.file(
    "word/document.xml",
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>合成记录 Synthetic field log</w:t></w:r></w:p></w:body></w:document>'
  )
  return zip.generateAsync({ type: "nodebuffer" })
}

async function check() {
  const parent = process.cwd()
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "mentoros-study-"))
  const calls = []
  const provider = http.createServer(async (req, res) => {
    const parts = []
    for await (const part of req) parts.push(part)
    const input = JSON.parse(Buffer.concat(parts).toString("utf8"))
    calls.push({
      path: req.url,
      procedure: req.headers["x-mentoros-procedure"],
      input
    })
    if (req.url === "/v1/embeddings" || req.url === "/openai/v1/embeddings") {
      res.writeHead(200, { "Content-Type": "application/json" })
      return res.end(
        JSON.stringify({
          data: input.input.map((_, index) => ({ index, embedding: [1, 0] }))
        })
      )
    }
    const anthropic = req.url === "/v1/messages"
    if (input.stream) {
      res.writeHead(200, { "Content-Type": "text/event-stream" })
      if (!anthropic)
        res.write(
          'data: {"choices":[{"index":0,"delta":{"role":"assistant"}}]}\n\ndata: {"choices":[]}\n\n'
        )
      for (const text of ["本地", "验证"]) {
        const chunk = anthropic
          ? {
              type: "content_block_delta",
              index: 0,
              delta: { type: "text_delta", text }
            }
          : { choices: [{ index: 0, delta: { content: text } }] }
        res.write(
          (anthropic ? "event: content_block_delta\n" : "") +
            "data: " +
            JSON.stringify(chunk) +
            "\n\n"
        )
      }
      if (input.model === "fixture-disconnected-stream") return res.end()
      if (input.model === "fixture-limited-stream") {
        res.write(
          anthropic
            ? 'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"max_tokens"}}\n\n'
            : 'data: {"choices":[{"index":0,"delta":{},"finish_reason":"length"}]}\n\n'
        )
      }
      return res.end(
        anthropic
          ? 'event: message_stop\ndata: {"type":"message_stop"}\n\n'
          : "data: [DONE]\n\n"
      )
    }
    const fail = input.model === "fixture-unavailable"
    const cut = input.model === "fixture-truncated"
    const content = JSON.stringify(study.evaluation)
    res.writeHead(fail ? 429 : 200, { "Content-Type": "application/json" })
    if (fail)
      return res.end(
        JSON.stringify({ error: { message: "PRIVATE_PROVIDER_RESPONSE" } })
      )
    res.end(
      JSON.stringify(
        anthropic
          ? {
              content: [{ type: "text", text: content }],
              stop_reason: cut ? "max_tokens" : "end_turn"
            }
          : {
              choices: [
                {
                  message: { role: "assistant", content },
                  finish_reason: cut ? "length" : "stop"
                }
              ]
            }
      )
    )
  })
  let server, app
  try {
    process.chdir(scratch)
    process.env.NODE_ENV = "production"
    process.env.NEXT_TELEMETRY_DISABLED = "1"
    const mock = await listen(provider)
    process.env.OPENAI_API_BASE = mock
    process.env.ANTHROPIC_BASE_URL = mock
    process.env.ANTHROPIC_API_KEY = "fake-anthropic-test"
    process.env.SUPERVISOR_SKILLS_BACKEND_URL = mock
    process.env.SUPERVISOR_SKILLS_API_KEY = "fake-local-test"
    process.env.OPENAI_API_KEY = "fake-local-test"
    process.env.AZURE_OPENAI_ENDPOINT = mock + "/"
    process.env.AZURE_OPENAI_API_KEY = "fake-local-azure"
    process.env.AZURE_GPT_35_TURBO_NAME = "conversation-deployment"
    process.env.AZURE_GPT_45_VISION_NAME = "vision-deployment"
    process.env.AZURE_EMBEDDINGS_NAME = "embedding-deployment"
    app = require("next")({ dev: false, dir: path.resolve(__dirname, "..") })
    await app.prepare()
    server = http.createServer(app.getRequestHandler())
    const url = await listen(server)
    async function post(route, body, status) {
      const response = await fetch(url + "/api/" + route, {
        method: "POST",
        body,
        redirect: "error",
        signal: AbortSignal.timeout(25000)
      })
      const data = await response.json()
      assert.equal(
        response.status,
        status,
        route + " " + JSON.stringify(data.message)
      )
      return data
    }

    async function extract(name, value, status = 200) {
      const body = new FormData()
      body.append("file", new Blob([value]), name)
      return post("extract-text", body, status)
    }
    assert.equal(
      (await extract("research.docx", await docx())).text,
      "合成记录 Synthetic field log"
    )
    assert.equal(
      (await extract("research.pdf", pdf())).text,
      "Synthetic field log"
    )
    assert.equal((await extract("broken.docx", "invalid", 422)).text, undefined)
    const clipped = await extract("notes.txt", "A".repeat(40001))
    assert.equal(clipped.truncated, true)
    assert.equal(clipped.text.length, 40000)

    const evaluate = (provider, model, status) =>
      post(
        "idea",
        JSON.stringify({
          phase: "evaluate",
          locale: "en",
          candidate: study.candidate,
          chatSettings: { model, temperature: 0 },
          provider
        }),
        status
      )
    for (const name of ["openai", "supervisor-skills"]) {
      const { card } = await evaluate(name, "fixture", 200)
      assert.equal(card.title, study.candidate.title)
      assert.equal(card.handoff, undefined)
      const { input, procedure, path } = calls.at(-1)
      assert.equal(path, "/v1/chat/completions")
      assert.equal(procedure, name === "openai" ? undefined : "supplied")
      assert.deepEqual(
        input.messages.map(m => m.role),
        ["system", "user"]
      )
      assert.equal(input.temperature, 0)
      assert.ok(input.messages[0].content.includes("F10"))
      assert.ok(!input.messages[0].content.includes(study.candidate.title))
      assert.ok(input.messages[1].content.includes(study.candidate.title))
    }
    await evaluate("openai", "o3-mini", 200)
    const reasoning = calls.at(-1).input
    assert.equal(reasoning.max_completion_tokens, 4096)
    assert.equal(reasoning.temperature, undefined)
    assert.equal(reasoning.max_tokens, undefined)
    await evaluate("anthropic", "claude-opus-4-7", 200)
    const anthropic = calls.at(-1)
    assert.equal(anthropic.path, "/v1/messages")
    assert.equal(anthropic.input.temperature, undefined)
    assert.ok(anthropic.input.system.includes("F10"))
    assert.deepEqual(
      anthropic.input.messages.map(m => m.role),
      ["user"]
    )
    for (const name of ["openai", "anthropic"]) {
      await evaluate(name, "fixture-truncated", 502)
    }
    const error = await evaluate("openai", "fixture-unavailable", 429)
    assert.ok(!JSON.stringify(error).includes("PRIVATE_PROVIDER_RESPONSE"))
    assert.equal(calls.length, 7)

    for (const [name, model] of [
      ["openai", "gpt-5-mini"],
      ["anthropic", "claude-opus-4-7"],
      ["supervisor-skills", "supervisor-skills"]
    ]) {
      const stream = await fetch(url + "/api/chat/" + name, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chatSettings: { model, temperature: 0 },
          messages: [{ role: "user", content: "First turn" }]
        }),
        signal: AbortSignal.timeout(20000)
      })
      assert.equal(stream.status, 200, name)
      assert.equal(await stream.text(), "本地验证")
      const { input } = calls.at(-1)
      assert.equal(input.model, model)
      assert.equal(input.messages.length, 1)
      assert.ok(JSON.stringify(input.messages).includes("First turn"))
      assert.equal(
        input.temperature,
        name === "supervisor-skills" ? 0 : undefined
      )
    }
    assert.equal(calls.length, 10)
    // Raw text clients still work above. The workspace must detect partial
    // output even when the upstream HTTP status is 200.
    for (const name of ["openai", "anthropic", "supervisor-skills"]) {
      for (const model of [
        "fixture-complete-stream",
        "fixture-disconnected-stream",
        "fixture-limited-stream"
      ]) {
        const response = await fetch(url + "/api/chat/" + name, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/x-ndjson"
          },
          body: JSON.stringify({
            chatSettings: { model, temperature: 0 },
            messages: [{ role: "user", content: "Streaming test" }]
          }),
          signal: AbortSignal.timeout(20000)
        })
        assert.equal(response.status, 200, name)
        assert.match(
          response.headers.get("content-type"),
          /^application\/x-ndjson/
        )
        const lines = (await response.text())
          .trim()
          .split("\n")
          .map(row => JSON.parse(row))
        assert.equal(
          lines
            .slice(0, -1)
            .map(row => row.message.content)
            .join(""),
          "本地验证"
        )
        assert.deepEqual(
          lines.at(-1),
          model === "fixture-complete-stream"
            ? { done: true }
            : { error: "incomplete" }
        )
      }
    }
    const workspaceId = "00000000-0000-4000-8000-000000000003"
    const user_id = "00000000-0000-4000-8000-000000000001"
    // Production file paths use IDs. A re-index reads the original bytes
    // regardless of name, suffix case, or an empty browser MIME type.
    async function storeFile(id, name, bytes) {
      const file_path = user_id + "/" + id
      const form = new FormData()
      form.set("bucket", "files")
      form.set("path", file_path)
      form.set("file", new Blob([bytes]), name)
      await post("local-storage", form, 200)
      const registered = await post(
        "local-db",
        JSON.stringify({
          table: "files",
          action: "rpc",
          rpcName: "register_file",
          rpcArgs: {
            workspaceId,
            file: { id, user_id, file_path, name, tokens: 0 }
          }
        }),
        200
      )
      assert.equal(registered.data, id)
    }
    async function reindex(id) {
      const form = new FormData()
      form.set("file_id", id)
      form.set("embeddingsProvider", "openai")
      const res = await fetch(url + "/api/retrieval/process", {
        method: "POST",
        body: form
      })
      assert.equal(res.status, 200, id + " " + (await res.text()))
    }
    for (const [id, name, bytes] of [
      ["doc", "实验记录.DOCX", await docx()],
      ["pdf", "实验记录.pdf", pdf()],
      ["md", "实验记录.markdown", "# Synthetic field log"]
    ]) {
      await storeFile(id, name, bytes)
      await reindex(id)
      assert.ok(
        calls.at(-1).input.input.join(" ").includes("Synthetic field log")
      )
    }
    const profileUpdate = await post(
      "local-db",
      JSON.stringify({
        table: "profiles",
        action: "update",
        data: { use_azure_openai: true },
        filters: [{ column: "user_id", value: user_id }]
      }),
      200
    )
    assert.equal(profileUpdate.error, null)
    await reindex("doc")
    assert.equal(calls.at(-1).path, "/openai/v1/embeddings")
    assert.equal(calls.at(-1).input.model, "embedding-deployment")
    await evaluate("openai", "gpt-3.5-turbo", 200)
    assert.equal(calls.at(-1).path, "/openai/v1/chat/completions")
    assert.equal(calls.at(-1).input.model, "conversation-deployment")
    const vision = await fetch(url + "/api/chat/azure", {
      method: "POST",
      body: JSON.stringify({
        chatSettings: { model: "gpt-4-vision-preview", temperature: 0 },
        messages: [{ role: "user", content: "Synthetic chat" }]
      })
    })
    assert.equal(vision.status, 200)
    assert.equal(await vision.text(), "本地验证")
    assert.equal(calls.at(-1).input.model, "vision-deployment")
    const prior = calls.length
    await evaluate("openai", "gpt-4o", 400)
    assert.equal(calls.length, prior)
    console.log(
      "Production PDF, DOCX, truncation, bundled procedures and local model transports passed."
    )
  } finally {
    server?.close()
    provider.close()
    await app?.close()
    process.chdir(parent)
    fs.rmSync(scratch, { recursive: true, force: true })
  }
}

check().catch(error => {
  console.error(error)
  process.exitCode = 1
})
