// Parameter compatibility for the Chat Completions and Messages endpoints.
// See docs/research-methods.md. Unknown proxy aliases retain their old options.
export function openAIOptions(
  model: string,
  temperature: number,
  limit?: number
) {
  if (/^(?:o[134]|gpt-[56])(?:[.-]|$)/i.test(model)) {
    // The cap covers hidden reasoning as well as visible output. Rely on
    // model defaults rather than forcing an unsupported temperature.
    return limit === undefined ? {} : { max_completion_tokens: limit }
  }
  return { temperature, ...(limit === undefined ? {} : { max_tokens: limit }) }
}

export function anthropicOptions(model: string, temperature: number) {
  // The bundled SDK uses the 2023-06-01 API. Models from Claude 4.7 and
  // Mythos Preview onwards no longer take a non-default sampling parameter.
  const fixed =
    /^claude-(?:mythos(?:-|$)|(?:opus|sonnet|haiku|fable)-(?:4-[789]|[5-9])(?:-|$))/i
  return fixed.test(model) ? {} : { temperature }
}
