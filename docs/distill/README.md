# MentorOS 研究模块规范

八个模块使用相同的[交接类型](schemas/handoff.ts)和[证据规则](shared/evidence-discipline.md)。各阶段的依据、限制和代码入口见[研究方法与引用](../research-methods.md)，完整案例见[复现说明](../research-checks.md)。

## 如何使用（开发者 / Agent）

1. 读本 README + 对应 `modules/<name>.md`
2. 遵守 `shared/*` 铁律
3. I/O 对齐 `schemas/handoff.ts`
4. 对照[任务路由](../../src/frontend/lib/research-workflow.ts)和[服务端规则组合](../../src/frontend/lib/server/research-procedures.ts)选用模块约束与已归属的技能段落。
5. 在 [sources/](sources/) 查阅上游来源和使用范围，改动后运行对应检查。

## 目录

```
docs/distill/
  README.md                 ← 你在这里
  shared/                   ← 跨模块铁律
  modules/                  ← 八大模块 playbook + 验收
  schemas/handoff.ts        ← 模块交接契约
  injectable/               ← 可静默注入的 system 片段
  sources/                  ← 六库对照附录
```

## 模块一览

| id | Playbook | Injectable | 主 Skill |
|----|----------|------------|----------|
| literature | modules/literature.md | literature.system.md | literature-review · deep-research |
| idea | modules/idea.md | idea.system.md | brainstorm · idea-evaluator |
| experiment | modules/experiment.md | experiment.system.md | benchmark-paper-template · tech-paper-template |
| writing | modules/writing.md | writing.system.md | tech-paper-template · paper-writer · intro-drafter |
| figures | modules/figures.md | figures.system.md | figure-designer · drawio-reconstruction |
| review | modules/review.md | review.system.md | pre-submission-reviewer · scientific-feedback |
| polish | modules/polish.md | polish.system.md | paper-polish |
| overview | modules/overview.md | — | 聚合 |

推荐顺序为文献 → 选题 → 实验 → 撰写 → 图表 → 审稿 → 润色。总览可随时打开。撰写与润色共用 `WritingSession` 和稿件历史，分别由 `/api/writing` 与 `/api/polish` 处理，作者决定是否采纳每一项修改。

## 实现和验收

- [交接类型](schemas/handoff.ts)由[前端类型入口](../../src/frontend/lib/research-contracts.ts)直接导出。新增字段时保持旧存档可读，并检查备份和恢复是否保留该字段。
- 七个生成模块按任务组合 `injectable/`、`shared/` 和已有技能中的相关章节。Markdown 在服务端构建时载入，修改后需重新构建。检查[模块规则测试](../../src/frontend/__tests__/lib/research-procedures.test.ts)和[生产接口测试](../../src/frontend/scripts/check-research.cjs)。
- [总览](../../src/frontend/lib/overview-types.ts)只聚合当前会话材料。新增或修改交接条件时检查[跨模块场景](../../src/frontend/__tests__/research-study.test.ts)和[浏览器回归](../../src/frontend/__tests__/playwright-test/tests/workspace.spec.ts)。
- 模块说明中的设计目标和操作建议需结合实际实现阅读。模型生成、来源匹配和程序检查均不能替代作者核对原文、数据与投稿要求。

更多背景见[研究技能来源索引](../research-skills-distillation.md)。
