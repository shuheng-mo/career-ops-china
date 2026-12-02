# Documentation Launch Review — 2026-12-02

按 `readme-update-launch.md`（Launch v2.0 spec）M0-M4 执行后的评审报告。M5（公开发布 / git push）待 PO 确认。

## 一、已实际完成

- **M0 审计**：12 段 MP4 + 12 段 GIF 全量元数据入库（`MEDIA-ASSETS.md` 重写）；7 张中文截图生成英文发布副本（`assets/screens/`，逐张目检为虚构数据集）；`tailored-cv..gif` 双点文件名已规范化；视频逐段抽帧隐私审查（12/12 拼版接触表目检）
- **M1 Docs7 可行性**：站点已部署 **https://career-ops-china.docs7.io**（免费版，CLI deploy）；`.docs7ignore` 防御性排除；`.docs7/project.json` 已留存（后续 deploy 更新同一站点，不占新站点额度）
- **M2 文档**：17 页中文文档（开始使用 / 精准投递 ×4 / 飞书指挥中心 / Interview Studio ×6 / 进阶 ×4）；9 段干净视频 + 7 张截图上线；每页按「问题 → 演示 → 步骤 → 边界 → 技术文档链接」模式；技术说明单一事实源（链接 GitHub docs/，不双写）
- **M3 README**：Hero Loop（2.0MB GIF）+ 文档站入口上线；三场景配真实截图 + Docs7 功能页链接；Interview Studio **In Development → Experimental**（实际可用 / 待验证 / 已知限制三栏）；路线图更新；README-REVIEW 遗留项：#3 BYOK（hero 定位句 + docs `privacy` 页）、#4 `engines` 字段已补
- **M4 验收**：`sync-check` ✅ · `verify` 0 errors · Interview core **225/225** · 前端 **38/38**（补装 chromium-headless-shell-1255 后）· README 23 个相对链接全有效 · 生产站点匿名 smoke 全绿（视频/截图/无 4xx）· PII 扫描干净 · git 树内无 mp4/大 GIF（`docs/demo.gif` 8.3MB 已移出跟踪）

## 二、已验证的播放器能力与媒体限制

| 方案 | 播放 | 暂停 | 拖动(seek) | 全屏 | 备注 |
|---|---|---|---|---|---|
| Docs7 原生托管（实测 dev + prod） | ✅ | ✅ | ❌ | ✅ | 无 range 请求（`accept-ranges: none`，Range 请求返回 200 全量而非 206），Chromium 拒绝 seek |
| GitHub raw（实测） | — | — | ✅ HTTP 206 | — | Release asset 直链**待建 Release 后实测**（spec 要求不预先假定） |

- 首屏行为：Docs7 托管下浏览器会拉全量视频（6.8-16.4MB/段），`preload="metadata"` 无法改变此行为（无 range 支持）
- 大陆访问：Docs7 经 Cloudflare（prod 响应头 cf-ray LAX）；**实际大陆可达性未验证，需 PO 本地确认**

## 三、尚未完成的授权或公开操作（PO 决定）

1. **M5 发布**：✅ 已完成（2026-12-03，PO push，远端 main = `eb829b9`，后又有 `17928dc` / `eb829b9` 本地追加提交）
2. **Social Preview 上传**（可选）：仓库 Settings → Social preview 手动传 `assets/09-github-social-1280x640.png`
3. ~~Context7 索引~~ ✅ **已完成（2026-12-03）**：PO 通过 Context7 后台 Add Docs 连接 GitHub 仓库，索引成功 —— library ID **`/shuheng-mo/career-ops-china`**（998 snippets，Trust Score 8.5，Source Reputation High）；已用 Context7 MCP 实测 `resolve-library-id` + `query-docs` 可准确检索（如 bookmarklet 工作流）。后续 push 到 main 后在后台触发刷新即可更新索引

> 2026-12-03 PO 裁定：① 视频 seek 缺陷接受现状，**不**上 GitHub Release（12 段 MP4 全部走 Docs7 托管）；② 原标记「暂缓」的 3 段视频（ai-evaluation / tailored-cv / interview-schedule）经 PO 人工确认无有效隐私内容，**已全部上线**（占位已替换为视频）。

## 四、费用及第三方服务依赖

- **费用：0 元**。Docs7 免费版（3 站点额度，已用 1；footer 有 Built with Docs7 标）；无 Cloudflare R2 / Git LFS / 付费 CDN
- 第三方依赖：Docs7（Upstash 托管，站点 `*.docs7.io`）；Cloudflare CDN（Docs7 自带）；模型 API 为 BYOK（用户自付）

## 五、已知平台访问限制与隐私发现

- **Docs7 视频 seek 不可用**（免费与付费同架构）；播放/暂停/全屏正常
- **大陆可达性（2026-12-03 PO 实测）：可达**；唯一问题 = **图片/视频加载较慢**（Docs7 走 Cloudflare 边缘，大陆线路无专门优化）。PO 已接受现状；若将来加载速度成为推广障碍，可选缓释：压缩视频体积（当前 108MB/12 段）→ GitHub Release asset 分发 → 静态封面 + 下载链接（spec §4 兜底）
- **隐私审查方法局限**：5 秒/帧抽样，帧间未逐帧检查。抽帧标 ⚠️ 的 3 段（ai-evaluation / tailored-cv / interview-schedule）已由 **PO 人工全检确认无有效隐私内容**（2026-12-03），全部上线
- **通用**：录屏浏览器书签栏可见（非 PII，PO 已确认可接受）
- **12 段视频全部为演示/公开数据**（虚构数据集 林知行 + `example.invalid`，或公开 JD 页）

## 六、发布前剩余阻塞项

| # | 项 | 阻塞什么 | 建议 |
|---|---|---|---|
| 1 | ~~PO 确认 push（M5）~~ | ✅ 已完成（2026-12-03） | — |
| 2 | ~~Add to Context7~~ | ✅ 已完成（library `/shuheng-mo/career-ops-china`，实测可检索） | 后续 push 后在 Context7 后台触发刷新 |
| 3 | ~~大陆访问 Docs7 实测~~ | ✅ 已完成（2026-12-03 PO 实测：**可达**；唯一问题 = 图片/视频加载较慢，见「已知平台限制」） | — |
| 4 | ~~手动上传 Social Preview~~ | ✅ 已完成（2026-12-03 PO 上传） | — |

> **全部阻塞项清零，Launch v2.0 发布完成。**

> 已裁定不再阻塞：视频 seek（接受 Docs7 托管现状，不上 GitHub Release）；3 段视频隐私（PO 确认可发布，已上线）。

## 提交物清单（spec §11）

1. 最终 README.md ✅（本轮）
2. Docs7 配置及文档源码 ✅（`docs-site/`，已部署）
3. MEDIA-ASSETS.md ✅（本轮重写）
4. Hero Loop GIF ✅（`assets/hero-loop.gif` 2.0MB）
5. 产品截图 ✅（`assets/screens/` ×7）
6. 演示视频发布链接映射 ✅（`MEDIA-ASSETS.md` 表格）
7. Context7 索引及 Agent readiness 验证记录 ✅：llms.txt、llms-full.txt、`/<page>.md`、`/ask` 端点实测 200 + Context7 library `/shuheng-mo/career-ops-china` 已索引（998 snippets）并实测可检索
8. 本评审报告 ✅
