import "@testing-library/jest-dom"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { createInstance } from "i18next"
import { useState } from "react"
import { I18nextProvider } from "react-i18next"
import colors from "tailwindcss/colors"
import { ArchiveSidebar } from "@/components/research/archive-sidebar"
import { ModuleNav } from "@/components/research/module-nav"
import {
  ModuleExportActions,
  ModulePageHeader
} from "@/components/research/module-export-actions"
import {
  ARCHIVE_COLLAPSE_KEY,
  createArchive,
  emptySnapshot,
  listArchives
} from "@/lib/research-archive"
import { createResearchInputs } from "@/lib/research-inputs"
import { RESEARCH_MODULES } from "@/lib/research-modules"
import en from "@/public/locales/en/translation.json"
import zh from "@/public/locales/zh/translation.json"

jest.mock("next/image", () => () => null)
jest.mock("@/components/utility/profile-settings", () => ({
  ProfileSettings: () => null
}))
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }))

const i18n = createInstance()
beforeAll(async () => {
  await i18n.init({
    resources: { en: { translation: en }, zh: { translation: zh } },
    lng: "en"
  })
})

beforeEach(async () => {
  localStorage.clear()
  await i18n.changeLanguage("en")
})

afterEach(() => {
  jest.useRealTimers()
  jest.restoreAllMocks()
})

function workspace(compact = false, initialId: string | null = null) {
  const apply = jest.fn()
  const inputs = createResearchInputs()
  const capture = () => ({ ...emptySnapshot(), inputs: inputs.snapshot() })
  function Workspace() {
    const [open, setOpen] = useState(false)
    const [collapsed, setCollapsed] = useState(false)
    const [selected, setSelected] = useState(initialId)
    return (
      <I18nextProvider i18n={i18n}>
        <ModuleNav
          active="literature"
          onSelect={jest.fn()}
          onToggleArchive={() => setOpen(!open)}
          archiveOpen={open}
        />
        <ArchiveSidebar
          compact={compact}
          visible={!compact || open}
          collapsed={!compact && collapsed}
          onCollapsedChange={compact ? () => setOpen(false) : setCollapsed}
          archiveReady
          activeArchiveId={selected}
          onActiveArchiveChange={setSelected}
          inputStore={inputs}
          captureSnapshot={capture}
          applySnapshot={apply}
          activeModule="literature"
        />
      </I18nextProvider>
    )
  }
  render(<Workspace />)
  return { apply, inputs }
}

const button = (name: string | RegExp) => screen.getByRole("button", { name })

it.each(["en", "zh"] as const)(
  "skips to the active heading and names both exports in %s",
  async language => {
    await i18n.changeLanguage(language)
    const copy = (language === "zh" ? zh : en).research
    const title = copy.modules.idea.label
    const md = jest.fn()
    const json = jest.fn()
    render(
      <I18nextProvider i18n={i18n}>
        <ModuleNav
          active="idea"
          onSelect={jest.fn()}
          archiveOpen={false}
          onToggleArchive={jest.fn()}
        />
        <ModulePageHeader
          moduleId="idea"
          title={title}
          badge={null}
          subtitle={copy.modules.idea.description}
          actions={<ModuleExportActions onExportMd={md} onExportJson={json} />}
        />
      </I18nextProvider>
    )
    const skip = button(copy.nav.skipToModule.replace("{{module}}", title))
    skip.focus()
    fireEvent.click(skip)
    expect(screen.getByRole("heading", { name: title })).toHaveFocus()
    expect(button(copy.modules.idea.label)).toHaveAttribute(
      "aria-current",
      "page"
    )
    fireEvent.click(button(copy.nav.exportMd))
    fireEvent.click(button(copy.nav.exportJson))
    expect(md).toHaveBeenCalledTimes(1)
    expect(json).toHaveBeenCalledTimes(1)
  }
)

it("keeps the desktop toggle focused across collapse and expand", () => {
  workspace()
  const collapse = button("Collapse archive")
  collapse.focus()
  fireEvent.click(collapse)
  expect(button("Expand archive")).toHaveFocus()
  expect(collapse).toHaveAttribute("aria-expanded", "false")
  expect(screen.queryByRole("switch")).toBeNull()
  fireEvent.click(collapse)
  expect(collapse).toHaveFocus()
  expect(screen.getByRole("switch")).toBeVisible()
  expect(localStorage.getItem(ARCHIVE_COLLAPSE_KEY)).toBe("0")
})

it("returns to the compact archive opener after Escape or load without changing desktop preferences", async () => {
  await createArchive({ title: "A study" })
  const { apply } = workspace(true)
  const open = button("Archive")
  fireEvent.click(open)
  const toggle = screen.getByRole("switch")
  toggle.focus()
  fireEvent.keyDown(toggle, { key: "Escape" })
  expect(open).toHaveFocus()
  expect(open).toHaveAttribute("aria-expanded", "false")
  expect(screen.queryByRole("complementary")).toBeNull()
  fireEvent.click(open)
  const study = button(/^A study/)
  study.focus()
  fireEvent.click(study)
  await waitFor(() => expect(open).toHaveFocus())
  expect(apply).toHaveBeenCalledTimes(1)
  expect(localStorage.getItem(ARCHIVE_COLLAPSE_KEY)).toBeNull()
})

it("does not commit IME composition or Escape, and returns focus after Enter", async () => {
  await i18n.changeLanguage("zh")
  const first = await createArchive({ title: "课题甲" })
  await createArchive({ title: "课题乙" })
  workspace(false, first.id)
  expect(button(/^课题甲.*已有内容的模块/)).toHaveAttribute(
    "aria-current",
    "true"
  )
  const rename = button("重命名 · 课题甲")
  fireEvent.click(rename)
  const field = screen.getByRole("textbox", { name: "重命名 · 课题甲" })
  fireEvent.change(field, { target: { value: "候选" } })
  fireEvent.keyDown(field, { key: "Enter", isComposing: true })
  expect(field).toHaveFocus()
  fireEvent.keyDown(field, { key: "Escape" })
  expect(rename).toHaveFocus()
  expect(screen.queryByRole("textbox")).toBeNull()
  expect(listArchives().map(entry => entry.title)).toEqual(["课题乙", "课题甲"])
  fireEvent.click(rename)
  const editor = screen.getByRole("textbox")
  fireEvent.change(editor, { target: { value: "新标题" } })
  fireEvent.keyDown(editor, { key: "Enter" })
  await waitFor(() => expect(button("重命名 · 新标题")).toHaveFocus())
  expect(listArchives().map(entry => entry.title)).toEqual(["课题乙", "新标题"])
})

it("confirms deletion and focuses an adjacent archive or New after removing the last one", async () => {
  const confirm = jest
    .spyOn(window, "confirm")
    .mockReturnValueOnce(false)
    .mockReturnValue(true)
  await createArchive({ title: "First" })
  await createArchive({ title: "Second" })
  workspace()
  const remove = button("Delete · Second")
  remove.focus()
  fireEvent.click(remove)
  expect(listArchives()).toHaveLength(2)
  fireEvent.click(remove)
  await waitFor(() => expect(button(/^First/)).toHaveFocus())
  const last = button("Delete · First")
  last.focus()
  fireEvent.click(last)
  await waitFor(() => expect(button("New")).toHaveFocus())
  expect(confirm).toHaveBeenCalledTimes(3)
  expect(listArchives()).toHaveLength(0)
})

it("announces completion without moving focus or saving a pending edit after switching off", async () => {
  jest.useFakeTimers()
  const archive = await createArchive({ title: "Draft" })
  const { inputs } = workspace(false, archive.id)
  const toggle = screen.getByRole("switch", { name: "Auto-save" })
  expect(toggle).toHaveAccessibleDescription("Manual save only")
  fireEvent.click(toggle)
  expect(toggle).toHaveAttribute("aria-checked", "true")
  const status = screen.getByRole("status")
  expect(status).toBeEmptyDOMElement()
  const save = button("Save")
  save.focus()
  act(() => inputs.set("ideaSeed", "First draft"))
  await act(async () => jest.advanceTimersByTimeAsync(1800))
  expect(status).toHaveTextContent("Auto-saved")
  expect(save).toHaveFocus()
  expect(listArchives()[0].snapshot.inputs?.ideaSeed).toBe("First draft")
  act(() => inputs.set("ideaSeed", "Local only"))
  fireEvent.click(toggle)
  await act(async () => jest.advanceTimersByTimeAsync(2000))
  expect(status).toBeEmptyDOMElement()
  expect(listArchives()[0].snapshot.inputs?.ideaSeed).toBe("First draft")
})

// Solid sRGB tokens from the rendered current button. No screenshot sampling.
function luminance(hex: string) {
  if (hex.length === 4) hex = hex.replace(/[a-f0-9]/gi, digit => digit + digit)
  return [0.2126, 0.7152, 0.0722].reduce((sum, weight, index) => {
    const channel = parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255
    const linear =
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
    return sum + weight * linear
  }, 0)
}

it("keeps all eight selected labels above 4.5:1 in both palettes", () => {
  const nav = (active: (typeof RESEARCH_MODULES)[number]["id"]) => (
    <I18nextProvider i18n={i18n}>
      <ModuleNav
        active={active}
        onSelect={jest.fn()}
        archiveOpen={false}
        onToggleArchive={jest.fn()}
      />
    </I18nextProvider>
  )
  const view = render(nav("literature"))
  for (const { id } of RESEARCH_MODULES) {
    view.rerender(nav(id))
    const current = button(en.research.modules[id].label)
    expect(current).toHaveAttribute("aria-current", "page")
    for (const theme of ["", "dark:"]) {
      const [text, background] = ["text-", "bg-"].map(property => {
        const prefix = theme + property
        const token = Array.from(current.classList).find(
          c =>
            c.startsWith(prefix) &&
            /^(white|[a-z]+-\d+)$/.test(c.slice(prefix.length))
        )
        if (!token) throw new Error(`Missing solid ${prefix} color for ${id}`)
        const [family, shade] = token.slice(prefix.length).split("-")
        const palette = colors[family as keyof typeof colors]
        return luminance(
          typeof palette === "string"
            ? palette
            : palette[shade as keyof typeof palette]
        )
      })
      const ratio =
        (Math.max(text, background) + 0.05) /
        (Math.min(text, background) + 0.05)
      expect(ratio).toBeGreaterThanOrEqual(4.5)
    }
  }
})
