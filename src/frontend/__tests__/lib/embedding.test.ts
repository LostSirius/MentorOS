/** @jest-environment node */
import { pipeline } from "@xenova/transformers"
import { embed, failure, RetrievalError } from "@/lib/retrieval/indexing"
import type { Tables } from "@/supabase/types"

jest.mock("@xenova/transformers", () => ({ pipeline: jest.fn() }))

describe("local document embeddings", () => {
  const profile = {} as Tables<"profiles">
  const loader = jest.mocked(pipeline)

  it("retries failed model loads, shares one extractor and does not expose the document in errors", async () => {
    const extract = jest.fn(async () => ({ data: new Float32Array([0, 1]) }))
    loader
      .mockRejectedValueOnce(new Error("Private document fragment"))
      .mockResolvedValueOnce(extract as any)
    const broken = await embed(["first"], "local", profile).catch(e => e)
    expect(broken).toBeInstanceOf(RetrievalError)
    expect(failure(broken).status).toBe(503)
    expect(await failure(broken).text()).not.toContain("Private document")
    const results = await Promise.all([
      embed(["first", "next"], "local", profile),
      embed(["question"], "local", profile)
    ])
    expect(results).toEqual([
      [
        [0, 1],
        [0, 1]
      ],
      [[0, 1]]
    ])
    expect(loader).toHaveBeenCalledTimes(2)
    expect(extract).toHaveBeenCalledTimes(3)
    expect(extract).toHaveBeenCalledWith("next", {
      pooling: "mean",
      normalize: true
    })
    extract.mockRejectedValueOnce(new Error("failure"))
    await expect(
      embed(["bad", "skip"], "local", profile)
    ).rejects.toMatchObject({ status: 503 })
    expect(extract).toHaveBeenCalledTimes(4)
  })

  it("rejects missing text or credentials before sending the request", async () => {
    await expect(embed(["  "], "local", profile)).rejects.toMatchObject({
      status: 422
    })
    await expect(embed(["A"], "openai", profile)).rejects.toMatchObject({
      status: 400
    })
    expect(await failure(new Error("private")).text()).not.toContain("private")
  })
})
