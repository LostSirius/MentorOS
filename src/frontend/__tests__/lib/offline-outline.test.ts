import { offlineOutline } from "@/lib/offline-outline"

it.each(["短文本分词", "Comparing two parsers", "long ".repeat(100)])(
  "keeps the author's topic and marks evidence as missing",
  topic => {
    const [title, ...questions] = offlineOutline(topic)
    expect(title).toContain(topic.trim())
    expect(questions.every(line => /[？?]/.test(line))).toBe(true)
    expect(questions.join(" ")).not.toMatch(
      /we (propose|evaluate)|results demonstrate|显著提高/i
    )
  }
)
