// JD capture e2e: bookmarklets in a real browser (Playwright) + real inbox server.
// Single file on purpose — node --test runs files in parallel processes and both
// suites need port 8787 (bookmarklet send chain hardcodes it); merging keeps the
// 8787 acquisition race-free and the run faster (shared browser).
//
// All extraction tests go through the window.open channel (route aborts /jd) so
// payload assertions don't depend on port ownership; fetch-tier tests run only
// when the test owns 8787.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startFixtureServer } from './fixture-server.mjs';
import {
  startInboxServer, stopInboxServer, isPortFree, installStubs, runBookmarklet,
  inboxFiles, readJdGetUrl, tmpInboxDir,
} from './helpers.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

describe('JD 捕获 e2e', () => {
  let browser;
  let ctxBlocked; // 页面 → 8787 一律 abort（模拟 CSP 拦截 / 防止误写真实 inbox）
  let ctxOpen;    // 不拦截：fetch 通道可用（仅在 8787 归测试所有时使用）
  let fixture;
  let inboxDir;
  let inboxChild;
  let inboxPort;
  let port8787Free;

  before(async () => {
    inboxDir = tmpInboxDir('capture-e2e');
    port8787Free = await isPortFree(8787);
    ({ child: inboxChild, port: inboxPort } = await startInboxServer({
      port: port8787Free ? 8787 : 0, inbox: inboxDir,
    }));
    fixture = await startFixtureServer(path.join(HERE, 'fixtures'));
    browser = await chromium.launch({
      // ATS fixture 走真实主机名（bookmarklet 的 platform 表按 hostname 匹配），
      // 解析到本机 fixture server
      args: ['--host-resolver-rules=MAP boards.greenhouse.io 127.0.0.1, MAP jobs.lever.co 127.0.0.1, MAP jobs.ashbyhq.com 127.0.0.1'],
    });
    ctxBlocked = await browser.newContext();
    await ctxBlocked.route('**/jd', (route) => route.abort());
    ctxOpen = await browser.newContext();
  });

  after(async () => {
    await browser.close();
    await stopInboxServer(inboxChild);
    fixture.server.close();
    fs.rmSync(inboxDir, { recursive: true, force: true });
  });

  // 统一走 window.open 桩：页面内两层 fetch 被路由 abort（模拟 CSP）→ payload 从
  // /jd-get?d= 里解码断言。pathOrUrl 可以是相对路径（fixture.base）或完整 URL（ATS 主机名）
  async function captureViaOpen(pathOrUrl, bookmarklet = 'remote-jobs.js') {
    const page = await ctxBlocked.newPage();
    await page.goto(/https?:\/\//.test(pathOrUrl) ? pathOrUrl : `${fixture.base}${pathOrUrl}`);
    await installStubs(page);
    await runBookmarklet(page, bookmarklet);
    const { alerts, opens } = await page.evaluate(() => window.__jdTest);
    const pageUrl = page.url();
    await page.close();
    return { alerts, opens, pageUrl };
  }

  describe('universal.js 发送链基线', () => {
    it('fetch 通道：无 CSP 页面捕获成功并落盘', async (t) => {
      if (!port8787Free) return t.skip('8787 被占用（本机 inbox server 在跑？）——fetch 通道测试跳过');
      const before = inboxFiles(inboxDir).length;
      const page = await ctxOpen.newPage();
      await page.goto(`${fixture.base}/basic-jd.html`);
      await installStubs(page);
      await runBookmarklet(page, 'universal.js');
      const { alerts, opens } = await page.evaluate(() => window.__jdTest);
      assert.equal(opens.length, 0, '不应走 window.open 通道');
      assert.ok(alerts.length >= 1, '应有 alert 反馈');
      assert.match(alerts[0], /^✓ JD captured/);
      const after = inboxFiles(inboxDir);
      assert.equal(after.length, before + 1, 'inbox 应新增一个 JSON');
      const fnameMatch = alerts[0].match(/inbox\/(jd-[^\s]+\.json)/);
      assert.ok(fnameMatch, 'alert 应包含落盘文件名');
      const saved = JSON.parse(fs.readFileSync(path.join(inboxDir, fnameMatch[1]), 'utf8'));
      assert.equal(saved.platform, 'universal');
      assert.equal(saved.url, `${fixture.base}/basic-jd.html`);
      assert.equal(saved.extracted.job_title, 'Senior Applied AI Engineer');
      assert.ok(saved.extracted.raw_text.length > 200);
      await page.close();
    });

    it('CSP 通道：严格 CSP 页面走 window.open /jd-get，GET 后落盘', async () => {
      const before = inboxFiles(inboxDir).length;
      const page = await ctxBlocked.newPage();
      await page.goto(`${fixture.base}/csp-strict.html`);
      await installStubs(page);
      await runBookmarklet(page, 'universal.js');
      const { alerts, opens } = await page.evaluate(() => window.__jdTest);
      assert.equal(opens.length, 1, '应恰好发起一次 window.open');
      assert.ok(opens[0].startsWith('http://127.0.0.1:8787/jd-get?d='), '目标应为 /jd-get 通道');
      assert.equal(alerts.length, 1);
      assert.match(alerts[0], /新标签/);
      const { u, payload } = readJdGetUrl(opens[0]);
      assert.equal(payload.platform, 'universal');
      assert.equal(payload.extracted.job_title, 'Staff Agent Platform Engineer');
      assert.ok(payload.extracted.raw_text.length > 200);
      // 书签硬编码 8787；端口改写为测试 server 实际端口后走真实 GET 验证全链路
      u.port = String(inboxPort);
      const res = await fetch(u);
      assert.equal(res.status, 200);
      const html = await res.text();
      assert.match(html, /✓/);
      const fnameMatch = html.match(/inbox\/(jd-[^\s<]+\.json)/);
      assert.ok(fnameMatch, '确认页应包含落盘文件名');
      const after = inboxFiles(inboxDir);
      assert.equal(after.length, before + 1, 'GET /jd-get 应落盘一个 JSON');
      const saved = JSON.parse(fs.readFileSync(path.join(inboxDir, fnameMatch[1]), 'utf8'));
      assert.equal(saved.extracted.job_title, 'Staff Agent Platform Engineer');
      await page.close();
    });

    it('列表页（正文过短）：alert 报错、不发起任何捕获', async () => {
      const before = inboxFiles(inboxDir).length;
      const page = await ctxBlocked.newPage();
      await page.goto(`${fixture.base}/list-page.html`);
      await installStubs(page);
      await runBookmarklet(page, 'universal.js');
      const { alerts, opens } = await page.evaluate(() => window.__jdTest);
      assert.equal(opens.length, 0);
      assert.equal(alerts.length, 1);
      assert.match(alerts[0], /^❌/);
      assert.equal(inboxFiles(inboxDir).length, before, '不应落盘');
      await page.close();
    });
  });

  describe('remote-jobs.js 提取梯', () => {
    it('JSON-LD 全字段映射（含 HTML description 剥标签）', async () => {
      const { opens } = await captureViaOpen('/jsonld-full.html');
      assert.equal(opens.length, 1);
      const { payload } = readJdGetUrl(opens[0]);
      assert.equal(payload.platform, 'remote-generic', '127.0.0.1 不在平台表 → generic，但 JSON-LD 仍生效');
      const ex = payload.extracted;
      assert.equal(ex.job_title, 'Principal AI Engineer, Platform');
      assert.equal(ex.company, 'Northwind Labs');
      assert.equal(ex.posted_at, '2026-12-01');
      assert.equal(ex.employment_type, 'FULL_TIME');
      assert.equal(ex.remote_scope, 'remote');
      assert.equal(ex.work_mode, 'remote');
      assert.equal(ex.eligible_locations, 'United States, Germany');
      assert.equal(ex.location, 'Berlin, DE');
      assert.equal(ex.salary, '90000 - 130000');
      assert.equal(ex.salary_currency, 'EUR');
      assert.equal(ex.salary_period, 'YEAR');
      assert.equal(payload.source_job_id, 'nw-2026-0889', 'source_job_id 是页面身份字段 → 顶层');
      assert.equal(payload.canonical_url, 'https://northwind-labs.example/careers/principal-ai-engineer');
      assert.ok(ex.description && !ex.description.includes('<'), 'description 应剥掉 HTML 标签');
      assert.ok(ex.description.includes('agentic systems'));
      assert.ok(ex.raw_text.includes('agentic systems for logistics'), 'raw_text 仍来自 DOM 主块');
      assert.equal(payload.url, `${fixture.base}/jsonld-full.html`);
    });

    it('JSON-LD @graph 数组容忍 + 单值薪资', async () => {
      const { opens } = await captureViaOpen('/jsonld-graph.html');
      const { payload } = readJdGetUrl(opens[0]);
      const ex = payload.extracted;
      assert.equal(ex.job_title, 'Senior Data Engineer');
      assert.equal(ex.company, 'Harbor Analytics');
      assert.equal(ex.employment_type, 'CONTRACTOR');
      assert.equal(ex.salary, '160000');
      assert.equal(ex.salary_currency, 'USD');
      assert.equal(ex.remote_scope, 'remote');
    });

    it('Greenhouse 详情：无 JSON-LD 时 h1 标题 + 路径 company/job_id + CSP 走新标签', async () => {
      const { alerts, opens } = await captureViaOpen(`http://boards.greenhouse.io:${fixture.port}/acme/jobs/7293456`);
      assert.equal(opens.length, 1, 'CSP 站点应走 window.open 通道');
      assert.match(alerts[0], /新标签/);
      const { payload } = readJdGetUrl(opens[0]);
      assert.equal(payload.platform, 'greenhouse');
      assert.equal(payload.extracted.company, 'acme');
      assert.equal(payload.source_job_id, '7293456');
      assert.equal(payload.extracted.job_title, 'Staff Software Engineer, Data Infrastructure');
      assert.ok(payload.extracted.raw_text.includes('data infrastructure behind our agent platform'));
      assert.equal(payload.extracted.posted_at, undefined, '无 JSON-LD 时不猜发布时间');
    });

    it('Lever 详情：JSON-LD 与路径字段合并', async () => {
      const { opens } = await captureViaOpen(`http://jobs.lever.co:${fixture.port}/binance/7c5d03b5-ce74-45b7-b38d-c46adce58047`);
      const { payload } = readJdGetUrl(opens[0]);
      assert.equal(payload.platform, 'lever');
      assert.equal(payload.extracted.company, 'Binance', 'JSON-LD org 名优先');
      assert.equal(payload.source_job_id, '7c5d03b5-ce74-45b7-b38d-c46adce58047');
      assert.equal(payload.extracted.employment_type, 'FULL_TIME');
      assert.equal(payload.extracted.salary_currency, 'USD');
    });

    it('Ashby 详情：identifier 优先于路径 uuid', async () => {
      const { opens } = await captureViaOpen(`http://jobs.ashbyhq.com:${fixture.port}/withclutch/9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d`);
      const { payload } = readJdGetUrl(opens[0]);
      assert.equal(payload.platform, 'ashby');
      assert.equal(payload.source_job_id, 'FIN-2261', 'JSON-LD identifier 优先');
      assert.equal(payload.extracted.company, 'Withclutch');
      assert.equal(payload.extracted.remote_scope, 'remote');
    });

    it('聚合站外跳 ATS：apply_url 记录外跳链接，url 保持当前页', async () => {
      const { opens } = await captureViaOpen('/apply-external.html');
      const { payload } = readJdGetUrl(opens[0]);
      assert.equal(payload.apply_url, 'https://jobs.ashbyhq.com/withclutch/9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d');
      assert.equal(payload.url, `${fixture.base}/apply-external.html`);
      assert.equal(payload.extracted.company, 'Withclutch');
    });

    it('已失效横幅 → status_text 捕获', async () => {
      const { opens } = await captureViaOpen('/closed-banner.html');
      const { payload } = readJdGetUrl(opens[0]);
      assert.equal(payload.extracted.status_text, 'no longer accepting applications');
    });

    it('中文 JD 正常捕获', async () => {
      const { opens } = await captureViaOpen('/zh-detail.html');
      const { payload } = readJdGetUrl(opens[0]);
      assert.equal(payload.extracted.job_title, '远程 AI 应用工程师（全远程）');
      assert.ok(payload.extracted.raw_text.includes('智能问答'));
    });

    it('SPA 延迟渲染 → 重试后捕获', async () => {
      const { alerts, opens } = await captureViaOpen('/spa-late.html');
      assert.equal(opens.length, 1);
      const { payload } = readJdGetUrl(opens[0]);
      assert.equal(payload.extracted.job_title, 'Backend Engineer, AI Infra');
      assert.ok(payload.extracted.raw_text.includes('multi-model routing'));
    });

    it('列表页（正文过短）：不捕获', async () => {
      const { alerts, opens } = await captureViaOpen('/list-page.html');
      assert.equal(opens.length, 0);
      assert.match(alerts[0], /^❌/);
    });

    it('fetch 通道：POST 落盘携带全部新字段（8787 空闲时）', async (t) => {
      if (!port8787Free) return t.skip('8787 被占用 —— fetch 通道测试跳过');
      const before = inboxFiles(inboxDir).length;
      const page = await ctxOpen.newPage();
      await page.goto(`${fixture.base}/jsonld-full.html`);
      await installStubs(page);
      await runBookmarklet(page, 'remote-jobs.js');
      const { alerts, opens } = await page.evaluate(() => window.__jdTest);
      assert.equal(opens.length, 0);
      assert.match(alerts[0], /^✓ JD captured \[remote-generic\]/);
      const fname = alerts[0].match(/inbox\/(jd-[^\s]+\.json)/)[1];
      const saved = JSON.parse(fs.readFileSync(path.join(inboxDir, fname), 'utf8'));
      assert.equal(saved.platform, 'remote-generic');
      assert.equal(saved.source_job_id, 'nw-2026-0889');
      assert.equal(saved.extracted.salary_currency, 'EUR');
      assert.equal(inboxFiles(inboxDir).length, before + 1);
      await page.close();
    });
  });
});
