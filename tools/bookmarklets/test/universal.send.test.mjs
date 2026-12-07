// universal.js send-chain baseline: real browser (Playwright) + real inbox server + fixtures.
import test, { describe, it, before, after } from 'node:test';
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

describe('universal.js 发送链基线', () => {
  let browser;
  let ctxBlocked; // 页面 → 8787 一律 abort（模拟 CSP 拦截 / 防止误写真实 inbox）
  let ctxOpen;    // 不拦截：fetch 通道可用（仅在 8787 归测试所有时使用）
  let fixture;
  let inboxDir;
  let inboxChild;
  let inboxPort;
  let port8787Free;

  before(async () => {
    inboxDir = tmpInboxDir('send');
    port8787Free = await isPortFree(8787);
    ({ child: inboxChild, port: inboxPort } = await startInboxServer({
      port: port8787Free ? 8787 : 0, inbox: inboxDir,
    }));
    fixture = await startFixtureServer(path.join(HERE, 'fixtures'));
    browser = await chromium.launch();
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
