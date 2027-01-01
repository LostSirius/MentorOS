import { expect, test, type Page } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { research as zh } from "../../../public/locales/zh/translation.json"

const origin = () => "http://127.0.0.1:" + process.env.MENTOROS_PORT
const workspaceId = "00000000-0000-4000-8000-000000000003"

// Use the offline server's isolated database for every write and reload.
// Only provider and embedding responses are controlled by the test.
async function setup(page: Page, proxy = false) {
  const errors: string[] = []
  const calls: {
    model: string
    messages: { role: string; content: unknown }[]
  }[] = []
  const flags = {
    reject: false,
    index: true,
    catalog: Promise.resolve(),
    stream: null as Promise<boolean> | null
  }
  let indexes = 0
  page.on("pageerror", error => errors.push(error.message))
  await page.route("**/*", async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== origin()) return route.abort()
    if (
      !url.pathname.startsWith("/api/") ||
      ["/api/local-db", "/api/local-storage"].includes(url.pathname)
    )
      return route.continue()
    if (url.pathname === "/api/keys")
      return route.fulfill({
        json: {
          isUsingEnvKeyMap: proxy ? { openai: true } : {},
          configured: { openaiProxy: proxy }
        }
      })
    if (url.pathname === "/api/models/proxy") {
      await flags.catalog
      return route.fulfill({
        json: {
          models: [{ id: "fixture-vision", name: "Fixture Vision" }]
        }
      })
    }
    if (url.pathname === "/api/chat/openai") {
      const { chatSettings, messages } = request.postDataJSON()
      calls.push({ model: chatSettings.model, messages })
      if (flags.stream) {
        if (request.headers().accept !== "application/x-ndjson")
          errors.push("Missing stream negotiation")
        const complete = await flags.stream
        const chunk = {
          message: { content: complete ? "Complete answer" : "Partial answer" },
          done: false
        }
        return route.fulfill({
          contentType: "application/x-ndjson",
          body:
            JSON.stringify(chunk) +
            "\n" +
            JSON.stringify(
              complete ? { done: true } : { error: "incomplete" }
            ) +
            "\n"
        })
      }
      if (flags.reject)
        return route.fulfill({ status: 429, json: { message: "Rate limited" } })
      return route.fulfill({
        contentType: "text/plain",
        body: "Reply " + calls.length
      })
    }
    if (url.pathname === "/api/retrieval/process") {
      indexes++
      // A failed upload still exists in the local store for an explicit retry.
      return route.fulfill({
        status: flags.index ? 200 : 502,
        body: "Index fixture"
      })
    }
    if (url.pathname === "/api/retrieval/retrieve") {
      return route.fulfill({
        json: { results: [] },
        status: flags.index ? 200 : 422
      })
    }
    errors.push("Unexpected " + url.pathname)
    return route.abort()
  })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto(origin() + "/zh/" + workspaceId + "/chat")
  const chat = page.locator("#chat-panel")
  const editor = chat.getByRole("textbox", { name: zh.load.message })
  await expect(editor).toBeVisible()
  const model = chat.locator(".chat-model")
  const choose = async (name: string) => {
    await model.click()
    await page.locator(".model-selector").click()
    await page.getByRole("searchbox", { name: zh.ui.searchModel }).fill(name)
    await page
      .locator(".model-option")
      .filter({ hasText: name })
      .first()
      .click()
    await expect(page.locator(".model-selector")).toContainText(name)
    await page.keyboard.press("Escape")
    await expect(model).toHaveAttribute("aria-expanded", "false")
    await expect(model).toContainText(name)
  }
  const attach = chat.locator(".chat-composer input[type=file]")
  const dialog = page.getByRole("dialog")
  const saveKey = async (value: string) => {
    await chat
      .getByRole("button", { name: zh.settings.tabKeys, exact: true })
      .click()
    await dialog.getByLabel("OpenAI API Key", { exact: true }).fill(value)
    await dialog
      .getByRole("button", { name: zh.settings.save, exact: true })
      .click()
    await expect(dialog).toBeHidden()
  }
  return {
    chat,
    editor,
    model,
    choose,
    attach,
    dialog,
    saveKey,
    errors,
    flags,
    calls,
    indexes: () => indexes
  }
}

test("saving and removing a local OpenAI key immediately updates the picker without a reload", async ({
  page
}) => {
  const { model, editor, saveKey, errors, calls } = await setup(page)
  await editor.fill("Keep my draft")
  await saveKey("offline-only-fixture")
  await model.click()
  await expect(page.locator(".model-selector")).toContainText("GPT-4o")
  await page.keyboard.press("Escape")
  await saveKey("")
  await model.click()
  await expect(page.locator(".model-unavailable")).toHaveText(zh.ui.unlock)
  await page.keyboard.press("Escape")
  await expect(editor).toHaveValue("Keep my draft")
  expect(calls).toEqual([])
  expect(errors).toEqual([])
})

test("a dynamic vision model, a text-only switch, a rejected turn and a reload preserve attachments", async ({
  page
}) => {
  const { model, editor, attach, chat, choose, calls, flags, errors } =
    await setup(page, true)
  await choose("Fixture Vision")
  await expect(attach).toHaveAttribute("accept", /image\//)
  const png = await page.evaluate(() =>
    document.createElement("canvas").toDataURL()
  )
  await attach.setInputFiles({
    name: "view.png",
    mimeType: "image/png",
    buffer: Buffer.from(png.split(",")[1], "base64")
  })
  const preview = chat.locator("#chat-attachments img")
  await expect(preview).toHaveCount(1)
  await editor.fill("Inspect")
  await choose("o3-mini")
  await expect(attach).not.toHaveAttribute("accept", /image\//)
  await editor.press("Enter")
  await expect(
    page.getByText(zh.ui.files.imageUnavailable, { exact: true })
  ).toBeVisible()
  await expect(editor).toHaveValue("Inspect")
  await expect(preview).toHaveCount(1)
  expect(calls).toEqual([])
  await choose("Fixture Vision")
  flags.reject = true
  await editor.press("Enter")
  await expect(
    page
      .locator("[data-sonner-toast]")
      .getByText("Rate limited", { exact: true })
  ).toBeVisible()
  await expect(editor).toHaveValue("Inspect")
  await expect(preview).toHaveCount(1)
  flags.reject = false
  await editor.press("Enter")
  await expect(page).toHaveURL(/\/chat\/[^/]+$/)
  await expect(chat.getByText("Reply 2", { exact: true })).toBeVisible()
  const expected = [
    { type: "text", text: "Inspect" },
    { type: "image_url", image_url: { url: png } }
  ]
  expect(calls[1].model).toBe("fixture-vision")
  expect(calls[1].messages.at(-1)?.content).toEqual(expected)
  await page.reload()
  await expect(model).toContainText("Fixture Vision")
  await choose("GPT-4o Mini")
  await editor.fill("Continue")
  await editor.press("Enter")
  await expect(chat.getByText("Reply 3", { exact: true })).toBeVisible()
  await expect(chat.locator(".chat-submit")).toBeDisabled()
  expect(calls[2].messages.find(item => item.role === "user")?.content).toEqual(
    expected
  )
  expect(calls[2].model).toBe("gpt-4o-mini")
  await page.reload()
  await expect(model).toContainText("GPT-4o Mini")
  await expect(chat.getByText("Reply 3", { exact: true })).toBeVisible()
  expect(errors).toEqual([])
})

test("incomplete replies preserve the question and a newer draft, then retry only once", async ({
  page
}) => {
  const { editor, chat, calls, flags, errors } = await setup(page, true)
  let finish!: (ok: boolean) => void
  flags.stream = new Promise<boolean>(resolve => {
    finish = resolve
  })
  try {
    await editor.fill("Original question")
    await editor.press("Enter")
    await expect.poll(() => calls.length).toBe(1)
    await editor.fill("Newer draft")
  } finally {
    finish(false)
  }
  await expect(
    page
      .locator("[data-sonner-toast]")
      .getByText(zh.load.incompleteReply, { exact: true })
  ).toBeVisible()
  await expect(editor).toHaveValue("Original question\nNewer draft")
  await expect(chat.getByText("Partial answer", { exact: true })).toHaveCount(0)
  await expect(page).toHaveURL(/\/chat$/)
  flags.stream = Promise.resolve(true)
  await editor.fill("Original question")
  await editor.press("Enter")
  await expect(page).toHaveURL(/\/chat\/[^/]+$/)
  await page.reload()
  await expect(
    chat.getByRole("paragraph").filter({ hasText: /^Original question$/ })
  ).toHaveCount(1)
  await expect(chat.getByText("Complete answer", { exact: true })).toBeVisible()
  await expect(chat.getByText("Partial answer", { exact: true })).toHaveCount(0)
  expect(calls).toHaveLength(2)
  expect(calls[1].messages.filter(item => item.role === "user")).toHaveLength(1)
  expect(errors).toEqual([])
})

test("a restored model can finish loading after send and a cancelled turn stays cancelled", async ({
  page
}) => {
  const { editor, model, choose, chat, flags, calls, errors } = await setup(
    page,
    true
  )
  await choose("Fixture Vision")
  await editor.fill("First")
  await editor.press("Enter")
  await expect(page).toHaveURL(/\/chat\/[^/]+$/)
  const submit = chat.locator(".chat-submit")
  let release!: () => void
  flags.catalog = new Promise<void>(resolve => {
    release = resolve
  })
  try {
    await page.reload()
    await expect(chat.getByText("Reply 1", { exact: true })).toBeVisible()
    await editor.fill("Wait for discovery")
    await editor.press("Enter")
    await expect(submit).toHaveAccessibleName(zh.load.stop)
    await submit.click()
    await expect(editor).toHaveValue("Wait for discovery")
    await expect(submit).toHaveAccessibleName(zh.load.send)
    await editor.fill("Send this once")
    await editor.press("Enter")
    await expect(submit).toHaveAccessibleName(zh.load.stop)
    expect(calls).toHaveLength(1)
  } finally {
    release()
  }
  await expect(model).toContainText("Fixture Vision")
  await expect(chat.getByText("Reply 2", { exact: true })).toBeVisible()
  await expect(submit).toBeDisabled()
  expect(calls).toHaveLength(2)
  expect(calls[1].model).toBe("fixture-vision")
  expect(calls[1].messages.at(-1)?.content).toEqual("Send this once")
  expect(errors).toEqual([])
})

test("index recovery, original file name and persistent detach work with local storage", async ({
  page
}, testInfo) => {
  const { model, editor, attach, chat, dialog, calls, flags, indexes, errors } =
    await setup(page, true)
  await model.click()
  await page.getByRole("button", { name: zh.ui.advanced }).click()
  await page.locator(".chat-options [role=combobox]").click()
  await page.getByRole("option", { name: zh.ui.local, exact: true }).click()
  await page.keyboard.press("Escape")
  flags.index = false
  const suffix = `实验记录-${testInfo.project.name}-${testInfo.repeatEachIndex}`
  const name = suffix + " α.markdown"
  const bytes = Buffer.from("# Stored sample")
  const accepted = (await attach.getAttribute("accept"))?.split(",")
  expect(accepted).toEqual(
    expect.arrayContaining([".md", ".markdown", ".docx", ".pdf"])
  )
  await attach.setInputFiles({
    name,
    mimeType: "application/octet-stream",
    buffer: bytes
  })
  const document = chat
    .locator("#chat-attachments")
    .getByTitle(name, { exact: true })
  await expect(document).toBeEnabled()
  await editor.fill("Read my document")
  await editor.press("Enter")
  await expect(editor).toHaveValue("Read my document")
  await expect(
    page.getByText(zh.load.indexMissing, { exact: true }).first()
  ).toBeVisible()
  expect(calls).toEqual([])
  await chat.getByRole("button", { name: zh.ui.files.setting }).click()
  flags.index = true
  await dialog.getByRole("button", { name: zh.ui.files.reindex }).click()
  await expect(dialog.getByText(zh.ui.files.indexDone)).toBeVisible()
  expect(indexes()).toEqual(2)
  await dialog.getByRole("button", { name: zh.ui.files.done }).click()
  await editor.press("Enter")
  await expect(page).toHaveURL(/\/chat\/[^/]+$/)
  await page.reload()
  await expect(document).toBeEnabled()
  // A missing file must not turn into a download of a JSON error page.
  await page.route(
    "**/api/local-storage?bucket=files&**",
    route => route.fulfill({ status: 404, json: { error: "not found" } }),
    { times: 1 }
  )
  await document.click()
  await expect(
    page.getByText(zh.ui.files.fileMissing, { exact: true }).first()
  ).toBeVisible()
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    document.click()
  ])
  expect(download.suggestedFilename()).toEqual(name)
  expect(await readFile(await download.path())).toEqual(bytes)
  await chat
    .getByRole("button", { name: zh.ui.files.remove + " · " + name })
    .click()
  await expect(document).toHaveCount(0)
  await page.reload()
  await expect(chat.getByText("Reply 1", { exact: true })).toBeVisible()
  await expect(document).toHaveCount(0)
  const options = chat.getByRole("group", { name: zh.ui.files.picker })
  const choice = options.getByRole("button", { name, exact: true })
  for (const text of ["C#", "https://example.invalid/#ref", "##"]) {
    await editor.fill(text)
    await expect(options).toBeHidden()
  }
  await editor.fill("#未匹配的文件")
  await expect(options.getByRole("status")).toHaveText(zh.ui.files.noMatch)
  await editor.press("Escape")
  await expect(options).toBeHidden()
  await expect(editor).toHaveValue("#未匹配的文件")
  await editor.fill("请核对#" + suffix)
  await expect(choice).toBeVisible()
  await editor.press("ArrowUp")
  await expect(choice).toBeFocused()
  await choice.press("Escape")
  await expect(options).toBeHidden()
  await expect(editor).toBeFocused()
  await editor.fill("保留草稿 #" + suffix)
  await editor.press("Tab")
  await expect(choice).toBeFocused()
  await choice.press("Enter")
  await expect(document).toBeEnabled()
  await expect(editor).toBeFocused()
  await expect(editor).toHaveValue("保留草稿 ")
  expect(calls).toHaveLength(1)
  expect(errors).toEqual([])
})
