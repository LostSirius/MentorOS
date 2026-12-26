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
  <img src="https://img.shields.io/badge/Node.js-20-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js 20" />
  <img src="https://img.shields.io/badge/i18n-中文%20%7C%20English-2563eb?style=flat-square" alt="Chinese and English" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-PolyForm%20Noncommercial-b91c1c?style=flat-square" alt="PolyForm Noncommercial License" /></a>
</p>

<p align="center">
  <a href="#快速开始">安装与本地自检</a> ·
  <a href="#八大研究模块">八个研究模块</a> ·
  <a href="#系统架构">系统架构</a> ·
  <a href="docs/distill/README.md">开发文档</a> ·
  <a href="#english">English</a>
</p>

[![文献调研页面，演示输入多模态检索增强生成、限定检索范围并选择 12 篇文献](docs/images/literature-workspace.png)](docs/images/literature-workspace.png)

## 第一次打开工作台

1. 完成[安装与本地自检](#快速开始)并启动前后端。可以先不填模型密钥。
2. 在 **文献** 输入“多模态检索增强生成”，选择 12 篇，查看页面识别出的中英文关键词。
3. 切到 **总览** 查看尚缺的研究材料，再回到 **文献**。输入的主题会保留。需要生成内容时，再配置模型并启动调研。

> [!IMPORTANT]
> 研究者需要自行核对原文、数据与引用。MentorOS 原创部分采用 [PolyForm Noncommercial 1.0.0](LICENSE)，限非商业使用。第三方组件沿用[各自的许可](docs/THIRD_PARTY_NOTICES.md)。

## 项目概述

左侧选择研究模块或打开存档，中间整理材料，右侧可与助手讨论当前任务。模块通过[结构化交接记录](docs/distill/schemas/handoff.ts)传递材料。涉及来源、数据和结论时，工作台会提示待核对的内容。开发者可在[模块规范](docs/distill/README.md)查看各阶段的输入与输出。

## 八大研究模块

默认从 **文献** 开始。可随时返回 **总览** 检查进度。

| 模块 | 核心产出 | 下一步 |
| :--- | :--- | :--- |
| 🧭 **总览 Overview** | Material Passport、状态、分数与缺口 | 推荐下一动作 |
| 📚 **文献 Literature** | 有出处的综述包、研究问题与空白 | Idea / 撰写 |
| 💡 **Idea** | 候选构思、五维评估与 `IdeaCard` | 实验 |
| 🧪 **实验 Experiment** | 锁定的实验配方、真实结果与诚实解读 | 撰写 |
| ✍️ **撰写 Writing** | 证据门控的大纲、分节与初稿 | 图表 |
| 📊 **图表 Figures** | Motivated example、方案总览与结果图 | 审稿 |
| 🔎 **审稿 Review** | 多视角预投稿审查与逐点回复提纲 | 润色 |
| ✨ **润色 Polish** | 按意见改稿与语义差异 | 人工确认 |

---

## 系统架构

```mermaid
flowchart LR
    U["研究者"] --> UI["MentorOS · Next.js :3000"]
    UI --> M["八大研究模块"]
    UI --> C["Agent Chat"]
    UI --> A["Archive / Local Data"]
    M <--> H["结构化 Handoff"]
    C --> S["Supervisor-Skills · FastAPI :8000"]
    S --> P["Silent Prompt Injection"]
    P --> L["LLM Providers / Ollama"]
    L --> C
    M --> G{"Integrity Gates"}
    G -->|WARN / BLOCK| U
    G -->|Clear| H
```

本地单用户存储（`/api/local-db`），**不依赖 Supabase 账号**。`/zh` ↔ `/en` 软切换时尽量保留会话与附件。

---

## 核心能力

- 工作台：模块页、Archive、可折叠对话（快捷键 `e`）、Settings / API Keys
- 证据与门禁：`docs/distill/shared/*`；Idea 五维 Higher / Faster / Stronger / Cheaper / Broader
- 多模型对话与本地上传（PDF / DOCX / MD / TXT 等）
- 桌宠随当前模型换皮、随模块进度成长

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
| Node | `.nvmrc` → **20.11.0** |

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

使用 Node.js 20.3+ 或 22 LTS，以及 Python 3.10 及以上版本。首次安装后可以先在本机验证科研助手，生成内容时再配置模型密钥或 Ollama。

### 1. 获取项目

```bash
git clone https://github.com/LostSirius/MentorOS.git
cd MentorOS
```

### 2. 安装依赖并验证本地连接

建议先激活 Python 虚拟环境。从仓库根目录运行以下命令。

```bash
python -m pip install -r src/backend/requirements.txt
npm ci --prefix src/frontend
python scripts/check_agent.py
```

看到 `PASS · 14 procedures` 表示前端能读取全部内置流程，并通过了聊天意图识别、画布组合和中文回退测试。检查会临时启动仅本机可访问的 FastAPI 服务，结束后自动关闭。它使用随仓库提供的文件，无需密钥，也不会调用模型服务。

### 3. 配置模型

首次运行时可以从示例创建配置文件。如果已有 `.env.local`，请保留原文件，跳过复制命令。

```bash
cd src/frontend
cp .env.local.example .env.local
cd ../..
```

按需在 `.env.local` 填入 `OPENAI_API_KEY`、`ANTHROPIC_API_KEY`、`GOOGLE_GEMINI_API_KEY` 等；也可以启动后在 **Settings → API Keys** 中设置。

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
npm run dev             # http://localhost:3000
```

在浏览器打开 **[http://localhost:3000](http://localhost:3000)**。Windows 也可以在仓库根目录执行 `.\scripts\dev.ps1`。

在 **设置 → API 密钥 → 科研助手** 查看实际连接状态。若先启动了前端，等后端启动后点击「重新检查」即可恢复连接。此处只检查科研工具的加载情况，模型服务需另行配置。

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 开发服务器 |
| `npm run build` / `npm start` | 构建和启动生产版本。界面使用系统字体，构建时无需下载 Google Fonts |
| `node scripts/check-runtime-config.cjs` | 构建后检查中英文页面、模型配置和本地模拟模型列表，无需真实密钥 |
| `node scripts/check-retrieval.cjs` | 构建后在临时资料库中验证文件上传、索引、检索与失败回退。默认使用本地模拟服务，可加 `--offline-cache 目录` 测试离线模型 |
| `npm run type-check` | TypeScript |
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

在手机或窄窗口中，使用工作台顶部的「研究区」和「聊天」切换面板。输入中文时，先按回车确认候选词，再发送消息。编辑旧问题或重新生成时，原对话会保留到新回复完成。若另一个标签页先改动了同一段对话，请先复制草稿，再重新打开会话核对。

| 需要保留的内容 | 保存位置 | 更换设备或更新前 |
| --- | --- | --- |
| 聊天、设置与本地上传文件 | 从 `src/frontend` 启动时，在 `data/local-db.json` 与 `data/uploads/` | 停止前端后完整复制 `data/`，保留原目录。将副本放在私有位置，勿提交仓库 |
| 科研档案和图像 | 当前浏览器站点的 localStorage 与 IndexedDB | 先保存会话，在「设置 → 备份」中逐份下载。仅复制 `data/` 无法迁移这部分内容 |

### 把一份研究存档带到另一台电脑

1. 在「研究区 → 存档」保存当前工作。在「设置 → 备份」选择存档，核对名称和时间后点击「下载 JSON 备份」。
2. 在另一台电脑打开 MentorOS，在同一页面选择刚下载的文件。核对存档名称、时间和图表数，再点「恢复为副本」。导入成功后，去存档列表打开副本。原档和正在编辑的草稿都会保留。
3. 核对笔记、图表和需要的材料后，再清理原设备。备份包含该存档的研究内容和保存在浏览器中的本地图像。外部图片仅保留链接，链接失效前请另存原图。

单份备份上限为 128 MiB。JSON 为明文，可能含尚未公开的研究材料，请妥善保管。只导入可信的本功能导出文件。旧版的整站存储导出、聊天、单独上传的文件和账户设置不属于这一格式。若空间不足或图片缺失，请保留原档并检查浏览器存储。

浏览器和本地文件分别保存数据。遇到读取失败时，请先保留原文件和浏览器站点数据，检查可用空间和文件权限。需要恢复本地数据库时，先关闭前端并另存现有目录，再使用已验证的备份。清理浏览器站点数据会丢失其中的研究档案。

### 附件已上传，但检索找不到内容

上传与索引是两个步骤。请先检查文件是否有可提取的文本，再核对聊天选用的向量服务是否与索引时一致。扫描版 PDF 需要先识别文字。若提示索引失败，保留原文件，解决模型或密钥问题后再上传。切换向量服务后需要使用对应服务重新建立索引。

- **本地向量**使用 `Xenova/all-MiniLM-L6-v2`，首次使用默认会下载模型。已有完整的 Transformers.js 缓存时，可在 `src/frontend/.env.local` 设置 `MENTOROS_EMBEDDING_CACHE` 为缓存根目录的绝对路径，重启前端后仅从本机加载。根目录下应有 `Xenova/all-MiniLM-L6-v2/`，其中包含模型配置、分词器文件及 `onnx/model_quantized.onnx`。指定目录不完整时会提示错误，不会转用远程服务。
- **远程向量**会向配置的服务发送文本片段或检索词。先确认提供商、密钥和服务地址。使用兼容服务时，向量接口和聊天接口共用 `OPENAI_API_BASE`。Azure 还需配置向量部署。
- 安装依赖时请保留 npm 可选依赖。项目仅为 Transformers.js 指定了通过 npm 分发的 [sharp 平台包](https://sharp.pixelplumbing.com/changelog/v0.33.0/)。若从另一系统迁移，请保留锁文件并在目标机器重新运行 `npm ci`。

## Agent 技能

运行时：`src/backend/plugins/phd-research/skills/`，与 `docs/distill/injectable/*` 静默叠加。**产品 UI 不展示 skill 名。** 详见 [集成说明](docs/INTEGRATIONS.md)与[技能归属](src/backend/plugins/phd-research/skills/ATTRIBUTION.md)。

| Skill | 用途 |
| --- | --- |
| `literature-review` · `deep-research` | 文献 |
| `brainstorm` · `idea-evaluator` | Idea |
| `benchmark-paper-template` | 实验 |
| `paper-writer` · `intro-drafter` | 撰写 |
| `figure-designer` | 图表 |
| `pre-submission-reviewer` · `scientific-feedback` | 审稿 |
| `paper-polish` | 润色 |

---

## 蒸馏文档

| 文档 | 用途 |
| --- | --- |
| [docs/distill/README.md](docs/distill/README.md) | 蒸馏包 |
| [docs/distill/modules/](docs/distill/modules/) | 分模块 playbook |
| [docs/distill/shared/](docs/distill/shared/) | HITL / 证据 / 门禁 |
| [docs/distill/schemas/handoff.ts](docs/distill/schemas/handoff.ts) | 交接契约 |
| [docs/REFERENCES.md](docs/REFERENCES.md) | 参考来源及实际采用关系 |
| [docs/THIRD_PARTY_NOTICES.md](docs/THIRD_PARTY_NOTICES.md) | 第三方许可证与归属 |

---

## English

**MentorOS** is a local research workbench: eight modules plus an agent chat that injects academic skills silently. Humans keep claims and publication decisions; the app does not auto-submit papers.

```text
literature → idea → experiment → writing → figures → review → polish → overview
```

For file retrieval, use the same embedding provider when uploading and searching. Local retrieval downloads its model on first use. For offline use, set `MENTOROS_EMBEDDING_CACHE` to the absolute path of a complete Transformers.js cache containing `Xenova/all-MiniLM-L6-v2/` and restart the frontend. Remote embedding providers receive the chunks and queries they process.

On small screens, switch between the research and chat panels. Before updating, stop the frontend and copy the private `src/frontend/data/` folder. Research archives and figure images also use the current browser's site storage. Save important material separately before changing browsers or clearing site data.

For existing installations, replace port 6000 in both backend URLs in `src/frontend/.env.local` with the new default `http://127.0.0.1:8000` and restart both services.

Quick start: `python main.py` in `src/backend`, `npm run dev` in `src/frontend`. Original MentorOS contributions are **noncommercial**; third-party components retain their own licenses. See [`LICENSE`](LICENSE) and [third-party notices](docs/THIRD_PARTY_NOTICES.md).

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
