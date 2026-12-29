import { parseModelObject } from "@/lib/model-json"

describe("research model object decoder", () => {
  const data = {
    nested: [{ id: "P2", value: "{x} and a } before {" }],
    text: '```json\n{"quote":"\\""}\n```\n<think>quoted</think> \\frac{A}{B}'
  }
  it.each([
    "%",
    "```JSON\n%\n```",
    '<think>{"id":"P99"}</think>\n```json\n%\n```',
    "Response:\n%\nEnd."
  ])("preserves quoted content in %s", wrapper => {
    expect(
      parseModelObject(wrapper.replace("%", JSON.stringify(data)))
    ).toEqual(data)
  })

  it.each([
    "",
    "[]",
    '[{"card":{}}]',
    "{}\n{}",
    '{"missing": {"nested":1}',
    '{"private excerpt",}',
    '<think>{"internal":true}',
    "true",
    "null"
  ])("rejects ambiguous or incomplete output without echoing it", input => {
    expect(() => parseModelObject(input)).toThrow(
      /^Expected a single complete JSON object$/
    )
  })
})
