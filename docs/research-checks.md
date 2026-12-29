# 从综述到改稿的一次可复现检查

[返回首页](../README.md) · [各阶段的论文、博客与实现](research-methods.md) · [测试材料](../src/frontend/__tests__/fixtures/research-study.json) · [持续集成](../.github/workflows/ci.yml)

这个例子只问一个问题。**同一项检索任务中，模板和自由笔记各记录了多少字段？** 它适合验证引用和数据怎样进入稿件，以及正文修改后，哪些判断需要重新核对。

> **English.** After installing dependencies, run the Jest scenario below for the entire workflow, or the [browser check](#browser) against a production build. Both use synthetic data and fixed model responses. The expected final state is red because the manuscript changed after review. No model credentials are needed.

<a id="demo"></a>
## 在工作台打开示例

按[快速开始](../README.md#快速开始)启动工作台，保存正在编辑的内容。进入 **设置 → 备份 → 选择备份文件**，选择仓库内的 [`docs/examples/mentoros-demo.json`](examples/mentoros-demo.json)。核对名称为“合成示例 · 检索记录与证据核对”后，点 **恢复为副本**。关闭设置，从存档栏打开新增副本。

1. **撰写**　展开“正文引用”，核对 `[P1]` 的 DOI。它对应 Rethlefsen 等（2021）的 [PRISMA-S](https://doi.org/10.1186/s13643-020-01542-z)，用于说明检索报告的范围。
2. **图表**　展开柱状图下的“查看绘图数据”。自由笔记 `Note` 和模板 `Template` 分别记录 4 和 6 个字段，可以回到“实验”核对 `table:1` 的两行输入。
3. **总览**　点开首项审稿提醒。润色时已经采纳一项修改，旧评审对应的还是上一版正文，因此需要重新审稿。

查看存档无需模型密钥。重新检索、生成和打开外部链接会访问相应服务。示例由工作台备份功能导出，使用[测试材料](../src/frontend/__tests__/fixtures/research-study.json)和固定响应。作者信息经过简化，摘要为自写概述。检索、实验、反馈及确认记录均为模拟，请勿作为实证结果或正式书目使用。

## 先跑一次，不用密钥

在仓库根目录执行。首次安装从 npm 获取依赖。测试使用本地固定响应，不请求外部模型或学术服务。

```bash
npm ci --prefix src/frontend
cd src/frontend
npm test -- --runInBand --watchAll=false --runTestsByPath __tests__/research-study.test.ts
```

[该场景](../src/frontend/__tests__/research-study.test.ts)经过七个生成模块和一次本地总览。实验环节分别起草计划、解读结果。它还检查了三件容易漏掉的事。

- 没有主动附上的结果表不会用来写结论，选题换成另一张卡后也不能继续使用旧实验。
- 模型即使返回了自己的数据行，图表仍从原表还原数值。
- 润色建议即使被模型标成已接受，正文仍保持原样。作者接受修改后，旧评审不能支持新版稿件，**总览应该提示重新审稿**。

## 在工作台中核对

下表说明示例的操作路径。真实使用时请替换为自己的研究材料。手动点击检索和生成会请求相应服务，返回内容会变化。要精确复现下面的输入和响应，请运行[浏览器测试](#browser)。

| 环节 | 操作 | 应核对什么 |
| --- | --- | --- |
| 文献 | 输入 `Reporting literature searches with PRISMA-S`，锁定两个问题后启动检索 | 在“证据核查与检索记录”查看查询与失败项。打开综述的 `[P1]`，核对题名、链接与原始摘要 |
| 选题 | 比较自由笔记和结构化模板，用同一任务下记录字段数作为指标 | 确认比较条件和反证条件。若模板记录的字段数没有增加，预测就不成立。由作者确认进入实验 |
| 实验 | 导入已确认的选题，起草并锁定计划，粘贴下方 CSV，附上结果后再解读 | `table:1` 应能定位到两行观测。更换表格后先前解读需要重做 |
| 撰写 | 分节起草结果，打开正文引用和证据对照 | 论文支持背景描述。结果句须对应实验摘录。检查两者是否被混用 |
| 图表 | 选实验结果图与预览，导入实验表 | 从 `format` 读出组名，`fields` 数值按顺序为 4 和 6。展开数据表逐项复核 |
| 审稿 | 使用当前稿件发起审查 | 查看送审范围，每条意见的原文位置、建议与回复计划。缺失评分保持未评 |
| 润色 | 建议将“仅限这项任务”表述得更清楚，先拒绝、再接受或撤销 | 拒绝时原文不变，接受后修改才进入当前稿件 |
| 总览 | 查看最先需要处理的问题，保存存档，刷新后导出写作 Markdown | 改稿后旧评审过期。导出文档保留 DOI、原始摘录的分行和修改记录 |

```csv
format,fields
Note,4
Template,6
```

<p align="center">
  <a href="images/fields-chart.png"><img src="images/fields-chart.png" width="458" alt="同一份合成数据的柱状图和原始表，纵轴从零开始，自由笔记为 4，结构化模板为 6" /></a>
</p>

在预览下方展开“查看绘图数据”，对照图形与 CSV 的每一行。可以把 `Template,6` 改成 `Template,3`，重新附上表格。先检查总览是否提醒旧图需要复核，再重新导入表格并生成预览。新柱子应低于 `Note`，数据表里的数值应当同步变成 3。

**材料来源**　`[P1]` 指 Rethlefsen 等（2021）的 [PRISMA-S](https://doi.org/10.1186/s13643-020-01542-z)。测试只使用部分作者信息和自写的摘要概述，不能作为正式书目使用。候选、实验、表格、稿件、反馈与服务故障均为测试构造。两行数据不能说明模板普遍有效，也没有检验统计显著性。

### 如果材料或版本发生变化

| 现象 | 处理 |
| --- | --- |
| 检索记录为 0、HTTP 429 或超时 | 0 表示成功响应中解析出的条目数为零。429 表示限流。超时或请求失败时无法据此断言没有相关论文。保留查询，稍后再检索。整次调研失败时，展开“本次检索记录”查看原因，现有综述仍可导出 |
| 记录中出现“缓存于” | [检索服务](../src/frontend/lib/server/scholarly-cache.ts)在内存里复用同一索引、检索词与条数上限对应的非空结果，最长一小时。括号内是那次查询的时间。展开“研究问题”，勾选跳过缓存，下一次检索就会直接查询各索引。限流、失败与空结果不会被复用 |
| 重新检索后，`[P1]` 的题名改变 | 在正文引用面板比较稿件原来源和新记录，确有需要时再明确替换。替换后重新补齐对应依据，必要时从稿件历史恢复 |
| 结果表改过，图中仍是旧值 | 核对实验记录、表号与表格全文。重新附上材料、导入相应表格并复核图表 |
| 图表不能预览 | 只提供一张带表头的 CSV、TSV 或同列 JSON 对象数组。检查重复表头、空数值、单位、行数和系列数。把单位写进列名 |
| 已保存研究，刷新后找不到文件 | 存档保存输入草稿和已附材料。文件选择器里的临时附件须单独留存。浏览器站点数据和本地聊天数据库分开备份，见[迁移步骤](../README.md#切换会话与保留数据) |

### 输入边界

- [文本提取](../src/frontend/lib/research-uploads.ts)支持可选取文字的 PDF、DOCX 及纯文本格式。扫描件需先做 OCR，旧版二进制 Word 文件请转为 DOCX。文本提取上限为 40,000 个 UTF-16 单元。超出上限的实验结果文件不会作为完整文件进入分析，请拆分或粘贴相关完整数据。
- 综述请求最多使用 8,000 个字符的备注与附件内容、每篇 4,000 个字符的摘要。正文过长时查看核查区的限制提示。检索、排序和去重都有边界。仅凭搜索结果无法证明某个选题没人做过。
- [图表预览](../src/frontend/lib/figure-table.ts)当前最多处理 1,000 行、64,000 字符和 6 个数值系列。独立生图接口的提示词上限是 3,500 字符。示意图无法作为实测数据。
- 送审正文上限为 28,000 字符。已知只覆盖部分正文时需要分段检查。检查清单、引用编号和摘录匹配均不能证明事实、统计结论或文章质量。

<a id="browser"></a>
## 在生产构建中跑浏览器测试

在 `src/frontend` 目录执行。先安装应用依赖。浏览器测试有独立锁文件，不增加应用运行时依赖。

```bash
npm run build
node scripts/check-research.cjs
cd __tests__/playwright-test
npm ci --ignore-scripts
npm run type-check
npx playwright install chromium
npm run integration -- --project=chromium
```

已有可用的本机 Chrome 时，可将环境变量 `BROWSER_PATH` 指向其可执行文件，跳过下载 Chromium。安装工具或浏览器需要网络。测试启动[本机独立服务](../src/frontend/__tests__/playwright-test/offline-server.cjs)，使用独立目录中的临时数据。不要同时在同一构建目录启动开发模式。

[浏览器场景](../src/frontend/__tests__/playwright-test/tests/workspace.spec.ts)通过真实页面控件触发 Next.js 接口。学术索引响应由本机替身提供，其中一个返回模拟限流。模型接口只返回固定样本。流程包括以下检查。

- 沿正文引用回看 DOI，导出保留表格摘录与修改记录。改稿后旧评审需要更新。
- 保存会话，刷新后下载备份，再恢复成副本。对比完整内容，确认原档仍然选中。
- 修改结果表，检查总览能否拦住过期图表，再重新绘图核对数值。
- 分别在 320 和 1280 像素窗口下检查 8 个模块的深浅色界面。用 [axe-core](https://github.com/dequelabs/axe-core)扫描研究面板，另测键盘跳转和焦点恢复。

这些自动检查未评估真实供应商的限额、模型输出质量、论文召回率或完整的辅助技术体验。

## 完整回归

仓库根目录完成 Python 和前端[依赖安装](../README.md#快速开始)后执行以下命令。若修改了规则 Markdown，先重新构建再运行生产检查。

```bash
cd src/backend
python -m unittest discover -s tests
cd ../..
python scripts/check_agent.py
cd src/frontend
npm run lint -- --max-warnings 0
npm run type-check
npm run type-check:tests
npm test -- --runInBand --watchAll=false
npm run build
node scripts/check-runtime-config.cjs
node scripts/check-retrieval.cjs
node scripts/check-research.cjs
```

以上命令配合[浏览器场景](#browser)覆盖类型、接口、文档提取、聊天与研究流程。如已备好本地模型缓存，检索检查还可附加 `--offline-cache` 和缓存目录，验证真实向量计算。
