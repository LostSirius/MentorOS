/** @jest-environment jsdom */
import {
  DEFAULT_IMAGE_GEN_SETTINGS,
  IMAGE_GEN_STORAGE_KEY,
  isImageGenConfigured,
  loadImageGenSettings,
  saveImageGenSettings
} from "@/lib/image-gen-settings"

const legacy = "scholar-canvas-image-gen-v1"
const existing = {
  baseUrl: "https://images.example.invalid/v1",
  apiKey: "test-key",
  model: "dall-e-3",
  size: "1792x1024"
}
afterEach(() => {
  jest.restoreAllMocks()
  localStorage.removeItem(legacy)
  localStorage.removeItem(IMAGE_GEN_STORAGE_KEY)
})

it("keeps an existing image endpoint, model and size during migration", () => {
  localStorage.setItem(legacy, JSON.stringify(existing))
  expect(loadImageGenSettings()).toEqual(existing)
  expect(loadImageGenSettings()).toEqual(existing)
  expect(localStorage.getItem(legacy)).toBeNull()
  expect(isImageGenConfigured(existing)).toBe(true)
})

it.each(["baseUrl", "model", "apiKey"])(
  "keeps an intentionally cleared %s empty after a reload",
  field => {
    const changed = { ...existing, [field]: "" }
    saveImageGenSettings(changed)
    expect(loadImageGenSettings()).toEqual(changed)
    expect(isImageGenConfigured(loadImageGenSettings())).toBe(false)
  }
)

it("leaves a damaged settings record untouched and reports blocked storage to the form", () => {
  localStorage.setItem(IMAGE_GEN_STORAGE_KEY, "{invalid")
  expect(loadImageGenSettings()).toEqual(DEFAULT_IMAGE_GEN_SETTINGS)
  expect(localStorage.getItem(IMAGE_GEN_STORAGE_KEY)).toBe("{invalid")
  jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked")
  })
  expect(() => saveImageGenSettings(existing)).toThrow("blocked")
})
