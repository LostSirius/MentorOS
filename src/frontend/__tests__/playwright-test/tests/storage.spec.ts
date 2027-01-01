import { expect, test } from "@playwright/test"
import { research as zh } from "../../../public/locales/zh/translation.json"

test.use({ serviceWorkers: "allow" })

test("the installed app caches assets but never resurrects a deleted document", async ({
  page,
  context
}) => {
  const origin = "http://127.0.0.1:" + process.env.MENTOROS_PORT
  const errors: string[] = []
  page.on("pageerror", err => errors.push(err.message))
  await context.route("**/*", route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) return route.abort()
    if (url.pathname === "/api/keys")
      return route.fulfill({ json: { isUsingEnvKeyMap: {} } })
    return route.continue()
  })
  await page.goto(origin + "/zh")
  const input = page
    .locator("#chat-panel")
    .getByRole("textbox", { name: zh.load.message })
  await expect(input).toBeVisible()
  await expect
    .poll(
      () => page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
      { timeout: 25000 }
    )
    .toBe(true)
  await page.reload()
  await expect(input).toBeVisible()
  const result = await page.evaluate(async () => {
    const bucket = "files"
    const path = "storage-test/" + crypto.randomUUID() + ".txt"
    const api = "/api/local-storage"
    const url = api + "?" + new URLSearchParams({ bucket, path })
    const form = new FormData()
    form.set("file", new File(["Fixture only"], "example.txt"))
    form.set("bucket", bucket)
    form.set("path", path)
    const created = await fetch(api, { method: "POST", body: form })
    const retrieved = await fetch(url)
    const text = await retrieved.text()
    const removed = await fetch(api, {
      method: "DELETE",
      body: JSON.stringify({ bucket, paths: [path] })
    })
    const after = await fetch(url)
    const entries = await Promise.all(
      (await caches.keys()).map(async name => {
        const cache = await caches.open(name)
        return (await cache.keys()).map(item => new URL(item.url).pathname)
      })
    )
    return {
      created: created.status,
      text,
      cache: retrieved.headers.get("Cache-Control"),
      removed: removed.status,
      after: after.status,
      paths: entries.flat()
    }
  })
  expect(result).toMatchObject({
    created: 200,
    text: "Fixture only",
    removed: 200,
    after: 404
  })
  expect(result.cache).toContain("no-store")
  expect(result.paths.some(path => path.startsWith("/_next/static/"))).toBe(
    true
  )
  expect(result.paths.filter(path => path.startsWith("/api/"))).toEqual([])
  expect(errors).toEqual([])
})
