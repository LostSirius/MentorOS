/** @jest-environment node */
import {
  checkAgent,
  getBackendUrl,
  getServerBackendUrl
} from "../../lib/skills-backend"

describe("skills backend configuration", () => {
  const original = process.env

  beforeEach(() => {
    process.env = { ...original }
    delete process.env.SUPERVISOR_SKILLS_BACKEND_URL
    delete process.env.NEXT_PUBLIC_SUPERVISOR_SKILLS_BACKEND_URL
  })

  afterEach(() => {
    process.env = original
    jest.restoreAllMocks()
  })

  it("uses the local API on a Fetch-compatible port by default", () => {
    expect(getBackendUrl()).toBe("http://127.0.0.1:8000")
    expect(getServerBackendUrl()).toBe(getBackendUrl())
  })

  it("keeps the server URL separate from the public browser URL", () => {
    process.env.SUPERVISOR_SKILLS_BACKEND_URL = "http://backend:9000"
    process.env.NEXT_PUBLIC_SUPERVISOR_SKILLS_BACKEND_URL =
      "http://localhost:9001"
    expect(getServerBackendUrl()).toBe("http://backend:9000")
    expect(getBackendUrl()).toBe("http://localhost:9001")
  })

  it("normalizes copied URLs and empty overrides", () => {
    process.env.NEXT_PUBLIC_SUPERVISOR_SKILLS_BACKEND_URL =
      " http://localhost:8001/ "
    process.env.SUPERVISOR_SKILLS_BACKEND_URL = "  "
    expect(getBackendUrl()).toBe("http://localhost:8001")
    expect(getServerBackendUrl()).toBe("http://127.0.0.1:8000")
  })

  const available = { id: "review", available: true }
  const missing = { id: "draft", available: false }
  it.each([
    ["ready", [available]],
    ["partial", [available, missing]],
    ["empty", [missing]],
    ["empty", []],
    ["unavailable", [{ available: "true" }]],
    ["unavailable", [{ id: "", available: true }]],
    ["unavailable", null]
  ])("reports %s for catalog %j", async (expected, skills) => {
    jest.spyOn(global, "fetch").mockResolvedValue(Response.json({ skills }))
    expect(await checkAgent()).toBe(expected)
  })

  it("does not treat an HTTP error, timeout or malformed response as ready", async () => {
    jest
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(
        Response.json({ skills: [available] }, { status: 503 })
      )
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValueOnce(new Response("wrong endpoint"))
    for (let i = 0; i < 3; i++) expect(await checkAgent()).toBe("unavailable")
  })
})
