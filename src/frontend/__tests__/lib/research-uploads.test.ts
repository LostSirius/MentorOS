/** @jest-environment node */
import { readResearchDocument } from "@/lib/research-uploads"

const empty = { text: "", truncated: false }
afterEach(() => jest.restoreAllMocks())

it("keeps text local, reports truncation, and never splits a surrogate pair", async () => {
  const fetch = jest.spyOn(global, "fetch")
  const sample = "研究日志\n" + "A".repeat(39994)
  expect(
    await readResearchDocument(new File([sample + "📈ABC"], "notes.MD"))
  ).toEqual({
    text: sample,
    truncated: true
  })
  expect(await readResearchDocument(new File(["x,y\nA,1"], "a.CSV"))).toEqual({
    text: "x,y\nA,1",
    truncated: false
  })
  expect(fetch).not.toHaveBeenCalled()
})

it.each([
  ["figure.jpg", "image/jpeg", "not evidence"],
  ["f.log", "", "\u0000"],
  ["empty.txt", "", "  \n"],
  ["study.bin", "", "unknown"]
])(
  "does not turn filenames or binary inputs into evidence (%s)",
  async (name, type, text) => {
    const fetch = jest.spyOn(global, "fetch")
    expect(
      await readResearchDocument(new File([text], name, { type }))
    ).toEqual(empty)
    expect(fetch).not.toHaveBeenCalled()
  }
)

it("reports partial extraction and keeps parser messages out of the evidence", async () => {
  const fetch = jest
    .spyOn(global, "fetch")
    .mockResolvedValueOnce(
      Response.json({ text: "first pages", truncated: true })
    )
    .mockResolvedValueOnce(
      Response.json({ message: "private path" }, { status: 422 })
    )
    .mockResolvedValueOnce(Response.json({ text: { title: "unusable" } }))
    .mockRejectedValueOnce(new Error("read error"))
  const file = new File(["fixture"], "test.docx")
  expect(await readResearchDocument(file)).toEqual({
    text: "first pages",
    truncated: true
  })
  expect(fetch.mock.calls[0][0]).toBe("/api/extract-text")
  for (let i = 0; i < 3; i++)
    expect(await readResearchDocument(file)).toEqual(empty)
})

it("reads only a bounded prefix of a large local text file", async () => {
  const file = new File(["A".repeat(200000)], "long.log")
  const fullRead = jest.spyOn(file, "text")
  const result = await readResearchDocument(file)
  expect(fullRead).not.toHaveBeenCalled()
  expect(result.truncated).toBe(true)
  expect(result.text.length).toBe(40000)
})

it("drops late file data across archive boundaries", async () => {
  const control = new AbortController()
  const fetch = jest.spyOn(global, "fetch").mockImplementation(async () => {
    control.abort()
    return Response.json({ text: "old archive" })
  })
  const file = new File(["fixture"], "read.pdf")
  expect(await readResearchDocument(file, control.signal)).toEqual(empty)
  expect(await readResearchDocument(file, control.signal)).toEqual(empty)
  expect(fetch).toHaveBeenCalledTimes(1)
})
