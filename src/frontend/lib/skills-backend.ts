// Port 6000 is blocked by Fetch in both browsers and Node.js.
const DEFAULT_BACKEND_URL = "http://127.0.0.1:8000"

export function getBackendUrl() {
  return (
    process.env.NEXT_PUBLIC_SUPERVISOR_SKILLS_BACKEND_URL || DEFAULT_BACKEND_URL
  )
}

export function getServerBackendUrl() {
  return process.env.SUPERVISOR_SKILLS_BACKEND_URL || DEFAULT_BACKEND_URL
}
