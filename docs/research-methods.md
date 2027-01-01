# 研究方法、证据与实现

[返回项目首页](../README.md) · [复现示例与测试](research-checks.md) · [代码与素材来源](REFERENCES.md) · [模块约定](distill/README.md)

**从一条结论追到它的来源。** 例如，“这次任务中，模板记录了 6 项，自由笔记记录了 4 项”应能定位到实验表里的两行。PRISMA-S 可以说明检索报告应当记录什么，不能为这两个数背书。这里的数字来自[合成测试材料](../src/frontend/__tests__/fixtures/research-study.json)，不代表论文发现。

> **English.** Each section links a design choice to its sources, implementation and limits. The example uses synthetic observations. Source identifiers, matching excerpts and author decisions help with verification. They cannot establish validity, novelty or publication readiness.

| 环节 | 交给下一步的内容 | 作者需要判断的事 |
| --- | --- | --- |
| [文献](#literature) | 问题、检索记录、题录、原始摘要和带编号的综述 | 摘要是否足够，是否需要全文，有无同一研究的多份报告 |
| [选题](#idea) | 经确认的选题卡和可以被否定的预测 | 假设有无新意，资源是否允许，哪些风险仍存在 |
| [实验](#experiment) | 计划、日志、表格和逐条解读 | 数据来源、分析方法和结论是否可靠 |
| [撰写](#writing) | 绑定来源的稿件版本及待核查陈述 | 每条引用能否支撑对应陈述 |
| [图表](#figures) | 使用原表数值的图、数据表和质量检查 | 编码是否准确，是否遗漏不确定性 |
| [审稿](#review) | 对应当前稿件的意见及待办 | 意见是否成立，有无必须先解决的问题 |
| [润色](#polish) | 逐条决定的修改和版本历史 | 数值、范围和因果强度是否保持 |
| [总览](#overview) | 基于当前材料的缺口和下一步 | 先处理哪一项，何时重新审查 |

## 分工和证据约定

[Anthropic 的工程文章 *Building effective agents*（2024）](https://www.anthropic.com/research/building-effective-agents)讨论了预先定义的工作流、路由和分阶段检查。MentorOS 把 13 种[研究操作](../src/frontend/lib/research-workflow.ts)分给七个生成模块。服务端按任务组合[对应规则和技能段落](../src/frontend/lib/server/research-procedures.ts)，用[同一个模型入口](../src/frontend/lib/server/model-client.ts)调用用户选定的服务。总览只读取当前材料。每次操作都能单独发起，打开页面不会自动让八个模型轮流处理稿件。

[W3C PROV-DM（2013）](https://www.w3.org/TR/prov-dm/)区分材料、处理活动和责任主体。项目据此在交接时保留来源、版本和确认时间，使用自己的 [v1 类型](distill/schemas/handoff.ts)与[交接检查](../src/frontend/lib/research-handoff.ts)。确认时间只代表本地操作，不能证明身份或优先权。

- `[P1]` 只指向某次检索中的第一条记录。稿件保留当时的题名和链接。另一次检索得到的 `[P1]` 不能自动替换它。
- `log:2`、`table:1` 分别指这次实验的第二份日志和第一份结果表。索引从 1 开始。需要查验时一起查看对应摘录和原文件。
- [证据层级](distill/shared/evidence-discipline.md)、[五维量表](distill/shared/five-dimensions.md)、[风险清单](distill/shared/fatal-flaws.md)和[通过条件](distill/shared/integrity-gates.md)是项目约定。下文引用解释设计依据，各篇论文没有验证 MentorOS 的评分、阈值或科研效果。

<a id="literature"></a>
## 1. 文献检索与核对

先写下并锁定两到三个研究问题。检索后点开 `[P#]`，对照检索服务返回的摘要、模型概括、来源链接和逐题回答。确认可撤销，重新检索需重新确认。题录级材料（L3）和摘要级材料（L2）分开处理。

- Rethlefsen 等（2021），[*PRISMA-S*，第 1、8、13、15、16 项](https://doi.org/10.1186/s13643-020-01542-z)。[检索模块](../src/frontend/lib/server/scholarly-search.ts)记录平台、查询、时间、返回条目和异常。[复用检索结果](../src/frontend/lib/server/scholarly-cache.ts)时标明原查询时间，可在下次检索跳过缓存。展示的数量还受候选上限及重复命中影响。结果用于发现线索，不代表穷尽检索或完整符合 PRISMA-S。
- Hair 等（2023），[*The Automated Systematic Search Deduplicator (ASySD)*](https://doi.org/10.1186/s12915-023-01686-z)，以及 [Cochrane Handbook 第 5.2.1 节](https://www.cochrane.org/authors/handbooks-and-manuals/handbook/current/chapter-05)。[归并题录](../src/frontend/lib/server/scholarly-records.ts)时综合标识符、标题、年份和作者线索。标识符对应冲突题录时暂停引用，同题名但不同 DOI 时提示核对。例如 PRISMA-S 另有 [JMLA 版本](https://doi.org/10.5195/jmla.2021.962)，不能直接当成独立重复研究。项目没有复现 ASySD 的算法或准确率。
- Pentz（2017），[Crossref DOI 链接显示指南解读](https://www.crossref.org/blog/revised-crossref-doi-display-guidelines-are-now-active/)。优先使用完整 `https://doi.org/…` 链接，格式正确也需要核对落地页。[代码仓库候选](../src/frontend/lib/server/literature-selection.ts)只从检索摘要中明确出现的 GitHub 地址查找，作者归属须另查。
- Gao 等（EMNLP 2023），[*Enabling Large Language Models to Generate Text with Citations* 第 3.3 节](https://aclanthology.org/2023.emnlp-main.398/)。[逐句核查](../src/frontend/lib/server/literature-citations.ts)区分缺引、编号不存在、错卡和证据层级问题。能找到编号不代表该文献支持整句话，尤其要回查比较、因果和数值陈述。

<a id="idea"></a>
## 2. 选题与可检验预测

先比较和合并候选，评估时先看致命风险，再看五个维度各自的理由。模型输出无法确认交接。缺少问题、假设、有效评分或引用了过期综述时，需要先修正。允许人工承担的风险会单独记录选择。

- Si、Yang 与 Hashimoto（ICLR 2025），[*Can LLMs Generate Novel Research Ideas?* 第 7.1–7.2 节](https://openreview.net/pdf/ba931cac8ba9b4d58275b6fc0d74bc21f4ffc882.pdf)。论文在 NLP 选题中观察到候选趋同和自评局限。[候选阶段](../src/frontend/app/api/idea/route.ts)对简述进行文本去重，仍需作者核查语义重复和相关工作。
- DeHaven（2017），[Center for Open Science 的预注册建议](https://www.cos.io/blog/10-preregistration-tips)。[评估阶段](../src/frontend/app/api/idea/assessment.ts)把问题编号与预测、对照、可观测指标及能够推翻预测的结果关联。即使字段齐全，替代解释仍需研究者判断。

<a id="experiment"></a>
## 3. 实验计划、材料和解读

锁定计划，附上真实日志或表格，再请求解读。材料改变时，[实验记录](../src/frontend/lib/experiment-types.ts)撤回旧解读。模型失败或引文不匹配时保留已附材料，可重试。项目不会代为训练模型、执行统计检验或公开登记计划。

- Nosek 等（PNAS 2018），[*The preregistration revolution*](https://doi.org/10.1073/pnas.1708274114)。区分事前预测与事后探索。本地锁定计划不能证明研究者此前未接触数据。
- Pineau 等（JMLR 2021），[*Improving Reproducibility in Machine Learning Research*，附录图 8](https://www.jmlr.org/papers/v22/20-303.html)和 [NeurIPS 论文检查表第 4–8 项](https://neurips.cc/public/guides/PaperChecklist)。[计划指引](distill/injectable/experiment.system.md)提示记录数据版本、划分、命令、环境、随机种子、重复次数、失败运行和不确定性。标准差、标准误与置信区间需分别标注。
- Beygelzimer 等（2021），[NeurIPS 对检查表设计的说明](https://neuripsconf.medium.com/introducing-the-neurips-2021-paper-checklist-3220d6df500b)。[解读校验](../src/frontend/lib/server/experiment-interpretation.ts)要求支持、拒绝和主张吻合的判断给出材料编号与原文。字面校验可能拒绝换算、四舍五入或自行计算的差值。请保留计算过程并核对原始数据。

<a id="writing"></a>
## 4. 撰写与引用

打开正文引用面板，逐条查看文献出处和实验摘录。正文、字数上限及依据随稿件保留。重新起草成功后可以恢复旧版本，读取文件或请求失败时保留现稿。

- Liu、Zhang 与 Liang（Findings of EMNLP 2023），[*Evaluating Verifiability in Generative Search Engines*](https://aclanthology.org/2023.findings-emnlp.467/)，以及上文 Gao 等的 ALCE 研究。分别检查陈述是否有引用、引用能否对应记录。[书目绑定](../src/frontend/lib/research-citations.ts)只使用已提供的题录。[写作核查](../src/frontend/lib/writing-evidence.ts)对仅凭书目或摘要作出精确、因果等可疑判断的句子提示复核，终稿模式将相应问题列为阻断。作者确认综述不会提高证据等级。
- Wadden 等（EMNLP 2020），[*Fact or Fiction: Verifying Scientific Claims* 第 4–5 节](https://aclanthology.org/2020.emnlp-main.609/)。借鉴证据定位的思路，将结果陈述关联到已附材料和可查摘录。作者可以增删依据。即使数据中出现了数字 `6`，也不能据此判断把它写成某组的测量值是否正确。项目没有执行论文中的语义判定模型。

<a id="figures"></a>
## 5. 图表和数据核对

实测数据预览一次使用一张表。模型建议图型和字段，[服务端](../src/frontend/app/api/figures/route.ts)从原表重建每个点。缺失数值不会补零。模型建议和作者检查分开保存，修改图表后需要重新确认。示意图和生成的绘图代码须独立检查。

- Shafranovich（2005），[RFC 4180 第 2 节](https://www.rfc-editor.org/rfc/rfc4180)。[表格解析](../src/frontend/lib/figure-table.ts)参考 CSV 的引号、换行和列宽规则，另支持 TSV 与同列 JSON 对象数组。当前上限为 1,000 行、64,000 字符、6 个数值系列。超限时提示调整输入，避免悄悄丢行。
- Correll、Bertini 与 Franconeri（CHI 2020），[*Truncating the Y-Axis: Threat or Menace?*](https://arxiv.org/abs/1907.02035)。纵轴截断会影响读者对差异的感知。[图表预览](../src/frontend/components/research/figure-chart-preview.tsx)为柱状图和面积图保留零基线与负值，数值型横轴按实际间距放置点，类别轴等距。作者需核对单位、样本量和误差含义。
- Muth（2021），[Datawrapper 的 *In defense of simple charts*](https://www.datawrapper.de/blog/in-defense-of-simple-charts)及 [W3C 的复杂图像指南](https://www.w3.org/WAI/tutorials/images/complex/)。用形状、线型或纹理辅助颜色区分系列，配有可用键盘展开的数据表。图注仍须说明趋势及适用范围。

<a id="review"></a>
## 6. 审稿与返修计划

每条检查意见须定位到送审文字，按编号关联作者的反馈与计划。未评维度留空。送审内容已知截断、引文无法定位或存在严重问题时，不会显示可直接通过。正文版本或对应材料变化需要重新审查。

- Liang 等（2023），[*Can large language models provide useful feedback on research papers?*](https://arxiv.org/abs/2310.01783)及其[开源提示](https://github.com/Weixin-Liang/LLM-scientific-feedback)。[反馈模块](../src/frontend/lib/scientific-feedback.ts)保留意义与新颖性、接收理由、拒绝理由和改进建议四方面及 CC BY 4.0 署名。多个视角由一次请求模拟，不能代替独立领域评审。
- [NeurIPS 2024 审稿指南](https://neurips.cc/Conferences/2024/ReviewerGuidelines)和上述检查表博客强调具体理由、依据与局限。[证据检查](../src/frontend/lib/review-evidence.ts)与[意见解析](../src/frontend/lib/review-findings.ts)区分缺失材料和已定位的问题。1–10 分量表和 28,000 字符的送审正文上限是本项目设置，分数无法预测录用概率。预检只处理文字，完整排版及图片仍需作者查看。请遵守机构和会场对稿件保密及工具使用的要求。

<a id="polish"></a>
## 7. 润色和逐条修改

润色和撰写共用稿件历史。建议默认不进入正文。可以逐条接受、拒绝、撤销，再检查引用、数字和字数。选择重复出现的一句话时要指明具体位置，避免改错段落。

- Jiang、Xu 与 Stevens（EMNLP 2022），[*arXivEdits* 第 2.3 节](https://aclanthology.org/2022.emnlp-main.641/)。[修改记录](../src/frontend/lib/polish-edits.ts)保留原文位置、修改前后文字及理由。只有全部建议可重建候选稿时才拆开处理，否则交给作者比较整段或全文。定位采用文本匹配与用户选区。
- D’Arcy 等（ACL 2024），[*ARIES* 第 5–6 节](https://aclanthology.org/2024.acl-long.377/)。为减少意见和修改错配，[润色页](../src/frontend/components/research/polish-research-page.tsx)只从稿件及证据仍匹配的报告中导入已确认、可定位的意见。接受相关改动后，还要判断有没有充分回应审稿人。
- Amershi 等（CHI 2019），[*Guidelines for Human-AI Interaction*](https://www.microsoft.com/en-us/research/publication/guidelines-for-human-ai-interaction/)及其[设计解读](https://www.microsoft.com/en-us/research/blog/guidelines-for-human-ai-interaction-design/)。采纳和撤销从同一份原稿重建，手工编辑会清除旧建议。字面检查不保证论断强度、因果含义或引用范围保持不变。

<a id="overview"></a>
## 8. 总览与回查

[总览](../src/frontend/lib/overview-types.ts)从当前会话各模块的数据计算缺口和下一步，点击即可回到对应模块。缺项不填分，承担风险后风险仍可见。旧评审和过期图表不能替当前稿件通过检查。即使全部为绿色，也由作者决定是否投稿。

- Sandve 等（2013），[*Ten Simple Rules for Reproducible Computational Research* 第 1、7、8 条](https://journals.plos.org/ploscompbiol/article?id=10.1371/journal.pcbi.1003285)，以及 [PROV-DM 第 5.1–5.2 节](https://www.w3.org/TR/2013/REC-prov-dm-20130430/)。汇总时回查生成材料、图表输入与派生关系。识别版本变化并不能证明可复现性。
- [React 18 的外部状态订阅说明](https://react.dev/blog/2022/03/29/react-v18#usesyncexternalstore)和[异步请求清理指南](https://react.dev/learn/synchronizing-with-effects#fetching-data)。[会话状态](../src/frontend/context/use-research-session.ts)与[输入快照](../src/frontend/lib/research-inputs.ts)分开处理。切换存档时取消旧请求并忽略迟到的响应。备注变更无需重新调用模型。

## 界面与工程依据

- Amershi 等人在 CHI 2019 发表的 [Guidelines for Human-AI Interaction](https://www.microsoft.com/en-us/research/publication/guidelines-for-human-ai-interaction/) 和微软 HAX 的[能力说明示例](https://www.microsoft.com/en-us/haxtoolkit/guideline/make-clear-what-the-system-can-do/)用于区分本地操作与模型请求。[提问建议](../src/frontend/components/chat/chat-welcome.tsx)只根据当前模块选择内置问题，点击会把问题插入草稿。用户可以修改或删除，再决定是否发送。[快速跳转](../src/frontend/components/utility/command-k.tsx)在本地按模块名筛选，单独提问有独立的输入和发送按钮。
- [WCAG 2.2 的标签与说明](https://www.w3.org/WAI/WCAG22/Understanding/labels-or-instructions.html)和[焦点不被遮挡](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html)用于检查填完内容后的字段名、结果跳转及工具栏位置。例如，[撰写页](../src/frontend/components/research/writing-research-page.tsx)在输入后仍显示“写作材料”，[学伴](../src/frontend/components/desktop-pet/desktop-pet-layer.tsx)默认停在顶栏，用户可以把它拖出或归位。
- 研究区旁还有聊天栏和存档栏。[CSS 容器查询](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Containment/Container_queries)让列数取决于实际剩余宽度。参考 [WCAG 2.2 的内容重排说明](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html)、[对比度要求](https://www.w3.org/TR/2024/REC-WCAG22-20241212/#contrast-minimum)和[点按目标说明](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)，检查窄屏、明暗主题和触控操作。这些专项检查不构成全站无障碍认证。
- [W3C 复杂图像教程](https://www.w3.org/WAI/tutorials/images/complex/)、[颜色使用说明](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)和[文字对比度说明](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)用于检查图表。选题和审稿的[五维评分](../src/frontend/components/research/dimension-scores.tsx)标出各维度及满分，缺分时只列已有数值和“未评分”。[实验图表](../src/frontend/components/research/figure-chart-preview.tsx)保留原始数据表，白底图例在两种主题中都使用深色文字。
- [WAI-ARIA 键盘交互建议](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/)、[Chrome 开发者博客的焦点管理示例](https://developer.chrome.com/blog/focus-start-point)和 [WCAG 状态消息说明](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)用于[模块导航](../src/frontend/components/research/module-nav.tsx)、归还焦点以及提示保存进度。快捷跳转可直接聚焦当前模块标题。
- 服务端用 [webpack 的 `asset/source`](https://webpack.js.org/guides/asset-modules/)在构建期载入所需 Markdown。后端[模型网关](../src/backend/model_gateway.py)参照 [HTTPX 异步流文档](https://www.python-httpx.org/async/)管理连接和释放资源。验证使用 [Playwright 的独立服务器](https://playwright.dev/docs/test-webserver)与[请求替身](https://playwright.dev/docs/mock)，将公开服务的可用性与本地行为分开测试。
- [OpenAI Chat Completions 接口](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create/)和 [GPT-5.2 参数兼容说明](https://developers.openai.com/api/docs/guides/latest-model?model=gpt-5.2)说明了推理模型的输出预算和采样限制。[参数适配](../src/frontend/lib/models/generation-options.ts)为已识别的推理系列使用 `max_completion_tokens`，省略不兼容的采样参数。该预算同时覆盖可见输出和推理，达到上限请缩短输入或拆分任务。
- 参考 [Claude 模型停用记录](https://platform.claude.com/docs/en/about-claude/model-deprecations)、[版本迁移说明](https://platform.claude.com/docs/en/api/migration-2026-10-21)及[流式消息协议](https://platform.claude.com/docs/en/build-with-claude/streaming)。后端默认使用 `claude-sonnet-4-6`，显式配置优先。使用现有 `2023-06-01` 协议时，对已识别的固定采样模型省略温度。中断的流不能代表一次完整回答。

浏览器验证参考 [Playwright 无障碍测试指南](https://playwright.dev/docs/accessibility-testing)和 [axe-core 的规则与 API](https://github.com/dequelabs/axe-core/blob/develop/doc/API.md)。[完整流程测试](../src/frontend/__tests__/playwright-test/tests/workspace.spec.ts)对当前整页进行扫描，[界面测试](../src/frontend/__tests__/playwright-test/tests/interface.spec.ts)单独检查焦点、草稿、标注和窗口切换。自动检测有覆盖盲区，人工仍需核实阅读顺序、图表描述与操作含义。

### 模型、附件与浏览器状态

- 对话流参考 [HTML 标准的服务器发送事件解析规则](https://html.spec.whatwg.org/multipage/server-sent-events.html#parsing-an-event-stream)、[Ollama 流式格式](https://docs.ollama.com/api/streaming)和[聊天接口](https://docs.ollama.com/api/chat)。[流式适配器](../src/frontend/lib/server/chat-stream.ts)区分有效结束标记、明确截断和连接提前结束。[读取端](../src/frontend/lib/consume-stream.ts)连续解码 UTF-8，再按记录拆分，避免把跨网络分块的中文字节截断。遇到不完整的回复时保留问题供用户重试。
- [Azure OpenAI v1 接口](https://learn.microsoft.com/en-us/azure/foundry/openai/api-version-lifecycle?view=foundry-classic)要求使用资源地址和部署名。[模型适配](../src/frontend/lib/server/compatible-model.ts)和[附件索引](../src/frontend/lib/retrieval/indexing.ts)共用地址规则，分别读取对话和向量部署名。[Gemini 文本与图片输入](../src/frontend/lib/server/gemini.ts)依据 [GenerateContent 请求格式](https://aistudio.google.com/api-reference/generate-content)和[流式接口](https://aistudio.google.com/api-reference/generate-content/stream-generate-content)构造，系统指令与会话内容分开传递。
- 按照 [Claude 的停止原因说明](https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons)和 [OpenAI 的完成原因](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create)，HTTP 成功之后还要检查输出是否因长度限制截断。[生产环境检查](../src/frontend/scripts/check-research.cjs)分别模拟正常结束、触达长度限制和无结束标记断开。
- [生图请求](../src/frontend/app/api/figures/image/route.ts)依据 [OpenAI Images API](https://developers.openai.com/api/reference/resources/images/methods/generate)区分模型所支持的尺寸与响应参数。已保存的模型名会保留，账户是否有权调用需单独确认。生成的图像不能代替可回查原始数值的结果表。
- [MDN 的本地存储说明](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)解释了不同来源的存档为何相互隔离。[Next.js 14 环境变量文档](https://nextjs.org/docs/14/app/building-your-application/configuring/environment-variables)说明了公开变量在构建时写入浏览器代码的行为。参考 [Workbox 预缓存文档](https://developer.chrome.com/docs/workbox/modules/workbox-precaching)，[缓存配置](../src/frontend/next.config.js)仅用于构建产物，文件和模型配置请求需要读到当前状态。

动态网页查阅于 2026 年 12 月 29 日，工作台交互与无障碍资料补查于 12 月 31 日，模型接口、流式协议与本地存储资料复核于 2027 年 1 月 1 日。此处说明设计借鉴和工程依据。直接改编的代码、提示与素材另见[来源及许可说明](REFERENCES.md)。
