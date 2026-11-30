# Interview Studio 前端（BLACKDOG Precision v1.1）

React 18 + TypeScript + Vite。两种运行形态，同一套组件：

| 形态 | 命令 | 数据源 | 用途 |
|---|---|---|---|
| demo | `npm run dev`（127.0.0.1:5183） | 隔离 fixture（`src/data/fixture.json` + localStorage overlay + 固定演示时钟） | 交互/排版回归测试（27 项：journeys + typography + integration-m1 的 demo 侧）、设计评审 |
| 生产 | `npm run build` → `npm run interview:studio`（repo root） | 真实本地 API（`tools/interview/server`，数据在 `interview-prep/`） | 日常使用 |

- **生产构建不含 demo 路径**：`import.meta.env.DEV` 静态替换 + 动态 import，fixture/演示时钟/场景切换器被死代码消除（`tools/interview/test/studio-ui.test.mjs` 有产物级断言）。
- 首次使用：`npm --prefix apps/interview-studio install && npm run interview:studio:build`，然后 repo root `npm run interview:studio`，终端会打印带 token 的本机地址。
- 测试：`npm test`（demo 回归 23 + 真实 server 集成 4，后者自动构建产物、临时 root、隔离 config，零真实数据/零云调用）。
- `legacy/` 是 M1 前的 vanilla UI（回滚备份，不再被服务）；`public/worklet.js` 是语音采集 AudioWorklet（M4 接线仍在用）。
- 排版规范：typography v1.1（`design/interview-studio/DESIGN.md` §13），语义字号类与 `--fs-*` 变量在 `src/styles/`。
