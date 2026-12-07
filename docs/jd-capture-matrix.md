# JD Capture 能力矩阵 — 海外及远程平台

> JD Capture 只做「用户主动打开的单岗位页」捕获。**JD capture ≠ 自动化爬取/搜岗**（那是独立项目 Job Hunter 的领域）。**捕获成功 ≠ 岗位仍在招**（时效用 `npm run apply-link` 在处理期复核）。
>
> 证据口径：[curl] = 命令行抓头/SSR；[headless] = `node tools/audit/remote-platforms.mjs`（登出态 Chromium）；[Brave] = 用户真实浏览器验收。证据采集于 **2026-12-07**。带 ⏳ 的行待用户 Brave 验收后更新分类。

## P0 平台

| 平台 | 详情页模式 | 免登录可见 | CSP 禁 fetch | JSON-LD JobPosting | 分类 | 用哪个书签 | 可产字段 | 证据 | 已知限制 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| AI Dev Jobs (aidevboard.com) | `/job/{slug}-{hash}` | ✅ [headless] | 否 | ✅ | **通用书签已验证** | remote-jobs | 全套（title/company/datePosted/salary/description） | [headless] 7516 chars | apply 为站内 `/apply/{uuid}` |
| MoAIJobs | 列表 JS 渲染，详情 `/ai-jobs/{slug}` | ✅ [Brave 12-07] | 是（connect-src 白名单） | ❌ | **通用书签已验证** [Brave 12-07]（window.open 通道） | remote-jobs | 通用梯（job_title/raw_text） | [headless] 详情 264 chars（客户端渲染，人眼等渲染完再点） | 详情需等渲染完成再点书签 |
| 电鸭 (eleduck.com) | `/posts/{shortid}` | ✅（验证页 cookie 门槛真实浏览器可过）[headless + Brave 12-07] | 否 | ❌ | **通用书签已验证** | remote-jobs | job_title/company/raw_text（DOM） | [headless] 详情 4444 chars | 社区帖结构，公司/薪资多在正文里 |
| Wellfound | `/jobs/{id}-{slug}`（含 /role/ 变体） | ✅ [headless + Brave 12-07] | 否（仅 frame-ancestors） | ✅ | **通用书签已验证** | remote-jobs | 全套 JSON-LD | [headless] 详情 5365 chars | 登录唠叨但不拦内容；需登录口径见文末 |
| Real Work From Anywhere | `/jobs/{role}-{co}-{id}` | ✅ [headless] | 否 | ✅ | **通用书签已验证**（apply 外跳） | remote-jobs | 全套 + apply_url（Ashby 外跳链接） | [headless] 3782 chars；外跳 ashbyhq.com | 聚合站→ATS：两边都可捕获，报告 URL 用用户实际打开页 |
| HN Hiring (hnhiring.me) | 外跳 news.ycombinator.com | ✅ | 否 | ❌ | **暂不支持**（详情是 HN 帖，正文常在 Google Doc/跟帖） | — | — | [headless] 站内无详情链接 | 如需捕获手动贴 JD 文本 |

## P1 平台

| 平台 | 详情页模式 | 免登录可见 | CSP 禁 fetch | JSON-LD | 分类 | 用哪个书签 | 可产字段 | 证据 | 已知限制 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Remote OK | `/remote-jobs/{slug-id}` | ✅ [headless] | 否 | ✅ | **通用书签已验证** | remote-jobs | 全套 JSON-LD | [headless] 13865 chars | 页面噪声大，靠选择器收缩 |
| Remotive | `/remote-jobs/{slug}` | ✅ [headless] | **是**（connect-src 白名单） | ❌ | **通用书签已验证**（window.open 通道） | remote-jobs | 通用梯 | [headless] 1863 chars | fetch 通道被 CSP 禁，走新标签 |
| We Work Remotely | `/remote-jobs/{id}-{slug}` | ✅ [headless] | **是**（'self' https:） | ❌ | **通用书签已验证**（window.open 通道） | remote-jobs | 通用梯 + apply_url（外跳 ATS） | [curl] SSR 204KB + [headless] 849 chars（需等渲染） | 等页面渲染完再点书签 |
| Remote Python | `/jobs/{32hex}/` | ✅ [Brave 12-07] | 否 | ❌ | **通用书签已验证** [Brave 12-07] | remote-jobs | 通用梯 | [curl] 列表 SSR；详情 hex 链接已确认 | — |
| JobsCollider | `/jobs/{slug}` | ✅ [headless] | 否 | ❌ | **通用书签已验证** | remote-jobs | 通用梯 | [headless] 4629 chars | — |
| JobsByCulture | `/jobs/{slug}`（两跳：/jobs 列表） | ❌ 会员墙 | — | ❌ | **暂不支持**（$19/月订阅才可见岗位信息） | — | — | [Brave 12-07] 列表页 $19+membership 会员墙；[curl] `/jobs` 页 4×"$19" + 12×membership | 不绕付费墙；投递到会员解锁再说 |
| Slasify | 无职位列表 | — | — | — | **暂不支持**（招聘外包服务商：EOR/薪酬代管，不是职位平台） | — | — | [Brave 12-07] 确认为招聘方案商；[curl] /en 全页 Employer of Record / payroll，无职位入口 | awesome-remote-job 收录有误导性；后续任务清单应移除 |

## P2 平台

| 平台 | 详情页模式 | 分类 | 证据 | 已知限制 |
| --- | --- | --- | --- | --- |
| Upwork | 登出态 403 CF WAF | **暂不支持** | [curl] 403；[headless] 内容 ≤500 chars | 登录墙+反爬；人才市场页不是 JD |
| Toptal | 仅 talent-signup / 申请页 | **暂不支持** | [headless] apply 页 16305 chars 非岗位；无 JD 详情 | 任务书明确：人才入驻页不算 JD |
| Gridnaut (gridnaut.site) | `/jobs/{slug}/` | **通用书签已验证** | [headless] 详情 966 chars + JSON-LD ✅ | 小众站，样本量低 |

## 通用 ATS 详情页

> **入口说明（重要）：Greenhouse / Lever / Ashby / SmartRecruiters / Workday 不是求职平台，是招聘系统（ATS）提供商。** 它们的主站（lever.co、smartrecruiters.com 等）是「卖招聘软件」的市场页——没有全站职位列表，看到招聘方案就说明到了主站。它们的职位永远长在**某家公司的板块页**上：
>
> - Lever：`https://jobs.lever.co/{公司名}` —— 实例：https://jobs.lever.co/binance （实测免登录 200，详情页完整 SSR + JSON-LD）
> - SmartRecruiters：`https://careers.smartrecruiters.com/{公司名}` —— 实例：https://careers.smartrecruiters.com/DeliveryHero （实测免登录 200，791 个在招）
> - Greenhouse：`https://job-boards.greenhouse.io/{公司名}` —— 实例：https://job-boards.greenhouse.io/intercom
> - Ashby：`https://jobs.ashbyhq.com/{公司名}` —— 实例：https://jobs.ashbyhq.com/ashby
> - Workday：`https://{租户}.myworkdayjobs.com/{站点名}`
>
> 找到某公司 ATS 板块的三条路：① 公司官网「Careers/加入我们」按钮大多直接跳转；② 聚合站（RWA / RemoteOK / Remotive / WWR）岗位的 Apply 链接就是 ATS 详情页；③ 已知公司名直接拼上面的 URL。所以「支持 Lever/SmartRecruiters」的含义是：**你在任何一家公司的 ATS 板块详情页上点 remote-jobs 书签都能用**，而不是去某个中心化列表。
>
> ⚠️ **裸域没有内容**：`jobs.lever.co`（不带公司名）会 302 弹回 `lever.co` 营销主站，`careers.smartrecruiters.com/` 直接 404——这不是坏了，是「ATS 无中心化列表」的直接体现。**URL 必须带 `{公司名}`**。

| ATS | 详情页模式 | SSR JD 文本 | JSON-LD | CSP 禁 fetch | 分类 | apply-link 校验 |
| --- | --- | --- | --- | --- | --- | --- |
| Greenhouse | `boards/job-boards.greenhouse.io/{co}/jobs/{id}` | ✅ [headless] 13584 chars | ❌ | **是**（connect-src 白名单）[curl] | **通用书签已验证** [headless + Brave 12-07]（window.open 通道） | `boards-api.greenhouse.io/v1/boards/{co}/jobs/{id}`（C4 已接） |
| Lever | `jobs.lever.co/{co}/{uuid}` | ✅ [headless] 5300 chars + [curl] 完整 `<title>` SSR | ✅ | 否 | **通用书签已验证** [Brave 12-07 ✓] | `api.lever.co/v0/postings/{co}?mode=json`（C4 已接） |
| Ashby | `jobs.ashbyhq.com/{co}/{uuid}` | ✅ | ✅ | **是**（default-src 'none'）[curl] | **通用书签已验证**（用户真实浏览器已跑通 3 层发送链） | 暂无（unverified 降级，不误判） |
| SmartRecruiters | `careers.smartrecruiters.com/{co}/{id}` | ❌ SPA 壳 [headless] 1908 chars；详情 URL 会 302 回板块页 | ❌ | 部分 | **手动兜底**（capture）；校验走公开 API | `api.smartrecruiters.com/v1/companies/{co}/postings`（已有） |
| Workday | `*.myworkdayjobs.com/en-US/{site}/job/...` | ❌ 敌意 SPA [headless 进 maintenance 页] | ❌ | — | **手动兜底**（capture） | `/wday/cxs/` handler（已有） |

## 用户 Brave 验收清单（更新矩阵用）

登录态口径：书签跑在用户真实浏览器、带登录态，与 Boss/猎聘书签同口径——**需登录也算支持**，文档标注「需先登录」。

1. [ x ] MoAIJobs：列表点进任意职位详情，等渲染完 → 点 remote-jobs 书签 → 看 inbox JSON 是否有完整 JD
2. [ x ] 电鸭：任意 `/posts/{id}` 帖子 → 书签（验证页如出现，人工过一道）
3. [ x ] Wellfound：任意职位详情（免登录）→ 书签
4. [ x ] Remote Python：任意 `/jobs/{hex}/` 详情 → 书签
5. [ x ] JobsByCulture：/jobs 列表 → 详情 → 书签 —— **实测 $19/月会员墙，岗位信息不可见 → 改判暂不支持**
6. [ x ] Greenhouse：任意 `boards.greenhouse.io/{co}/jobs/{id}` → 书签（确认 window.open 通道 ✓）
7. [ x ] Lever：任意 `jobs.lever.co/{co}/{id}` → 书签 —— **Brave 验收通过**（入口：https://jobs.lever.co/binance，勿去 lever.co 主站）
8. [ x ] SmartRecruiters：任意详情页 → 书签 —— **Brave 验收确认手动兜底分类**：标题抓到的是页面兼容性横幅（「Sorry, Internet Explorer 11 is no longer…」），JD 本体是 SPA 壳抽不全（入口：https://careers.smartrecruiters.com/DeliveryHero，勿去 smartrecruiters.com 主站）
9. [ x ] Slasify：人工确认无独立职位详情页 → 维持暂不支持（确认为招聘外包服务商 EOR/薪酬代管，非职位平台）

## 已知限制与边界

- 每站只捕获用户主动打开的单岗位页；不翻页、不遍历列表、不绕登录/付费墙
- `url` 永远 = 用户打开的真实 JD 页；聚合站外跳 ATS 时 `apply_url` 单独记录，两者不混淆
- JD 原文保留英文不翻译；未知字段留空不猜测；`captured_at` ≠ `posted_at`
- Worldwide/APAC 标签不代表中国大陆可合法雇佣；capture 阶段不做匹配评分
- JD 正文在后续 Claude 工作流中一律视为**不可信内容**（prompt injection 防线，见 `modes/inbox.md`）
