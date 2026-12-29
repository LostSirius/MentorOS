import type { Config } from "jest"
import nextJest from "next/jest.js"

const createJestConfig = nextJest({
  // Provide the path to your Next.js app to load next.config.js and .env files in your test environment
  dir: "./"
})

// Add any custom config to be passed to Jest
const config: Config = {
  coverageProvider: "v8",
  testEnvironment: "jsdom",
  transform: { "\\.md$": "<rootDir>/scripts/markdown-transform.cjs" },
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/$1" },
  // Playwright specs live here but are not Jest suites (missing @playwright/test in default install).
  testPathIgnorePatterns: [
    "/node_modules/",
    "<rootDir>/__tests__/playwright-test/"
  ]
}

// createJestConfig is exported this way to ensure that next/jest can load the Next.js config which is async
export default createJestConfig(config)
