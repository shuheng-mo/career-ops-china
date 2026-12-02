# 媒体素材清单（Launch v2.0）

> 2026-12-02 全量审计。策略：主仓库只保留品牌素材 + `hero-loop.gif` + `assets/screens/` 英文发布截图；完整功能演示 MP4 托管在 Docs7 文档站（`docs-site/media/`，不进 git）；GIF 全长版仅本地私有备份。

## Git 跟踪的资产

| 素材 | 路径 | 规格 | 状态 |
|---|---|---|---|
| Hero Banner | `assets/10-github-banner-1280x320.png` | 1280×320 | 已提交 |
| Social Preview | `assets/09-github-social-1280x640.png` | 1280×640 | 已提交；需手动上传仓库 Settings → Social preview |
| Hero Loop | `assets/hero-loop.gif` | 800px / 10fps / 12s / 2.0MB | 已制作（v2 取材窗口） |
| 发布截图 ×7 | `assets/screens/*.png` | 见下表 | 已制作，已目检（虚构数据集） |

### 发布截图映射（中文原件 = 本地私有备份，已 gitignore）

| 原件 | 发布名 | 尺寸 | 内容 |
|---|---|---|---|
| `assets/评估报告示例.png` | `screens/evaluation-report.png` | 1330×1743 | 评估报告（星桥智算·虚构） |
| `assets/飞书看板.png` | `screens/feishu-board.png` | 1534×2369 | 飞书仪表盘（林知行·虚构数据集） |
| `assets/工作台.png` | `screens/interview-workspace.png` | 1846×1382 | Studio 工作台 |
| `assets/知识库.png` | `screens/knowledge-map.png` | 1844×925 | Knowledge Map 矩阵 |
| `assets/面试.png` | `screens/interview.png` | 1843×925 | 面试空间 + Pack |
| `assets/练习.png` | `screens/practice.png` | 1116×596 | 练习场四模式 |
| `assets/复盘.png` | `screens/replay-retro.png` | 1858×923 | 复盘 + rubric 摘要 |

## 功能演示视频（12 段）

格式统一 H.264 1734×1080；MP4 托管 Docs7（`https://career-ops-china.docs7.io` 下 `/docs-assets/media/*.mp4`），GIF 全长版仅本地。**视频不进 git**（`.gitignore` 规则 `assets/*.mp4` + `assets/*.gif`，`hero-loop.gif` 例外）。

| 发布文件 | 时长 | 体积 | 功能归属 | 隐私审查 | 发布位置 |
|---|---|---|---|---|---|
| `jd-capture.mp4` | 19.3s | 7.2MB | JD 捕获 | ✅ 干净（公开 JD 页 + 演示站） | docs7 `/jd-capture` + hero-loop |
| `ai-evaluation.mp4` | 20.0s | 6.2MB | AI 评估 | ✅ PO 2026-12-03 确认无有效隐私内容（抽帧疑点已由 PO 人工全检排除），可发布 | docs7 `/ai-evaluation` |
| `tailored-cv.mp4` | 17.9s | 7.2MB | 定制简历 | ✅ PO 2026-12-03 确认无有效隐私内容，可发布 | docs7 `/tailored-cv` |
| `application-ready.mp4` | 29.0s | 9.3MB | 投递就绪 | ✅ 干净（Demo 看板） | docs7 `/application-ready` + hero-loop |
| `tracker.mp4` | 34.7s | 16.4MB | Tracker | ✅ 干净（Demo 租户 + example.invalid） | docs7 `/feishu-center` + hero-loop |
| `follow-up.mp4` | 30.3s | 9.3MB | 跟进提醒 | ✅ 干净 | docs7 `/feishu-center` |
| `interview-schedule.mp4` | 54.1s | 16.4MB | 面试日程 | ✅ PO 2026-12-03 确认无有效隐私内容（vc.feishu.cn 链接为演示日程），可发布 | docs7 `/feishu-center` |
| `career-analytics.mp4` | 22.2s | 5.2MB | 投递分析 | ✅ 干净（Demo 仪表盘） | docs7 `/feishu-center` + hero-loop |
| `knowledge-map.mp4` | 35.5s | 8.3MB | Knowledge Map | ✅ 干净（虚构 Atlas 数据集）；壁纸入镜 | docs7 `/knowledge-map` |
| `interview-pack.mp4` | 36.2s | 13.4MB | Interview Pack | ✅ 干净（example.invalid 确认） | docs7 `/interview-pack` |
| `practice-focus.mp4` | 30.2s | 7.2MB | 练习场 | ✅ 干净 | docs7 `/practice-focus` + hero-loop + Docs7 可行性验证 |
| `answer-evolution.mp4` | 23.3s | 10.3MB | Replay & 答案演进 | ✅ 干净（虚构数据集） | docs7 `/answer-evolution` |

> 2026-12-03 PO 裁定：抽帧审查标 ⚠️ 的 3 段（ai-evaluation / tailored-cv / interview-schedule）经 PO 人工确认**不含有效隐私内容**，全部上线。视频 seek 缺陷（Docs7 无 range 请求）接受现状，本轮不上 GitHub Release。

### Hero Loop 取材（v2）

`jd-capture` 9-12s → `tracker` 10-13s → `career-analytics` 14-17s → `practice-focus` 8-11s；concat → 800px/10fps/palette GIF 2.0MB。v1 的 jd-capture 4-8s 窗口有暗场过渡已弃用。

## 隐私审查方法与局限

- 方法：每段视频每 5 秒抽 1 帧、4×3 拼版接触表，逐张目检（12 张 / 12 段全覆盖起点帧）
- **局限**：抽帧采样，帧间内容未逐帧检查；文字在小图上不可全读。⚠️ 标记段落交 PO 决定：重录（干净浏览器配置 + 演示数据）或裁剪时间窗
- 通用发现：录屏浏览器**书签栏可见**（含「Boss 直聘/猎聘/Mokahr ATS」等书签名），非 PII 但影响品牌观感 — 重录时建议用干净浏览器配置
- 9 段干净视频全部使用虚构演示数据集（林知行/吴冕匡 + 星桥智算/澜山数科/Atlas + `example.invalid` 域名）

## 遗留清理

- `docs/demo.gif`（8.3MB，4 月）：已 `git rm --cached` + gitignore（历史仍有，tree 已清）
- `assets/tailored-cv..gif`（双点文件名）：已重命名 `tailored-cv.gif`
- `assets/star-history/` 时间戳副本：已删除；`star-history-{light,dark}.svg` 由工作流自动更新，勿动
- 大 GIF 全长版（509MB）：仅本地备份，永不提交

## 媒体分发（实测结论 2026-12-02）

| 方案 | 播放 | 暂停 | 拖动(seek) | 全屏 | 首屏全量下载 | 结论 |
|---|---|---|---|---|---|---|
| Docs7 原生托管（免费版） | ✅ | ✅ | ❌（无 range 请求，浏览器拒绝 seek） | ✅ | ✅ 会 | 可用但拖动受限 |
| GitHub raw/Release asset | — | — | ✅（raw 实测 HTTP 206） | — | — | Release 方案可行，建 Release 后需实测 asset 直链 |

- Docs7 站点：https://career-ops-china.docs7.io（CLI deploy，免费版 3 站点额度，footer 有 Built with Docs7 标）
- 私有层防护：docs7 CLI 不读 `.gitignore`；隐私闸门是架构性的（私人文件不进 `docs-site/`）+ 部署前 `find` 审计 + `.docs7ignore` 防御杂物
