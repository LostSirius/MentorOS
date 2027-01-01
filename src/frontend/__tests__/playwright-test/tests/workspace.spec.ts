import { expect, test } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { research as l } from "../../../public/locales/zh/translation.json"
import study from "../../fixtures/research-study.json"

test("a cited draft survives a complete research cycle, reflow and reload", async ({
  page
}) => {
  const origin = "http://127.0.0.1:" + process.env.MENTOROS_PORT
  const errors: string[] = []
  page.on("pageerror", error => errors.push(error.message))
  page.on("dialog", dialog => dialog.accept())

  let sample: keyof typeof study | undefined
  await page.route("**/*", async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== origin) return route.abort()
    if (!url.pathname.startsWith("/api/") || url.pathname === "/api/local-db") {
      return route.continue()
    }
    if (
      /^\/api\/(literature-review|idea|experiment|writing|figures|review|polish)$/.test(
        url.pathname
      )
    ) {
      if (!sample || request.postDataJSON().provider !== "openai") {
        errors.push("Unexpected request to " + url.pathname)
        return route.abort()
      }
      return route.continue({
        headers: { ...request.headers(), "x-study-sample": sample }
      })
    }
    return route.fulfill({
      json: { models: [], data: [], configured: {}, isUsingEnvKeyMap: {} }
    })
  })
  const panel = page.locator("#research-panel")
  const button = (name: string | RegExp) =>
    panel.getByRole("button", { name, exact: typeof name === "string" }).first()
  const open = async (id: keyof typeof l.modules) => {
    await panel
      .locator("nav")
      .getByTitle(l.modules[id].label, { exact: true })
      .click()
    await expect(page.locator("#research-heading-" + id)).toBeVisible()
  }
  async function run(path: string, fixture: keyof typeof study, label: string) {
    sample = fixture
    const response = page.waitForResponse(origin + "/api/" + path)
    await button(label).click()
    const result = await response
    expect(result.status(), path).toBe(200)
    sample = undefined
    return result.json()
  }
  const exportText = async (label: string) => {
    const download = page.waitForEvent("download")
    await button(label).click()
    return readFile(await (await download).path(), "utf8")
  }
  const checkReflow = async (moduleId: string) => {
    const heading = page.locator("#research-heading-" + moduleId)
    await expect(heading).toBeVisible()
    await expect
      .poll(() =>
        heading.evaluate(element => {
          const region = element.closest(".overflow-y-auto")!
          return Math.max(
            region.scrollWidth - region.clientWidth,
            document.documentElement.scrollWidth - innerWidth
          )
        })
      )
      .toBeLessThanOrEqual(1)
  }

  const checkAccessibility = async (label: string) => {
    const findings = await panel.evaluate(async element => {
      const { axe } = window as typeof window & {
        axe: typeof import("axe-core")
      }
      await document.fonts.ready
      // Measure the displayed palette after CSS transitions have settled.
      await Promise.allSettled(
        element
          .getAnimations({ subtree: true })
          .filter(motion => motion instanceof CSSTransition)
          .map(motion => motion.finished)
      )
      // Include the application bar, archive, assistant and dock in each scan.
      const result = await axe.run(document, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]
        },
        resultTypes: ["violations"]
      })
      return result.violations.flatMap(v =>
        v.nodes.map(node => ({
          rule: v.id,
          target: node.target,
          message: node.failureSummary
        }))
      )
    })
    expect(findings, label).toEqual([])
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(origin + "/zh/00000000-0000-4000-8000-000000000003/chat")
  await page
    .locator("header")
    .getByRole("button", { name: l.load.researchTab })
    .click()
  const toggle = page.locator("#research-archive-toggle")
  await toggle.click()
  await expect(page.locator("#research-archives")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.locator("#research-archives")).toBeHidden()
  await expect(toggle).toHaveAttribute("aria-expanded", "false")
  await expect(toggle).toBeFocused()

  await page.setViewportSize({ width: 1280, height: 900 })
  await open("literature")
  await button(/^跳至文献/).press("Enter")
  await expect(page.locator("#research-heading-literature")).toBeFocused()
  const topic = panel.getByPlaceholder(l.literature.topicPlaceholder)
  await topic.fill(study.topic)
  await panel.locator("summary").filter({ hasText: "研究问题" }).first().click()
  const questions = panel.locator("details[open] input[type=text]")
  for (let index = 0; index < 3; index++) {
    await questions.nth(index).fill(study.questions[index]?.text ?? "")
  }
  await panel.getByLabel(/确认并锁定/).check()
  const result = await run("literature-review", "literature", l.literature.run)
  expect(result.papers[0].title).toEqual(study.paper.title)
  expect(
    result.evidence.searches.filter(
      (row: { httpStatus?: number }) => row.httpStatus === 429
    )
  ).toHaveLength(1)
  await panel
    .locator("summary")
    .filter({ hasText: "证据核查与检索记录" })
    .click()
  await expect(panel.getByText(/请求限流 .*429/).first()).toBeVisible()
  await button(l.literature.tabs.review).click()
  await expect(
    panel.locator('a[href="' + study.paper.url + '"]').first()
  ).toBeVisible()
  await panel.getByLabel(/我已核对原文/).check()

  await open("idea")
  await panel
    .getByPlaceholder(l.idea.seedPlaceholder)
    .fill(study.candidate.oneLiner)
  const { card } = await run("idea", "evaluation", l.idea.evaluateDirect)
  expect(card.sourceLiteratureId).toBeTruthy()
  await button(l.idea.sendExperiment).click()
  await open("experiment")
  await button(/^从 Idea 导入/).click()
  const { record } = await run("experiment", "recipe", l.experiment.draft)
  expect(record.ideaConfirmedAt).toBeTruthy()
  await button(l.experiment.lock).click()
  await panel
    .getByPlaceholder(l.experiment.resultTablePh)
    .first()
    .fill(study.csv)
  await button(l.experiment.attachResults).click()
  const answer = await run(
    "experiment",
    "interpretation",
    l.experiment.interpret
  )
  expect(answer.record.status).toBe("interpreted")

  await open("writing")
  await panel
    .getByPlaceholder(l.writing.materialsPlaceholder)
    .fill("Report only the supplied synthetic task.")
  await button(l.writing.modes.draft_section).click()
  await panel
    .locator("select")
    .filter({ has: page.locator('option[value="results"]') })
    .first()
    .selectOption("results")
  const { bundle } = await run("writing", "draft", l.writing.generate)
  expect(bundle.sources[0].title).toBe(study.paper.title)
  expect(bundle.evidenceMap[1].source).toBe("table:1")

  await open("figures")
  await button(l.figures.types.experimental_results).click()
  await button(l.figures.deliverables.render).click()
  await panel
    .getByPlaceholder(l.figures.claimPlaceholder)
    .fill("Recorded fields on a synthetic search task.")
  await button(l.figures.importExpData).click()
  const { figure } = await run("figures", "figure", l.figures.generate)
  expect(figure.chartSpec.rows).toEqual([
    { format: "Note", fields: 4 },
    { format: "Template", fields: 6 }
  ])

  await open("review")
  const { report } = await run("review", "review", l.review.generate)
  expect(report.manuscriptId).toBeTruthy()
  await open("polish")
  const proposal = await run("polish", "polish", l.polish.generate)
  expect(proposal.bundle.content).toBe(study.draft.content)
  await button(/^接受|^采纳/).click()
  await open("overview")
  const overview = JSON.parse(await exportText(l.nav.exportJson))
  expect(overview.gaps).toContainEqual(
    expect.objectContaining({ moduleId: "review", severity: "BLOCK" })
  )

  const notes = panel.getByPlaceholder(l.overview.notesPlaceholder)
  await notes.fill("Only a synthetic example")
  await page
    .locator("#research-archives")
    .getByRole("button", { name: l.archive.save, exact: true })
    .click()
  await expect
    .poll(() =>
      page.evaluate(() => localStorage.getItem("mentoros-archive-active-id"))
    )
    .toBeTruthy()
  await page.reload()
  await expect(notes).toHaveValue("Only a synthetic example")
  await open("literature")
  await expect(topic).toHaveValue(study.topic)
  await expect(panel.getByLabel(/我已核对原文/)).toBeChecked()
  await open("writing")
  const markdown = await exportText(l.nav.exportMd)
  expect(markdown).toContain(study.paper.externalIds.DOI)
  expect(markdown).toContain("Template,6")
  expect(markdown).toContain(study.polish.content)

  // Exercise the public backup path with all modules populated. A copy must
  // keep the original selection and preserve the source bindings and edits.
  await test.step("back up the current study and restore an independent copy", async () => {
    const original = await page.evaluate(() =>
      localStorage.getItem("mentoros-archive-active-id")
    )
    await page
      .locator("#chat-panel")
      .getByRole("button", { name: l.settings.tabKeys, exact: true })
      .first()
      .click()
    const settings = page.getByRole("dialog")
    await settings.getByRole("tab", { name: l.settings.tabBackup }).click()
    const download = page.waitForEvent("download")
    await settings
      .getByRole("button", { name: l.settings.backup.download })
      .click()
    const backupPath = await (await download).path()
    const raw = await readFile(backupPath, "utf8")
    const { snapshot } = JSON.parse(raw)
    expect(snapshot.writing.current.sources[0].url).toBe(study.paper.url)
    expect(snapshot.writing.current.content).toBe(study.polish.content)
    expect(snapshot.experimentRecord.resultTables[0]).toBe(study.csv)
    expect(raw).not.toContain("fixture-loopback")
    await settings.locator('input[type=file][accept*="json"]').setInputFiles({
      name: "backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(raw)
    })
    await settings
      .getByRole("button", { name: l.settings.backup.confirm })
      .click()
    await expect(settings.getByText(/已添加/)).toBeVisible()
    const data = await page.evaluate(() => ({
      active: localStorage.getItem("mentoros-archive-active-id"),
      archives: JSON.parse(localStorage.getItem("mentoros-archives-v1") || "[]")
    }))
    expect(data.active).toBe(original)
    expect(data.archives).toHaveLength(2)
    expect(data.archives[0].id).not.toBe(original)
    expect(data.archives[0].snapshot).toEqual(snapshot)
    expect(data.archives[1].id).toBe(original)
    await page.keyboard.press("Escape")
    await expect(settings).toBeHidden()
  })
  const ids = Object.keys(l.modules) as (keyof typeof l.modules)[]
  for (const theme of ["dark", "light"]) {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.evaluate(theme => localStorage.setItem("theme", theme), theme)
    await page.reload()
    await expect(page.locator("html")).toHaveClass(new RegExp(theme))
    await expect(notes).toHaveValue("Only a synthetic example")
    await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") })
    for (const id of ids) {
      await open(id)
      await checkReflow(id)
      await checkAccessibility([id, theme, 1280].join(" "))
      await button(l.ui.jump[id]).click()
      await expect(page.locator("#research-output-" + id)).toBeFocused()
      await checkAccessibility([id, theme, "results"].join(" "))
      if (id === "idea") {
        const scores = page.locator("#research-output-idea .dimension-scores")
        await scores.scrollIntoViewIfNeeded()
        await expect(scores.locator("dl dt")).toHaveCount(5)
        await checkAccessibility([id, theme, "scores"].join(" "))
      }
      await button(l.ui.backToStart).click()
      await expect(page.locator("#research-heading-" + id)).toBeFocused()
    }
    await page.setViewportSize({ width: 320, height: 860 })
    await page
      .locator("header")
      .getByRole("button", { name: l.load.researchTab })
      .click()
    for (const id of ids) {
      await panel.getByLabel(l.load.module, { exact: true }).selectOption(id)
      await checkReflow(id)
      await checkAccessibility([id, theme, 320].join(" "))
    }
  }

  // The same fixed model response must yield different bars after a source edit.
  await page.setViewportSize({ width: 1280, height: 900 })
  await open("experiment")
  await panel
    .getByLabel("table:1", { exact: true })
    .fill(study.csv.replace("Template,6", "Template,3"))
  await button(l.experiment.attachResults).click()
  await open("overview")
  const changed = JSON.parse(await exportText(l.nav.exportJson))
  expect(changed.gaps).toContainEqual(
    expect.objectContaining({
      moduleId: "figures",
      severity: "BLOCK",
      id: expect.stringContaining("stale-experiment-table")
    })
  )
  await open("figures")
  const chart = panel.locator("figure").filter({ has: page.locator("table") })
  await expect(chart).toHaveCount(0)
  await button(l.figures.importExpData).click()
  const revised = await run("figures", "figure", l.figures.generate)
  expect(revised.figure.chartSpec.rows[1]).toEqual({
    format: "Template",
    fields: 3
  })
  await chart.locator("summary").click()
  await expect(chart.getByRole("cell")).toHaveText(["4", "3"])
  expect(errors).toEqual([])
})
