// An unavailable model is not evidence that an experiment ran or succeeded.
export function offlineOutline(idea: string): string[] {
  const topic = idea.trim()
  return /[\u3400-\u9fff]/u.test(topic)
    ? [
        "待写提纲 · " + topic,
        "问题界定：要回答哪个具体问题？适用条件和边界是什么？",
        "相关工作：哪些原始文献能支持背景描述？哪些判断还没有证据？",
        "研究设计：需要哪些材料、比较对象和评价指标？",
        "结果与局限：可复核的结果在哪里？没有数据时，请保留为待验证的问题。"
      ]
    : [
        "Working outline · " + topic,
        "Which specific question will the study address, and under what conditions?",
        "Which primary sources support the background? What remains uncertain?",
        "What data, comparisons and measurements would test the proposed approach?",
        "Which results can be verified? Leave conclusions open until evidence is available."
      ]
}
