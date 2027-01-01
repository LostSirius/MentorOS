<p align="center">
  <img src="src/frontend/public/logo-readme.png" width="420" alt="MentorOS" />
</p>

# MentorOS · 科研工作台

用同一个工作区整理文献、设计实验、撰写和审阅论文。你可以在不同阶段切换，保存手头的材料，在总览里检查还缺哪些证据。界面支持中英文，数据默认保存在本机。使用外部模型或文献检索时，相关请求会发送到所选服务。

<p align="center">
  <a href="https://github.com/LostSirius/MentorOS/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/LostSirius/MentorOS/ci.yml?branch=main&style=flat-square&label=CI" alt="CI status" /></a>
  <a href="https://github.com/LostSirius/MentorOS/stargazers"><img src="https://img.shields.io/github/stars/LostSirius/MentorOS?style=flat-square&logo=github" alt="GitHub stars" /></a>
  <img src="https://img.shields.io/badge/Next.js-14-000000?style=flat-square&logo=next.js" alt="Next.js 14" />
  <img src="https://img.shields.io/badge/FastAPI-0.111-009688?style=flat-square&logo=fastapi" alt="FastAPI 0.111" />
  <img src="https://img.shields.io/badge/Node.js-22-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js 22" />
  <img src="https://img.shields.io/badge/i18n-中文%20%7C%20English-2563eb?style=flat-square" alt="Chinese and English" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-PolyForm%20Noncommercial-b91c1c?style=flat-square" alt="PolyForm Noncommercial License" /></a>
</p>

<p align="center">
  <a href="#快速开始">安装与本地自检</a> ·
  <a href="#八大研究模块">八个研究模块</a> ·
  <a href="docs/research-methods.md">研究方法与引用</a> ·
  <a href="docs/research-checks.md">复现实例</a> ·
  <a href="#系统架构">系统架构</a> ·
  <a href="docs/distill/README.md">开发文档</a> ·
  <a href="#english">English</a>
</p>

[![MentorOS 分屏工作台。左侧选择模块和管理存档，中间为多模态检索设定三个研究问题，右侧保留待讨论的草稿](docs/images/literature-workspace.png)](docs/images/literature-workspace.png)

## 第一次打开工作台

1. 完成[安装与本地自检](#快速开始)并启动前后端。可以先不填模型密钥。
2. 在 **文献调研** 点击“多模态检索增强生成”，将纳入篇数设为 12，查看中英文关键词。展开研究问题，调整并锁定其中两到三个。
3. 打开 **论文总览** 查看还缺哪些材料，再回到 **文献调研**。输入的主题会保留。点 **保存** 创建存档，之后可按需开启自动保存。需要生成综述时，在聊天输入框下方选好模型，再启动调研。

**无需密钥即可查看完整示例。** 打开 **设置 → 备份 → 预览内置示例**，点 **恢复为副本**。关闭设置，在存档栏打开新增副本，按[三步核对示例](docs/research-checks.md#demo)查看引文、实验数据和改稿后的审稿提示。预览和取消都不会写入存档。示例数据和作者确认均为模拟。

> [!IMPORTANT]
> 研究者需要自行核对原文、数据与引用。MentorOS 原创部分采用 [PolyForm Noncommercial 1.0.0](LICENSE)，限非商业使用。第三方组件沿用[各自的许可](docs/THIRD_PARTY_NOTICES.md)。

### 如何核对一条结论

在[可复现的示例](docs/research-checks.md)中，研究者比较结构化模板和自由笔记。综述里的 `[P1]` 指向 [PRISMA-S 论文](https://doi.org/10.1186/s13643-020-01542-z)，用来说明如何报告检索过程。写作中出现的“记录了 6 项和 4 项”则来自示例表 `table:1`。打开正文引用和实验摘录，就能分别找到两种依据。

这些数字是合成数据。更换检索主题、修改结果或接受改稿后，回到总览查看需要重新核对的项目。[研究方法与引用](docs/research-methods.md)列出了各环节参考的论文、实践指南、实现位置和检查边界。

## 项目概述

左侧选择研究模块或打开存档，中间整理材料，右侧可与助手讨论当前任务。模块通过[结构化交接记录](docs/distill/schemas/handoff.ts)传递材料。涉及来源、数据和结论时，工作台会提示待核对的内容。开发者可在[模块规范](docs/distill/README.md)查看各阶段的输入与输出。

## 八大研究模块

默认从 **文献** 开始。可随时返回 **总览** 检查进度。

| 模块 | 可以做什么 | 交接前需核对 |
| :--- | :--- | :--- |
| 🧭 **总览 Overview** | 汇总当前资料和待办，跳转到对应模块 | 改过的内容是否重新检查 |
| 📚 **文献 Literature** | 追溯查询记录、原始摘要和综述引文 | 研究问题、来源、同一研究的多份报告 |
| 💡 **选题 Idea** | 比较候选，评估风险和五个维度 | 预测、对照、反证条件及资源 |
| 🧪 **实验 Experiment** | 锁定计划，附上结果，逐项解读 | 日志和表格里能否找到对应数字 |
| ✍️ **撰写 Writing** | 写大纲、分节起草、保留版本 | 正文引用、实验摘录和篇幅 |
| 📊 **图表 Figures** | 从原表生成预览，用数据表核对图形 | 坐标、单位、缺失值和误差 |
| 🔎 **审稿 Review** | 定位问题，整理逐条回复 | 审查范围、稿件版本和严重问题 |
| ✨ **润色 Polish** | 对照原文接受、拒绝或撤销建议 | 修改有没有改变数字或结论 |

---

## 系统架构

```mermaid
flowchart LR
    U["研究者"] --> UI["MentorOS · Next.js"]
    UI --> M["七个生成模块"]
    UI --> C["聊天与画布"]
    M --> H["版本、引用、实验材料"]
    H --> O["本地总览与待办"]
    O --> U
    H <--> A["浏览器研究存档"]
    C <--> D["本机聊天、设置与文件"]
    M --> T["服务端任务与证据规则"]
    T --> L["所选模型服务或 Ollama"]
    C --> L
    T -->|兼容接口指定 Supervisor| S["FastAPI · 本地流程与模型网关"]
    C -->|自动匹配研究流程| S
    S -->|调用模型网关时| P["后端配置的模型服务"]
    M -->|文献检索词| I["学术索引"]
```

单用户模式使用本机存储，无需 Supabase 账号。七个生成模块共用[任务路由](src/frontend/lib/research-workflow.ts)和[服务端模型调用](src/frontend/lib/server/model-client.ts)，支持逐步操作。总览只读取当前会话。应用不会自动执行实验或提交论文。

**数据去向**　检索词会发给学术索引，摘要中明确提供的代码仓库可能触发 GitHub 查询。生成内容时，与任务相关的笔记、摘录、稿件或数据可能发送给所选服务。模型失败不会悄悄换到另一家服务。专用生图接口有独立配置。使用未公开材料前请检查服务设置和保密要求。

---

## 核心能力

- 顶栏可切换研究区、分屏和聊天。按 `Ctrl + K` 或 `⌘ K` 搜索研究模块，按 `Enter` 打开。切换视图或界面语言会保留当前输入。
- 研究存档保留输入草稿、稿件历史、来源和确认记录，可恢复为独立副本。
- 支持可选取文字的 PDF、DOCX、Markdown、TXT 等。扫描件请先识别文字。结果表支持 CSV、TSV 和同列 JSON 对象数组。
- 桌宠随模型和研究进度变化。默认停在桌面版顶栏，拖出后可在桌宠获得焦点时按 `Home` 归位。

---

<details>
<summary>查看随模型切换的桌宠</summary>

<p align="center"><b>随模型切换的桌宠学伴</b></p>

<table align="center">
  <tr>
    <td align="center" width="16%">
      <img src="src/frontend/public/pets/qpack/gpt/idle.svg" width="96" alt="GPT pet" /><br />
      <sub><b>GPT</b></sub>
    </td>
    <td align="center" width="16%">
      <img src="src/frontend/public/pets/qpack/gemini/idle.svg" width="96" alt="Gemini pet" /><br />
      <sub><b>Gemini</b></sub>
    </td>
    <td align="center" width="16%">
      <img src="src/frontend/public/pets/qpack/grok/idle.svg" width="96" alt="Grok pet" /><br />
      <sub><b>Grok</b></sub>
    </td>
    <td align="center" width="16%">
      <img src="src/frontend/public/pets/qpack/deepseek/idle.svg" width="96" alt="DeepSeek pet" /><br />
      <sub><b>DeepSeek</b></sub>
    </td>
    <td align="center" width="16%">
      <img src="src/frontend/public/pets/qpack/qwen/idle.svg" width="96" alt="Qwen pet" /><br />
      <sub><b>Qwen</b></sub>
    </td>
    <td align="center" width="16%">
      <img src="src/frontend/public/pets/qpack/claude/idle.svg" width="96" alt="Claude pet" /><br />
      <sub><b>Claude</b></sub>
    </td>
  </tr>
</table>

<p align="center">
  <sub>运行时资源：<code>src/frontend/public/pets/qpack/</code> · 设计源：<code>assets/desktop-pet/</code></sub>
</p>

</details>

## 技术栈

| 层 | 技术 |
| --- | --- |
| 前端 | Next.js 14 · React 18 · TypeScript 5 · Tailwind 3 · i18next |
| 存储 | 本地单用户 API |
| 后端 | FastAPI 0.111 · Uvicorn · `:8000` |
| Node | [`.nvmrc`](.nvmrc) · **22 LTS** |

---

## 项目结构

```text
MentorOS/
├── README.md · LICENSE · CITATION.cff · AGENTS.md
├── .github/                    # 治理文档、Issue / PR 模板、CI
├── docs/                        # 文档、来源与第三方声明
│   └── distill/                 # 模块实现真源
├── assets/desktop-pet/           # 桌宠设计源
├── scripts/dev.ps1
└── src/
    ├── backend/                  # FastAPI :8000
    └── frontend/                 # Next.js :3000
        └── public/
            ├── logo-readme.png
            └── pets/qpack/       # GPT · Gemini · Grok · DeepSeek · Qwen · Claude
```

---

## 快速开始

推荐 [Node.js 22 LTS](https://nodejs.org/en/about/previous-releases) 和 Python 3.11。Python 需为 3.10 或更高版本。首次安装后可以先在本机验证科研助手，生成内容时再配置模型密钥或 Ollama。

### 1. 获取项目

```bash
git clone https://github.com/LostSirius/MentorOS.git
cd MentorOS
```

### 2. 安装依赖并验证本地连接

从仓库根目录开始。已经在使用 Python 3.10 及以上虚拟环境时，可直接执行以下命令。

```bash
python -m pip install -r src/backend/requirements.txt
npm ci --prefix src/frontend
python scripts/check_agent.py
```

<details>
<summary><b>Windows 首次安装与单终端启动</b></summary>

以下示例使用已安装的 Python 3.11。若系统没有 `py`，用 Python 3.11 解释器的完整路径替换 `py -3.11`。已有可用的 `.venv` 时跳过第一行。

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r src/backend/requirements.txt
npm.cmd ci --prefix src/frontend
.\scripts\dev.ps1 -CheckOnly
```

完成第 3 步的可选配置后，在仓库根目录运行 `.\scripts\dev.ps1`。它先找根目录的 `.venv`，再找 `src/backend/.venv`，最后使用系统 Python。前后端在同一个终端运行，按 `Ctrl+C` 退出。使用此方式可跳过下面两个单独启动的命令。

</details>

看到 `PASS · 14 procedures` 表示前端能读取 14 项内置流程，聊天意图识别、上下文切换、画布组合和中文回退检查已通过。检查会临时启动仅本机可访问的 FastAPI 服务，结束后自动关闭。它使用随仓库提供的文件，无需密钥，也不会调用模型服务。

### 3. 配置模型

首次运行时可以从示例创建配置文件。如果已有 `.env.local`，请保留原文件，跳过复制命令。

```bash
cd src/frontend
cp .env.local.example .env.local
cd ../..
```

在 `.env.local` 填入要用的服务密钥，或启动后在 **设置 → API 密钥** 中保存。前端优先使用个人设置中的非空值，清空后会重新读取环境配置。修改配置文件后重启前端。

- **Ollama**　将 `NEXT_PUBLIC_OLLAMA_URL` 设为浏览器可访问的地址，例如 `http://127.0.0.1:11434`。先启动 Ollama 并准备好模型，再在设置里点「刷新模型」。生产环境修改 `NEXT_PUBLIC_` 变量后需要重新构建。聊天模型与[附件的向量服务](#附件已上传但检索找不到内容)分别选择。
- **OpenAI 兼容服务**　填写 `OPENAI_API_KEY` 和 `OPENAI_API_BASE`。只写协议、主机和端口时会补上 `/v1`。服务使用自定义路径时，请填写完整的 API 根地址，例如 `https://example.org/gateway/v1`。模型列表、聊天、研究任务和远程向量都会使用这个地址。Azure 模式还需配置资源地址和对应的部署名。
- **专用生图接口**　在图表模块单独配置。密钥保存在当前浏览器，公共设备请勿保存。使用实验结果表绘制数值图无需生图密钥。

**科研助手与模型网关**　工作台会自动匹配研究流程。你只需选择实际用于回答的模型，例如已安装的 Ollama 模型。匹配流程本身无需模型密钥。

通过兼容接口调用 Supervisor 模型网关（`POST /v1/chat/completions`）时，可参考[后端环境示例](src/backend/.env.example)填写 `src/backend/.env`。后端优先读取非空的进程环境变量，再读取后端配置。两处均未配置 Anthropic 或 OpenAI 密钥时，才会尝试读取前端 `.env.local` 中的相应密钥及服务地址。若未随请求提供密钥且两家均已配置，优先使用 Anthropic。建议只配置需要的服务，用 `ANTHROPIC_MODEL` 或 `OPENAI_MODEL` 指定[可用模型](docs/research-methods.md#界面与工程依据)。

> [!WARNING]
> `.env.local` 已被 Git 忽略。不要把真实 API Key 写入源码、Issue、日志或提交历史。

升级旧版本时，如果 `.env.local` 中的 `SUPERVISOR_SKILLS_BACKEND_URL` 和 `NEXT_PUBLIC_SUPERVISOR_SKILLS_BACKEND_URL` 仍指向 `:6000`，请将两项改为 `http://127.0.0.1:8000` 后重启前后端。浏览器和 Node.js 的 `fetch` 会拒绝访问 6000 端口。自定义端口时，在 `src/backend/.env` 设置 `PORT`，并同步更新前端的两项地址。

### 4. 启动后端

```bash
cd src/backend
python main.py          # http://127.0.0.1:8000
```

### 5. 启动前端

在仓库根目录打开第二个终端，执行以下命令。

```bash
cd src/frontend
npm run dev             # http://127.0.0.1:3000
```

首次使用可打开 **[http://127.0.0.1:3000](http://127.0.0.1:3000)**。开发服务器和本地助手默认只监听本机。也可以在激活了虚拟环境的仓库根目录运行 `python scripts/dev.py`，同时启动两个服务。

> 如果你此前使用 `http://localhost:3000`，请继续使用原地址。浏览器按协议、主机和端口隔离研究存档和部分偏好。更换地址后找不到旧存档时，先回原地址导出备份，再在新地址恢复为副本。

在 **设置 → API 密钥 → 科研助手** 查看实际连接状态。若先启动了前端，等后端启动后点击「重新检查」即可恢复连接。此处只检查科研工具的加载情况，模型服务需另行配置。

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 开发服务器 |
| `npm run build` / `npm start` | 构建和启动生产版本。界面使用系统字体，构建时无需下载 Google Fonts |
| `node scripts/check-runtime-config.cjs` | 构建后检查中英文页面、模型配置和本地模拟模型列表，无需真实密钥 |
| `node scripts/check-retrieval.cjs` | 构建后在临时资料库中验证文件上传、索引、检索与失败回退。默认使用本地模拟服务，可加 `--offline-cache 目录` 测试离线模型 |
| `node scripts/check-research.cjs` | 构建后用临时服务核验研究任务、模型请求、限流响应和文档提取 |
| `npm run type-check` / `npm run type-check:tests` | 分别检查应用代码和 Jest 测试的 TypeScript 类型 |
| [浏览器回归测试](docs/research-checks.md#browser) | 在生产构建中操作八个模块，核对引用、数据变更、备份恢复、键盘、窄屏与明暗主题 |
| `npm test` | Jest |

<details>
<summary><b>常见启动问题</b></summary>

- `:3000` 已被占用：关闭旧的 `next dev` 进程后重启。
- 出现 `vendor-chunks` 缺失：停止前端，删除 `src/frontend/.next`，再运行 `npm run dev`。
- 提示「无法加载工具」时，打开[默认后端的工具列表](http://127.0.0.1:8000/v1/skills)。如果无法访问，请核对后端是否启动及两端的端口配置。
- 已连接但工具缺失时，检查 `src/backend/.env` 中的 `SKILLS_DIR`。留空可使用内置目录。修改后重启后端，再点击「重新检查」。
- 部署后更换模型服务地址或模型名称时，重启前端服务即可重新读取服务端环境变量。`NEXT_PUBLIC_*` 变量会写入浏览器端代码，调整后需要重新构建。

</details>

---

## 切换会话与保留数据

打开[工作台操作指南](docs/research-checks.md#workspace)查看手机布局、结果跳转、存档筛选和草稿保护。输入中文时，先按回车确认候选词，再发送消息。编辑旧问题或重新生成时，原对话会保留到新回复完成。若另一个标签页先改动了同一段对话，请先复制草稿，再重新打开会话核对。

| 需要保留的内容 | 保存位置 | 更换设备或更新前 |
| --- | --- | --- |
| 聊天、设置与本地上传文件 | 从 `src/frontend` 启动时，在 `data/local-db.json` 与 `data/uploads/` | 停止前端后完整复制 `data/`，保留原目录。将副本放在私有位置，勿提交仓库 |
| 科研档案和图像 | 当前浏览器站点的 localStorage 与 IndexedDB | 先保存会话，在「设置 → 备份」中逐份下载。仅复制 `data/` 无法迁移这部分内容 |

### 把一份研究存档带到另一台电脑

1. 在「研究区 → 存档」保存当前工作。在「设置 → 备份」选择存档，核对名称和时间后点击「下载 JSON 备份」。
2. 在另一台电脑打开 MentorOS，在同一页面选择刚下载的文件。核对存档名称、时间和图表数，再点「恢复为副本」。导入成功后，去存档列表打开副本。原档和正在编辑的草稿都会保留。
3. 核对笔记、图表和需要的材料后，再清理原设备。备份包含该存档的研究内容、输入草稿、保存在浏览器中的本地图像。仅在文件选择器中临时附加的文件请单独留存。外部图片仅保留链接，链接失效前请另存原图。

单份备份上限为 128 MiB。JSON 为明文，可能含尚未公开的研究材料，请妥善保管。只导入可信的本功能导出文件。旧版的整站存储导出、聊天、单独上传的文件和账户设置不属于这一格式。若空间不足或图片缺失，请保留原档并检查浏览器存储。

浏览器和本地文件分别保存数据。遇到读取失败时，请先保留原文件和浏览器站点数据，检查可用空间和文件权限。需要恢复本地数据库时，先关闭前端并另存现有目录，再使用已验证的备份。清理浏览器站点数据会丢失其中的研究档案。

### 附件已上传，但检索找不到内容

上传成功后，工作台还需要把正文编入索引。如果索引失败或切换了向量服务，可按以下步骤恢复。

1. 确认文件有可提取的文字。扫描版 PDF 需要先识别文字。在聊天的模型设置里核对「向量服务」。
2. 保留已上传的文件。在附件栏打开 **文件检索设置 → 重建附件索引**。如果之前已移除附件，可以在输入框中用 `#文件名` 找回，按方向键选择，按 `Enter` 确认。
3. 看到重建完成的提示后再发送问题，检查回答引用的原文。点击附件名可以下载原文件。从当前会话移除附件会停止在后续提问中使用它，资料库原件和已有回答的来源记录会保留。

- **本地向量**使用 `Xenova/all-MiniLM-L6-v2`，首次使用默认会下载模型。已有完整的 Transformers.js 缓存时，可在 `src/frontend/.env.local` 设置 `MENTOROS_EMBEDDING_CACHE` 为缓存根目录的绝对路径，重启前端后仅从本机加载。根目录下应有 `Xenova/all-MiniLM-L6-v2/`，其中包含模型配置、分词器文件及 `onnx/model_quantized.onnx`。指定目录不完整时会提示错误，不会转用远程服务。
- **远程向量**会向配置的服务发送文本片段或检索词。先确认提供商、密钥和服务地址。使用兼容服务时，向量接口和聊天接口共用 `OPENAI_API_BASE`。Azure 还需配置向量部署。
- 安装依赖时请保留 npm 可选依赖。项目仅为 Transformers.js 指定了通过 npm 分发的 [sharp 平台包](https://sharp.pixelplumbing.com/changelog/v0.33.0/)。若从另一系统迁移，请保留锁文件并在目标机器重新运行 `npm ci`。

## Agent 技能

聊天可从 FastAPI 获取内置流程。研究模块的 13 种操作按任务选用[固定流程段落](src/frontend/lib/server/research-procedures.ts)，与[模块约束](docs/distill/injectable/)一起编入服务端。修改这些 Markdown 文件后请重新构建前端。前端无需把技能目录复制到公开静态目录。详见[集成说明](docs/INTEGRATIONS.md)与[技能归属](src/backend/plugins/phd-research/skills/ATTRIBUTION.md)。

| Skill | 用途 |
| --- | --- |
| `literature-review` · `deep-research` | 文献 |
| `brainstorm` · `idea-evaluator` | Idea |
| `benchmark-paper-template` · `tech-paper-template` | 实验与大纲 |
| `paper-writer` · `intro-drafter` | 撰写 |
| `figure-designer` · `drawio-reconstruction` | 图表 |
| `pre-submission-reviewer` · `scientific-feedback` | 审稿 |
| `paper-polish` | 润色 |
| `vibe-research-workflow` | 聊天内的研究流程指引 |

---

## 蒸馏文档

| 文档 | 用途 |
| --- | --- |
| [研究方法与引用](docs/research-methods.md) | 各阶段的论文、博客、技术指南、实现与局限 |
| [示例与验证步骤](docs/research-checks.md) | 合成案例、操作路径和无密钥回归测试 |
| [docs/distill/README.md](docs/distill/README.md) | 模块规范及实现入口 |
| [docs/distill/modules/](docs/distill/modules/) | 分模块 playbook |
| [docs/distill/shared/](docs/distill/shared/) | HITL / 证据 / 门禁 |
| [docs/distill/schemas/handoff.ts](docs/distill/schemas/handoff.ts) | 交接契约 |
| [docs/REFERENCES.md](docs/REFERENCES.md) | 参考来源及实际采用关系 |
| [docs/THIRD_PARTY_NOTICES.md](docs/THIRD_PARTY_NOTICES.md) | 第三方许可证与归属 |

---

## English

**MentorOS** is a local research workbench for tracking a claim back to its paper, original table or log. Seven research modules use task-specific instructions. The overview checks the current records locally. Authors decide which conclusions and edits to accept and when to submit.

See the [research methods and citations](docs/research-methods.md) and the [reproducible example](docs/research-checks.md). External searches send queries to scholarly indexes. Model requests can include notes, excerpts and research data. Check the selected service before using unpublished material.

**Try the eight modules without a model key.** Open **Settings → Backup → Preview sample** and choose **Restore as a copy**. Close settings and open the copy from the archive list. Trace the citation to its paper, compare the chart with its source table and check why the edited draft needs a new review. The [sample](docs/examples/mentoros-demo.json) uses synthetic data and simulated author decisions.

```text
literature → idea → experiment → writing → figures → review → polish → overview
```

For file retrieval, use the same embedding provider when uploading and searching. Local retrieval downloads its model on first use. For offline use, set `MENTOROS_EMBEDDING_CACHE` to the absolute path of a complete Transformers.js cache containing `Xenova/all-MiniLM-L6-v2/` and restart the frontend. Remote embedding providers receive the chunks and queries they process.

Use **Research**, **Split** or **Chat** on desktop. On smaller screens you can switch between Research and Chat. Press `Ctrl + K` or `⌘ K` to find a module, then `Enter` to open it. In a new chat, selecting a suggested question adds it to the draft. Review the text before sending. The model selector is below the message field.

Before updating, stop the frontend and copy the private `src/frontend/data/` folder. Research archives and figure images also use the current browser's site storage. Save important material separately before changing browsers or clearing site data.

For existing installations, replace port 6000 in both backend URLs in `src/frontend/.env.local` with the new default `http://127.0.0.1:8000` and restart both services.

After [installing dependencies](#快速开始), run `python main.py` in `src/backend` and `npm run dev` in `src/frontend`. Original MentorOS contributions are **noncommercial**. Third-party components retain their own licenses. See [`LICENSE`](LICENSE) and [third-party notices](docs/THIRD_PARTY_NOTICES.md).

---

## 参与贡献

请阅读 [贡献指南](.github/CONTRIBUTING.md) 与 [行为准则](.github/CODE_OF_CONDUCT.md)。安全问题请按 [安全政策](.github/SECURITY.md) 私下报告。

曾用名 Scholar Canvas / 学导画布：浏览器会尝试把 `scholar-canvas-*` 迁移为 `mentoros-*`。

### 致谢

[Supervisor-Skills](https://github.com/HKUSTDial/Supervisor-Skills) · [LLM-scientific-feedback](https://github.com/Weixin-Liang/LLM-scientific-feedback) · [chatbot-ui](https://github.com/mckaywrigley/chatbot-ui) · Orchestra / AERS / AI-Scientist 等。

完整的“直接改编 / 方法论参考”来源分类见
[`docs/REFERENCES.md`](docs/REFERENCES.md)，许可证与修改声明见
[`docs/THIRD_PARTY_NOTICES.md`](docs/THIRD_PARTY_NOTICES.md)。

---

## 许可证

MentorOS 原创部分采用
[PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0)，**禁止商业使用**。这是一份 source-available 非商业许可证，不是 OSI 认可的开源许可证。

第三方及改编内容不被重新许可，继续遵守各自的 CC、MIT、Apache、AGPL
或其他上游条款。详见 [`LICENSE`](LICENSE) 与
[`docs/THIRD_PARTY_NOTICES.md`](docs/THIRD_PARTY_NOTICES.md)。
