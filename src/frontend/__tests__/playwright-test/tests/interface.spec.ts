import { expect, test, type Page } from "@playwright/test"
import sample from "../../../../../docs/examples/mentoros-demo.json"
import { research as en } from "../../../public/locales/en/translation.json"
import {
  research as zh,
  pet
} from "../../../public/locales/zh/translation.json"

const workspace = "00000000-0000-4000-8000-000000000003"
const origin = () => "http://127.0.0.1:" + process.env.MENTOROS_PORT
const controls = (page: Page) => {
  const bar = page.locator("header.workspace-bar")
  const chat = page.locator("#chat-panel")
  const editor = chat.getByRole("textbox", { name: zh.load.message })
  const research = page.locator("#research-panel")
  return { bar, chat, editor, research }
}

// Only the local data store can receive real requests. A visible API key in
// this fixture is a provider availability flag, never an actual credential.
async function open(
  page: Page,
  models = false,
  path = "/zh/" + workspace + "/chat"
) {
  const errors: string[] = []
  page.on("pageerror", error => errors.push(error.message))
  await page.route("**/*", route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin()) return route.abort()
    if (!url.pathname.startsWith("/api/") || url.pathname === "/api/local-db")
      return route.continue()
    if (route.request().method() === "POST") {
      errors.push("Unexpected POST " + url.pathname)
      return route.abort()
    }
    return route.fulfill({
      json: {
        isUsingEnvKeyMap: models ? { openai: true } : {},
        models: [],
        data: [],
        configured: {}
      }
    })
  })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto(origin() + path)
  await expect(controls(page).editor).toBeVisible()
  return errors
}

test("the local guide opens from settings and keeps desktop and phone controls usable", async ({
  page
}) => {
  const errors = await open(page, false, "/zh/setup")
  const { bar, chat, research } = controls(page)
  await bar.getByRole("button", { name: zh.ui.help }).click()
  const link = page.getByRole("link", { name: zh.ui.guide })
  await expect(link).toHaveAttribute("target", "_blank")
  await expect(link).toHaveAttribute("href", "/zh/help")
  await page.keyboard.press("Escape")
  await page.setViewportSize({ width: 320, height: 700 })
  // Let the compact layout replace the desktop split before using its toolbar.
  await expect(chat).toBeHidden()
  await research.getByRole("button", { name: zh.settings.tabKeys }).click()
  const guide = page.getByRole("link", { name: zh.ui.guide })
  await expect(guide).toBeVisible()
  await page.goto(origin() + (await guide.getAttribute("href")))
  await expect(
    page.getByRole("heading", { name: zh.ui.handbook.title })
  ).toBeVisible()
  await expect(page.getByRole("listitem")).toHaveCount(3)
  await page.getByRole("button", { name: zh.ui.language }).click()
  await page.getByRole("button", { name: /English/ }).click()
  await expect(page.getByText(en.ui.handbook.steps[1])).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320
  )
  await page.getByRole("link", { name: en.ui.handbook.home }).click()
  await expect(page.locator("#research-heading-literature")).toBeVisible()
  await expect(page.locator("html")).toHaveAttribute("lang", "en")
  expect(errors).toEqual([])
})

test("the built-in sample is read-only until confirmed and restores as a separate copy", async ({
  page
}) => {
  const errors = await open(page, false, "/zh/" + workspace)
  const { bar, research, editor } = controls(page)
  const topic = research.getByLabel(zh.ui.topic, { exact: true })
  await topic.fill("My unsaved study")
  await editor.fill("My unsent question")
  const archives = () =>
    page.evaluate(() =>
      JSON.parse(localStorage.getItem("mentoros-archives-v1") || "[]")
    )
  await bar.getByRole("button", { name: zh.nav.settings }).click()
  const sheet = page.getByRole("dialog")
  await sheet.getByRole("tab", { name: zh.settings.tabBackup }).click()
  const preview = sheet.getByRole("button", { name: zh.ui.samplePreview })
  const confirm = sheet.getByRole("button", {
    name: zh.settings.backup.confirm
  })
  await preview.click()
  await expect(sheet.getByRole("group", { name: sample.title })).toBeFocused()
  expect(await archives()).toEqual([])
  await sheet
    .getByRole("button", { name: zh.settings.cancel, exact: true })
    .click()
  await expect(confirm).toBeHidden()
  expect(await archives()).toEqual([])
  await preview.click()
  await confirm.click()
  await expect(confirm).toBeHidden()
  const copies = await archives()
  expect(copies).toHaveLength(1)
  expect(copies[0].snapshot).toEqual(sample.snapshot)
  await page.keyboard.press("Escape")
  await expect(sheet).toBeHidden()
  await expect(topic).toHaveValue("My unsaved study")
  await expect(editor).toHaveValue("My unsent question")
  // Explicit English links must not change the numeric loopback origin.
  // localhost has different browser storage even when it is the same server.
  const english = origin() + "/en/" + workspace + "/chat"
  await page.goto(english)
  await expect(page).toHaveURL(english)
  await expect(
    controls(page).chat.getByRole("textbox", { name: en.load.message })
  ).toBeVisible()
  expect(await archives()).toEqual(copies)
  await page.goto(origin() + "/zh/" + workspace + "/chat")
  await expect(editor).toBeVisible()
  expect(await archives()).toEqual(copies)
  expect(errors).toEqual([])
})

test("the desktop companion keeps keyboard focus and preserves a chosen name", async ({
  page
}) => {
  const errors = await open(page)
  const trigger = page.getByRole("button", {
    name: new RegExp(pet.openDossier)
  })
  await trigger.press("Enter")
  const panel = page.getByRole("dialog")
  const close = panel.getByRole("button", { name: pet.closeDossier })
  await expect(close).toBeFocused()
  await page.keyboard.press("Shift+Tab")
  await expect
    .poll(() => panel.evaluate(el => el.contains(document.activeElement)))
    .toBe(true)
  const name = panel.getByLabel(pet.nameLabel, { exact: true })
  await name.fill("星河")
  await name.dispatchEvent("keydown", { key: "Enter", isComposing: true })
  await expect(panel.getByRole("heading", { name: "星河" })).toHaveCount(0)
  await name.press("Enter")
  await expect(panel.getByRole("heading", { name: "星河" })).toBeVisible()
  await panel.getByRole("button", { name: "Gemini" }).click()
  await expect(panel.getByRole("button", { name: "Gemini" })).toHaveAttribute(
    "aria-pressed",
    "true"
  )
  await panel.getByRole("button", { name: pet.skinFollowModel }).click()
  await page.keyboard.press("Escape")
  await expect(panel).toBeHidden()
  await expect(trigger).toBeFocused()
  await page.reload()
  await expect(trigger).toHaveAccessibleName(new RegExp("星河"))
  expect(errors).toEqual([])
})

test("layout, language and contextual questions keep unsent work intact", async ({
  page
}) => {
  const errors = await open(page)
  const { bar, chat, editor, research } = controls(page)
  await research.locator(".search-examples button").first().click()
  const topic = research.getByLabel(zh.ui.topic, { exact: true })
  await expect(topic).toBeFocused()
  await topic.fill("Research notes")
  await research.getByTitle(zh.modules.idea.label, { exact: true }).click()
  const idea = research.getByLabel(zh.ui.ideaSeed)
  await idea.fill("Draft proposal")
  await editor.fill("Please check this")
  const question = zh.ui.prompts.idea[0]
  await chat.getByRole("button", { name: question }).click()
  await expect(editor).toBeFocused()
  const draft = "Please check this\n" + question
  await expect(editor).toHaveValue(draft)
  await bar.getByRole("button", { name: zh.load.chatTab, exact: true }).click()
  await expect(research).toBeHidden()
  await bar
    .getByRole("button", { name: zh.load.researchTab, exact: true })
    .click()
  await expect(chat).toBeHidden()
  await bar.getByRole("button", { name: zh.ui.split }).click()

  await bar.getByRole("button", { name: zh.ui.language }).click()
  await bar.getByRole("button", { name: /English/ }).click()
  await expect(research.getByLabel(en.ui.ideaSeed)).toHaveValue(
    "Draft proposal"
  )
  await expect(chat.getByLabel(en.load.message, { exact: true })).toHaveValue(
    draft
  )
  await expect(page.locator("html")).toHaveAttribute("lang", "en")
  await bar.getByRole("button", { name: en.ui.language }).click()
  await bar.getByRole("button", { name: /中文/ }).click()
  await expect(idea).toHaveValue("Draft proposal")
  await page.setViewportSize({ width: 320, height: 690 })
  await research.getByLabel(zh.load.module).selectOption("literature")
  await expect(topic).toHaveValue("Research notes")
  await bar.getByRole("button", { name: zh.load.chatTab, exact: true }).click()
  await expect(editor).toHaveValue(draft)
  expect(errors).toEqual([])
})

test("model search, assistant controls and profile are usable on a narrow screen", async ({
  page
}) => {
  const errors = await open(page, true)
  const { bar, chat } = controls(page)
  await page.setViewportSize({ width: 320, height: 720 })
  await bar.getByRole("button", { name: zh.load.chatTab, exact: true }).click()
  await chat.locator(".chat-model").click()
  await page
    .getByRole("button", { name: new RegExp(zh.ui.chooseModel) })
    .click()
  const search = page.getByRole("searchbox", { name: zh.ui.searchModel })
  await expect(search).toBeFocused()
  await search.fill("unknown fixture")
  await expect(page.getByText(zh.ui.noModel)).toBeVisible()
  await search.fill("gpt-4o")
  const options = page.locator(".model-option")
  await expect(options.first()).toBeVisible()
  await search.press("ArrowDown")
  await expect(options.first()).toBeFocused()
  await page.keyboard.press("ArrowUp")
  await expect(search).toBeFocused()
  const option = page.locator('.model-option[aria-pressed="false"]').first()
  const name = await option.innerText()
  await option.press("Enter")
  await expect(page.locator(".model-selector")).toContainText(name)
  await page.getByRole("button", { name: zh.ui.advanced }).click()
  await expect(
    page.getByRole("slider", { name: zh.ui.parameters.temperature })
  ).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(chat.locator(".chat-model")).toContainText(name)
  await chat.getByRole("button", { name: zh.settings.tabKeys }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("tab", { name: zh.settings.tabAccount }).click()
  await expect(dialog.getByLabel(zh.settings.picture)).toBeVisible()
  await dialog.getByRole("tab", { name: zh.settings.tabBackup }).click()
  await dialog.getByRole("button", { name: zh.ui.close, exact: true }).click()
  await expect(dialog).toBeHidden()
  expect(errors).toEqual([])
})

test("previews are read-only until saved and removing an image keeps its sibling", async ({
  page
}) => {
  const errors = await open(page)
  const { chat } = controls(page)
  const raw = await page.evaluate(() => {
    const canvas = document.createElement("canvas")
    canvas.width = 900
    canvas.height = 450
    const brush = canvas.getContext("2d")!
    brush.fillStyle = "#127a81"
    brush.fillRect(0, 0, 900, 450)
    return canvas.toDataURL().split(",")[1]
  })
  const attachments = chat.locator("#chat-attachments")
  for (const name of ["first.png", "second.png"]) {
    await chat.locator(".chat-composer input[type=file]").setInputFiles({
      name,
      mimeType: "image/png",
      buffer: Buffer.from(raw, "base64")
    })
    await expect(
      attachments.getByRole("button", { name: zh.ui.files.open + " · " + name })
    ).toBeVisible()
  }

  const first = attachments.getByRole("button", {
    name: zh.ui.files.open + " · first.png"
  })
  const preview = page.getByRole("dialog")
  const submit = preview.getByRole("button", { name: zh.ui.files.save })
  const undo = preview.getByRole("button", { name: zh.ui.files.undo })
  const draw = async () => {
    const canvas = preview.locator("canvas")
    await expect(canvas).toHaveAttribute("width", "900")
    const bounds = (await canvas.boundingBox())!
    await page.mouse.move(bounds.x + 24, bounds.y + 20)
    await page.mouse.down()
    await page.mouse.move(bounds.x + 98, bounds.y + 75, { steps: 5 })
    await page.mouse.up()
    await expect(submit).toBeEnabled()
  }
  const url = await first.locator("img").getAttribute("src")
  await first.click()
  await draw()
  await undo.click()
  await expect(submit).toBeDisabled()
  await draw()
  await page.keyboard.press("Escape")
  await expect(preview).toBeHidden()
  expect(await first.locator("img").getAttribute("src")).toBe(url)
  await first.click()
  await draw()
  await submit.click()
  await expect(preview).toBeHidden()
  expect(await first.locator("img").getAttribute("src")).not.toBe(url)
  expect(await attachments.locator("img").last().getAttribute("src")).toBe(url)
  await attachments
    .getByRole("button", { name: zh.ui.files.remove + " · first.png" })
    .click()
  await expect(attachments.locator("img")).toHaveCount(1)
  await expect(
    attachments.getByRole("button", { name: /second\.png/ }).first()
  ).toBeVisible()
  expect(errors).toEqual([])
})

test("a typed voice note appends to the draft without microphone access or a send", async ({
  page
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "SpeechRecognition", { value: undefined })
    Object.defineProperty(window, "webkitSpeechRecognition", {
      value: undefined
    })
  })
  const errors = await open(page)
  const { chat, editor } = controls(page)
  await editor.fill("Existing")
  await chat.getByRole("button", { name: zh.ui.voice.open }).click()
  const notes = page.getByRole("dialog", { name: zh.ui.voice.open })
  await notes
    .getByRole("textbox", { name: zh.ui.voice.note })
    .fill("Review evidence")
  await notes.getByRole("button", { name: zh.ui.voice.add }).click()
  await notes.getByRole("button", { name: zh.ui.voice.all }).click()
  await expect(editor).toHaveValue("Existing\nReview evidence")
  expect(errors).toEqual([])
})

test("quick navigation filters locally and focuses the chosen research module", async ({
  page
}) => {
  const errors = await open(page)
  const { bar, chat, editor, research } = controls(page)
  await editor.fill("Unsent question")
  await bar.getByRole("button", { name: zh.load.chatTab, exact: true }).click()
  await page.keyboard.press("Control+k")
  const search = page.getByRole("searchbox", { name: zh.ui.findModule })
  await expect(search).toBeFocused()
  await search.fill("no such module")
  await expect(page.getByText(zh.ui.noModule)).toBeVisible()
  await search.fill("实验")
  await search.press("ArrowDown")
  await expect(
    page
      .getByRole("dialog")
      .getByRole("button", { name: zh.modules.experiment.label })
  ).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(research.locator("#research-heading-experiment")).toBeFocused()
  await expect(editor).toHaveValue("Unsent question")
  await page.keyboard.press("Control+Shift+E")
  await expect(chat).toBeHidden()
  const suppressed = await page.evaluate(() =>
    ["i", "o", "l", "f", "u"].some(
      key =>
        !window.dispatchEvent(
          new KeyboardEvent("keydown", {
            key,
            ctrlKey: true,
            shiftKey: true,
            cancelable: true
          })
        )
    )
  )
  expect(suppressed).toBe(false)
  await page.keyboard.press("Control+Shift+E")
  await expect(editor).toHaveValue("Unsent question")
  expect(errors).toEqual([])
})

test("the archive filter clears before Escape returns focus to the mobile toolbar", async ({
  page
}) => {
  const errors = await open(page)
  const { research } = controls(page)
  await page.setViewportSize({ width: 390, height: 844 })
  const toggle = research.locator("#research-archive-toggle")
  await toggle.click()
  const archives = research.locator("#research-archives")
  await archives
    .getByRole("button", { name: zh.archive.new, exact: true })
    .click()
  const filter = archives.getByRole("searchbox", { name: zh.ui.searchArchive })
  await filter.fill("absent")
  await expect(archives.getByText(zh.ui.noMatch)).toBeVisible()
  await filter.press("Escape")
  await expect(filter).toHaveValue("")
  await expect(archives.getByRole("listitem")).toHaveCount(1)
  const rename = archives.getByTitle(zh.archive.rename, { exact: true })
  await rename.click()
  const name = archives.getByRole("textbox")
  await name.fill("Old title")
  await name.press("Enter")
  await expect(archives.getByText("Old title", { exact: true })).toBeVisible()
  await filter.fill("Old")
  await rename.click()
  await name.fill("New title")
  await name.press("Enter")
  await expect(filter).toHaveValue("")
  await expect(rename).toBeFocused()
  await expect(archives.getByText("New title", { exact: true })).toBeVisible()
  await filter.press("Escape")
  await expect(archives).toBeHidden()
  await expect(toggle).toBeFocused()
  expect(errors).toEqual([])
})

test("dictation starts explicitly, keeps each final phrase once and releases the stream", async ({
  page
}) => {
  await page.addInitScript(() => {
    const events: string[] = []
    Object.assign(window, { captureEvents: events })
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: async () => {
          events.push("start")
          return { getTracks: () => [{ stop: () => events.push("release") }] }
        }
      }
    })
    class FakeAudio {
      createMediaStreamSource() {
        return { connect() {} }
      }
      createAnalyser() {
        return { frequencyBinCount: 64, getByteFrequencyData() {} }
      }
      async close() {}
    }
    class FakeRecognizer extends EventTarget {
      onresult?: (event: unknown) => void
      start() {
        const first = { 0: { transcript: "First note" }, isFinal: true }
        const second = { 0: { transcript: "Second note" }, isFinal: true }
        this.onresult?.({ resultIndex: 0, results: [first] })
        this.onresult?.({ resultIndex: 1, results: [first, second] })
      }
      stop() {
        events.push("stop")
      }
    }
    Object.defineProperty(window, "AudioContext", { value: FakeAudio })
    Object.defineProperty(window, "SpeechRecognition", {
      value: FakeRecognizer
    })
  })
  const errors = await open(page)
  const { chat, editor } = controls(page)
  const calls = () =>
    page.evaluate(
      () => (window as unknown as { captureEvents: string[] }).captureEvents
    )
  await chat.getByRole("button", { name: zh.ui.voice.open }).click()
  const notes = page.getByRole("dialog", { name: zh.ui.voice.open })
  await expect(notes).toBeVisible()
  expect(await calls()).toEqual([])
  await notes.getByRole("button", { name: zh.ui.voice.start }).click()
  await expect(notes.getByRole("listitem")).toHaveCount(2)
  await notes.getByRole("button", { name: zh.ui.voice.all }).click()
  await expect(editor).toHaveValue("First note\n• Second note")
  expect(await calls()).toEqual(["start", "stop", "release"])
  expect(errors).toEqual([])
})
