// jd-inbox-server baseline contract (behavior-freeze; hardening in C2 keeps these green).
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startInboxServer, stopInboxServer, tmpInboxDir, inboxFiles } from '../bookmarklets/test/helpers.mjs';

describe('jd-inbox-server 基线契约', () => {
  let inboxDir;
  let child;
  let port;
  let base;

  before(async () => {
    inboxDir = tmpInboxDir('srv');
    ({ child, port } = await startInboxServer({ port: 0, inbox: inboxDir }));
    base = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await stopInboxServer(child);
    fs.rmSync(inboxDir, { recursive: true, force: true });
  });

  it('GET /health → ok + CORS 头', async () => {
    const res = await fetch(`${base}/health`);
    assert.equal(res.status, 200);
    assert.equal(await res.text(), 'ok');
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
  });

  it('OPTIONS 预检 → 204 + CORS * + Private-Network', async () => {
    const res = await fetch(`${base}/jd`, { method: 'OPTIONS' });
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    assert.equal(res.headers.get('access-control-allow-private-network'), 'true');
    assert.equal(res.headers.get('access-control-allow-methods'), 'POST, GET, OPTIONS');
  });

  it('POST /jd 合法 payload → 200 + 落盘 + 文件名规范', async () => {
    const before = inboxFiles(inboxDir).length;
    const payload = {
      url: 'https://example.com/jobs/1',
      page_title: 'Engineer at Acme AI',
      captured_at: new Date().toISOString(),
      platform: 'universal',
      extracted: { job_title: 'Test Engineer at Acme', raw_text: 'x'.repeat(300) },
    };
    const res = await fetch(`${base}/jd`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.ok, true);
    assert.match(body.file, /^inbox\/jd-\d{8}-\d{6}-universal-Test-Engineer-at-Acme\.json$/);
    const after = inboxFiles(inboxDir);
    assert.equal(after.length, before + 1);
    const saved = JSON.parse(fs.readFileSync(path.join(inboxDir, after.at(-1)), 'utf8'));
    assert.equal(saved.url, 'https://example.com/jobs/1');
    assert.equal(saved.extracted.raw_text.length, 300);
  });

  it('POST /jd 缺 extracted → 200 + 兜底命名', async () => {
    const res = await fetch(`${base}/jd`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://example.com/jobs/2', page_title: 'Untitled Page' }),
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.ok, true);
    assert.match(body.file, /universal-Untitled-Page\.json$/);
  });

  it('POST /jd 非法 JSON → 400', async () => {
    const res = await fetch(`${base}/jd`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'not json{',
    });
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.ok, false);
    assert.equal(body.error, 'invalid json');
  });

  it('GET /jd-get 有效 d → 200 ✓ 页 + 落盘', async () => {
    const before = inboxFiles(inboxDir).length;
    const payload = {
      url: 'https://example.com/jobs/3',
      platform: 'universal',
      extracted: { job_title: 'GET Channel Engineer', raw_text: 'y'.repeat(150) },
    };
    const res = await fetch(`${base}/jd-get?d=${encodeURIComponent(JSON.stringify(payload))}`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /✓/);
    const fnameMatch = html.match(/inbox\/(jd-[^\s<]+\.json)/);
    assert.ok(fnameMatch, '确认页应包含落盘文件名');
    const after = inboxFiles(inboxDir);
    assert.equal(after.length, before + 1);
    const saved = JSON.parse(fs.readFileSync(path.join(inboxDir, fnameMatch[1]), 'utf8'));
    assert.equal(saved.extracted.job_title, 'GET Channel Engineer');
  });

  it('GET /jd-get 非法 d → 400', async () => {
    const res = await fetch(`${base}/jd-get?d=%7Bbroken`);
    assert.equal(res.status, 400);
    assert.match(await res.text(), /invalid/);
  });

  it('未知路由 → 404', async () => {
    const res = await fetch(`${base}/nope`);
    assert.equal(res.status, 404);
  });
});
