/** Server-side locale helpers for literature review synthesis. */

export type LiteratureLocale = "en" | "zh"

export function resolveLiteratureLocale(raw?: string | null): LiteratureLocale {
  const value = String(raw || "en").toLowerCase()
  return value.startsWith("zh") ? "zh" : "en"
}

export function literatureSurveyTitle(
  locale: LiteratureLocale,
  topic: string
): string {
  return locale === "zh" ? `文献综述：${topic}` : `Literature survey: ${topic}`
}

export function noPapersMessage(locale: LiteratureLocale): string {
  return locale === "zh"
    ? "未检索到相关论文。请换用更具体的中英文关键词，或检查网络是否可访问学术公开 API。"
    : "No relevant papers found. Try more specific keywords, or check network access to public scholarly APIs."
}

export function synthesisIssueEmpty(locale: LiteratureLocale): string {
  return locale === "zh" ? "模型返回内容为空" : "Model returned empty content"
}

export function synthesisIssueBadJson(locale: LiteratureLocale): string {
  return locale === "zh"
    ? "模型返回格式无效，仅展示检索记录。"
    : "Invalid model response. Only retrieved records are shown."
}

export function synthesisIssueCallFailed(locale: LiteratureLocale): string {
  return locale === "zh"
    ? "模型调用失败，仅展示检索记录。"
    : "Model request failed. Only retrieved records are shown."
}

export function languageInstruction(locale: LiteratureLocale): string {
  const language =
    locale === "zh" ? "Simplified Chinese" : "clear academic English"
  return (
    "Write all narrative in " +
    language +
    ". Preserve technical terms, method names and dataset names as in the evidence. Leave unsupported fields empty."
  )
}

export function lineageNarrativeHint(locale: LiteratureLocale): string {
  return locale === "zh"
    ? "Concise Chinese synthesis with citations, only if the abstracts support it"
    : "Concise English synthesis with citations, only if the abstracts support it"
}

export function threadNameHint(locale: LiteratureLocale): string {
  return locale === "zh"
    ? "research thread name (Chinese ok, keep key English terms)"
    : "research thread name in English (keep key technical terms)"
}
