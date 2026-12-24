import { getBackendUrl, getServerBackendUrl } from "../../lib/skills-backend"

describe("skills backend configuration", () => {
  const original = process.env

  beforeEach(() => {
    process.env = { ...original }
    delete process.env.SUPERVISOR_SKILLS_BACKEND_URL
    delete process.env.NEXT_PUBLIC_SUPERVISOR_SKILLS_BACKEND_URL
  })

  afterEach(() => {
    process.env = original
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
})
