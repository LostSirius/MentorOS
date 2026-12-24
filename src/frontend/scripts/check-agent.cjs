// Invoked by scripts/check_agent.py with the temporary local server's port.
const assert = require("node:assert/strict")
const port = Number(process.argv[2])
assert(Number.isInteger(port) && port > 0 && port < 65536)
process.env.NEXT_PUBLIC_SUPERVISOR_SKILLS_BACKEND_URL = `http://127.0.0.1:${port}`

require("ts-node").register({
  transpileOnly: true,
  skipProject: true,
  compilerOptions: { module: "CommonJS", moduleResolution: "node" }
})
const { checkAgent, getBackendUrl } = require("../lib/skills-backend")
const {
  detectAndResolveSkill,
  fetchSkillSystemPrompt,
  resolveSkillPromptForMode
} = require("../lib/skill-resolver")

async function check() {
  assert.equal(await checkAgent(), "ready", "Bundled tools did not load")
  const response = await fetch(`${getBackendUrl()}/v1/skills`)
  const { skills } = await response.json()
  const prompts = new Map()
  for (const { id } of skills) {
    const prompt = await fetchSkillSystemPrompt(id)
    assert(
      prompt.includes("--- RESEARCH PROCEDURE ---"),
      `Missing procedure for ${id}`
    )
    prompts.set(id, prompt)
  }
  assert(prompts.size >= 14, "Expected all 14 bundled procedures")

  const detect = content => detectAndResolveSkill([{ role: "user", content }])
  const literature = await detect("文献综述")
  assert.equal(literature.canvasMode, "literature-review")
  assert(
    literature.systemPrompt === prompts.get("literature-review"),
    "Unexpected review prompt"
  )
  const canvas = await resolveSkillPromptForMode("literature-review")
  assert(canvas.includes(prompts.get("literature-review")))
  assert(canvas.includes(prompts.get("deep-research")))
  const polish = await detect("润色这段文字")
  assert(
    polish.systemPrompt === prompts.get("paper-polish"),
    "Local intent fallback failed"
  )
  assert.equal((await detect("Hello")).systemPrompt, "")
  console.log(
    `PASS · ${prompts.size} procedures · chat routing · canvas · local fallback`
  )
}

check().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
