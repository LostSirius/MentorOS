// Production Next routes, an isolated local store, and no external API calls.
// The browser chooses a fixed model response before each serial user action.
const fs = require("node:fs")
const http = require("node:http")
const path = require("node:path")
const study = require("../fixtures/research-study.json")

const dir = path.resolve(__dirname, "../..")
const scratch = path.join(__dirname, "playwright/.cache")
fs.mkdirSync(scratch, { recursive: true })
process.chdir(fs.mkdtempSync(path.join(scratch, "session-")))
process.env.NODE_ENV = "production"
process.env.NEXT_TELEMETRY_DISABLED = "1"
process.env.OPENAI_API_KEY = "fixture-loopback"
process.env.SEMANTIC_SCHOLAR_API_KEY = ""

const rawFetch = global.fetch
global.fetch = async (input, init) => {
  const { hostname } = new URL(input.url || input)
  if (hostname === "127.0.0.1") return rawFetch(input, init)
  switch (hostname) {
    case "api.semanticscholar.org":
      return Response.json({ data: [study.paper] })
    case "api.crossref.org":
      return Response.json({ message: { items: [] } })
    case "api.openalex.org":
      return new Response("", { status: 429 })
    case "export.arxiv.org":
      return new Response("<feed></feed>")
    case "www.ebi.ac.uk":
      return Response.json({ resultList: { result: [] } })
    case "eutils.ncbi.nlm.nih.gov":
      return Response.json({ esearchresult: { idlist: [] } })
    case "doaj.org":
      return Response.json({ results: [] })
    case "dblp.org":
      return Response.json({ result: { hits: { hit: [] } } })
    default:
      throw new Error("Unexpected network request in offline test")
  }
}

async function run() {
  let handle, sample
  const server = http.createServer((req, res) => {
    if (req.url === "/v1/chat/completions") {
      req.resume()
      const content = JSON.stringify(study[sample])
      sample = undefined
      if (!content) return res.writeHead(400).end()
      res.writeHead(200, { "Content-Type": "application/json" })
      return res.end(
        JSON.stringify({
          choices: [{ message: { role: "assistant", content } }]
        })
      )
    }
    if (!handle) return res.writeHead(503).end()
    if (req.headers["x-study-sample"]) sample = req.headers["x-study-sample"]
    return handle(req, res)
  })
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve))
  const { port } = server.address()
  process.env.OPENAI_API_BASE = `http://127.0.0.1:${port}/v1`
  const app = require("next")({ dev: false, dir })
  await app.prepare()
  handle = app.getRequestHandler()
  console.log("Workspace running on " + port)
}

run().catch(error => {
  console.error(error)
  process.exit(1)
})
