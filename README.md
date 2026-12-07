<img src="assets/10-github-banner-1280x320.png" alt="career-ops-china" width="100%">

# career-ops-china

> 找工作本该很简单。Job hunting, as it should be.

面向中国大陆求职的开源、Local-first、BYOK、Agent-native 工作流。把 Claude Code 变成求职指挥中心：**一个智能化投递中心，不是自动化海投机器。**

基于 [`santifer/career-ops`](https://github.com/santifer/career-ops)（MIT）深度改造，面向任何职业方向的求职者。

[![License: MIT](https://img.shields.io/badge/License-MIT-7C3AED.svg)](LICENSE)
![Claude Code](https://img.shields.io/badge/Claude%20Code-required-7C3AED)
![Node.js](https://img.shields.io/badge/Node.js-18%2B-7C3AED)

[为什么](#为什么做这个) · [工作流](#求职工作流) · [核心场景](#核心场景) · [快速开始](#快速开始) · [使用场景](#使用场景) · [隐私与原则](#隐私与原则) · [文档](#文档) · [路线图](#路线图与贡献)

**📖 [在线产品文档](https://career-ops-china.docs7.io)** — 完整功能演示与操作指南

<img src="assets/hero-loop.gif" alt="career-ops-china 功能演示" width="100%">

---

## 为什么做这个?

找工作的低效，大多不在写简历，而在这些地方：

- 国内岗位分散在 Boss 直聘、猎聘、拉勾、官网和内推之间，很难统一看到
- 海投造成大量无效投入，回复率低，还会消耗 HR 的时间
- 每个岗位都要重改简历、重写投递材料，事实容易前后不一致
- 投递之后缺少持续跟进，不知道哪个渠道有效、哪个已经该结案
- 面试经验散落在聊天记录和脑子里，下一轮还是从零开始

career-ops-china 的核心理念不是自动化海投，而是**提高每一次求职决策的质量**：少投、投准、投完能跟、面完能学，学完能反哺以后的面试，而不是每次都要“信口开河”。

---

## 求职工作流

```mermaid
flowchart LR
    D["Discover<br/>JD 捕获 · 线索扫描"] --> E["Evaluate<br/>A-F 评估 · 匹配度"]
    E --> A["Apply<br/>定制简历 PDF · 你来提交"]
    A --> T["Track<br/>投递追踪 · 投递脉搏"]
    T --> I["Interview<br/>日程 · 复盘"]
    I --> V["Evolve<br/>事实账本 · 面试知识库"]
    V -.->|更新事实与故事| E
    C[("共享求职上下文<br/>cv.md · profile · 事实账本")] -.-> D & E & A & T & I & V
```

各阶段共享同一份求职上下文。Interview 与 Evolve 中的面试知识库当前为 Experimental（见[下方说明](#03-interview-studioexperimental)）。

---

## 核心场景

### 01 精准投递

- **发现**：bookmarklet 抓取你已经打开的 JD 页面——国内 6 站专用书签 + `remote-jobs` 书签覆盖海外/远程平台（Greenhouse / Lever / Ashby / SmartRecruiters / Workday 与远程聚合站）；神仙外企、腾讯、LinkedIn 等通过公开接口获取线索
- **评估**：A-F 六块评估 + 10 维加权评分，低于 4.0/5 明确建议不投
- **校验**：投递前用 `npm run apply-link` 确认官网链接仍在招
- **简历**：基于 `cv.md` 生成定制简历 PDF，`npm run sync-check` 检查新增的事实
- **追踪**：结果写入 Tracker

![评估报告示例](assets/screens/evaluation-report.png)

→ [JD-CAPTURE](docs/JD-CAPTURE.md) · [EVALUATION](docs/EVALUATION.md) · [完整演示：AI 岗位评估](https://career-ops-china.docs7.io/ai-evaluation)

### 02 飞书求职指挥中心（可选集成）

Tracker 可以切换为飞书多维表格，由飞书负责投递之后的事：+3 天跟进、+14 天结案提醒，面试日程与复盘，投递脉搏（回复率异常时提示暂停），漏斗看板，每日摘要，简历附件。

飞书是可选插件，不是核心流程的依赖。不开启时，所有功能仍然运行在本地 `data/applications.md` 上；各项能力在 `config/profile.yml` 中单独开关。

![飞书求职看板](assets/screens/feishu-board.png)

→ [FEISHU](docs/FEISHU.md) · [完整演示：飞书指挥中心](https://career-ops-china.docs7.io/feishu-center)

### 03 Interview Studio（Experimental）

本地面试工作台：Knowledge Map（真实面试频率、掌握度与复习优先级）、Interview Pack、文字练习（完整提词 / 锚点 / 盲测）、逐字稿 Replay、Answer Evolution（答案修订与逐条审批）。

当前状态（[完整边界说明](https://career-ops-china.docs7.io/studio-limits)）：

- **实际可用**：文字练习、Knowledge Map、Pack、Replay、Answer Evolution 已在本地服务中可用（测试覆盖 225 core + 38 frontend）
- **待验证**：云端 ASR（百炼 fun-asr-realtime）协议已实现，真实 Key 端到端验收未完成；`sherpa-local` 引擎接线待模型目录确认
- **已知限制**：语音练习默认 mock ASR（演练用）；检索为词面匹配（embedding 接线在后续版本）

```bash
npm run interview:studio:build
npm run interview:studio      # 只监听 127.0.0.1，启动时打印访问地址与 token
```

![Interview Studio 工作台](assets/screens/interview-workspace.png)

→ [INTERVIEW-STUDIO](docs/INTERVIEW-STUDIO.md) · [USAGE](apps/interview-studio/USAGE.md) · [完整演示：Interview Studio](https://career-ops-china.docs7.io/studio-overview)

---

## 更多能力

- **多方向 Track**：几个方向并行时，评估、简历底稿和漏斗按方向分开统计。
- **国内市场适配**：薪酬与口碑参考看准网、脉脉、OfferShow、知乎；Boss / 拉勾 / 猎聘等平台通过 bookmarklet 读取你自己打开的页面。→ [EVALUATION](docs/EVALUATION.md)
- **CV Evolve**：`cv.md` 是事实层，每次修改都有版本与事实账本记录（`npm run cv:version`）。→ [modes/evolve.md](modes/evolve.md)
- **红线与评分**：自定义 deal-breaker，在评估前直接 SKIP；评分权重由你调整。→ [EVALUATION](docs/EVALUATION.md)
- **本地文件优先**：岗位、报告与追踪表默认是本地 Markdown，可选切换到飞书多维表格后端。→ [FEISHU](docs/FEISHU.md)

---

## 快速开始

| 依赖 | 要求 | 是否必需 |
| --- | --- | --- |
| Claude Code | 最新版 | 必需 |
| Node.js | 18+（`package.json` `engines` 已声明） | 必需 |
| Playwright Chromium | `npx playwright install chromium`，用于生成 PDF | 必需 |
| lark-cli | 飞书集成 | 可选 |
| Interview Studio | `npm --prefix apps/interview-studio install` 后构建 | 可选 |

```bash
git clone https://github.com/shuheng-mo/career-ops-china.git
cd career-ops-china
npm install && npx playwright install chromium
claude
```

在 Claude Code 中说一句「**帮我配置 career-ops-china**」，它会引导你建立 `cv.md` 与 `config/profile.yml`，并询问目标方向、薪资和红线。

Claude Code 的安装、登录与模型配置请参考其官方文档；本仓库的完整安装步骤见 [docs/SETUP.zh.md](docs/SETUP.zh.md)。

---

## 使用场景

### 刚开始求职

先完成 onboarding，设定目标方向和红线。用 bookmarklet 抓取几个真正想去的岗位，交给 `/career-ops inbox` 批量评估，只投评估分数达到 4.0/5 以上的岗位。

### 多方向并行投递

为每个方向设定 Track，分别查看评估与漏斗。投递一段时间后运行 `npm run pulse`：如果某个渠道显示红色（暂停投递）信号，先复盘简历、渠道和定位，再决定是否继续加量。

### 进入面试阶段

用 `npm run interview` 记录每一轮面试。面试前用 `/career-ops interview-prep` 准备问题与故事，面试后用 `interview-review` 复盘，并用 `interview-evolve` 更新答案。`interview-heatmap` 可查看哪些问题被真实问到的频率最高。

---

## 隐私与原则

- **Local-first**：岗位、简历与追踪记录默认保存在你的本地仓库中，个人文件不进入版本库。
- **明确的外部处理边界**：数据并非永远不离开设备。使用 Claude Code 评估时，JD 与简历内容会发送给模型服务；启用飞书后，相关记录写入你自己的飞书租户；启用 Interview Studio 的可选 embedding 提供方时，相关文本发送至你配置的服务。
- **不自动提交申请**：可以填表、起草回答、生成 PDF，但提交与发送永远由你点击。
- **不编造简历事实**：`cv.md` 是事实层，各版本只能改写，`npm run sync-check` 会拦截新增的事实。
- **不绕过平台限制**：不自动化抓取 Boss 直聘、拉勾、猎聘等平台，只读取你自己打开的页面或公开接口。

---

## 文档

**📖 [在线产品文档站](https://career-ops-china.docs7.io)** — 面向用户与 Agent 的完整产品文档（功能演示视频、操作指南、实验性功能边界；支持 `llms.txt` 与逐页 Markdown）

| 文档 | 内容 |
| --- | --- |
| [SETUP.zh.md](docs/SETUP.zh.md) | 安装、onboarding、`cv.md` / `profile.yml` / `portals.yml` 的写法、隐私 |
| [EVALUATION.md](docs/EVALUATION.md) | A-F 评估、archetype、评分权重、红线、职级对标 |
| [JD-CAPTURE.md](docs/JD-CAPTURE.md) | 各平台取数策略、bookmarklet 安装与原理、接口取数脚本 |
| [FEISHU.md](docs/FEISHU.md) | 飞书集成：多维表格后端、提醒、脉搏、面试表、看板 |
| [MODES.md](docs/MODES.md) | 全部命令模式、使用示例、如何让 Claude 帮你定制 |
| [INTERVIEW-STUDIO.md](docs/INTERVIEW-STUDIO.md) | Interview Studio 的功能、状态与边界 |
| [FORK-NOTES.md](docs/FORK-NOTES.md) | 与上游的区别、同步方式、目录结构 |
| [tools/README.md](tools/README.md) | bookmarklet 与本地 inbox 服务器的技术细节 |

`docs/ARCHITECTURE.md`、`docs/SETUP.md`、`docs/CUSTOMIZATION.md` 是上游英文原版，保留作参考，部分内容已过时。

---

## 路线图与贡献

**当前状态（MVP 已发布）**：三大核心场景可用 — 精准投递、飞书指挥中心、Interview Studio（Experimental）。发布后自用验证、Public Beta、用户反馈收集与社区推广并行推进，不设未经验证的发布时间承诺。

**后续方向**：

- Interview Studio：云端 ASR 真实 Key 验收、embedding 检索接线
- 更多国内门户的官网 careers 适配（已有美团 / 腾讯 / LinkedIn）
- Agent Skill 生态与 Context7 索引完善

欢迎通过 [Issues](../../issues) 提交：

- 安装问题
- 实际求职使用中的反馈
- 功能建议
- Bug Report
- Pull Request

> ⚠️ 提交 Issue 时请不要粘贴真实简历、招聘联系人信息或 API Key。

---

## 致谢

- **[santifer](https://santifer.io)**：原版 [`career-ops`](https://github.com/santifer/career-ops) 的作者，用它评估了 740+ 个岗位，最终拿到 Head of Applied AI 的职位。配套的作品集 [cv-santiago](https://github.com/santifer/cv-santiago) 也是开源的。
- **Claude Code**：这个 fork 的定制几乎都是Agent自己写的，作者只做关键决策。

## License

MIT，见 [LICENSE](LICENSE)。保留原作者 santifer 的版权。

---

## Star History

如果这个项目对你的求职有帮助，欢迎点个 ⭐，这是对持续维护最直接的鼓励！也欢迎向项目提出意见以及贡献，帮助更多的人省时省力地找到心仪的工作！

<!-- star-history:start -->
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/star-history/star-history-dark.svg">
  <img alt="Star history" src="assets/star-history/star-history-light.svg">
</picture>
<!-- star-history:end -->
