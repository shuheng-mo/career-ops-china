// jd-inbox-server hardening: payload validation, filename injection, collision,
// write-failure semantics, token mode.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startInboxServer, stopInboxServer, tmpInboxDir, inboxFiles } from '../bookmarklets/test/helpers.mjs';

function localTimestamp(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

describe('jd-inbox-server 加固', () => {
  let inboxDir;
  let child;
  let port;
  let base;

  before(async () => {
    inboxDir = tmpInboxDir('harden');
    ({ child, port } = await startInboxServer({ port: 0, inbox: inboxDir }));
    base = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await stopInboxServer(child);
    fs.rmSync(inboxDir, { recursive: true, force: true });
  });

  const post = (payload) => fetch(`${base}/jd`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  it('非法 payload（数组/null/标量）→ 400 payload must be an object', async () => {
    for (const bad of [[1, 2], null, 'str', 42]) {
      const res = await post(bad);
      const body = await res.json();
      assert.equal(res.status, 400, `input: ${JSON.stringify(bad)}`);
      assert.equal(body.ok, false);
      assert.equal(body.error, 'payload must be an object');
    }
  });

  it('url 缺失/非法协议/超长 → 400', async () => {
    for (const [payload, error] of [
      [{ extracted: {} }, 'url is required'],
      [{ url: 'ftp://example.com/jd' }, 'invalid url protocol'],
      [{ url: 'javascript:alert(1)' }, 'invalid url protocol'],
      [{ url: 'not a url at all' }, 'invalid url'],
      [{ url: `https://example.com/${'a'.repeat(3000)}` }, 'url too large'],
    ]) {
      const res = await post(payload);
      const body = await res.json();
      assert.equal(res.status, 400, JSON.stringify(payload));
      assert.equal(body.error, error);
    }
  });

  it('platform 注入（../ 等路径字符）→ slug 化为安全文件名', async () => {
    const res = await post({
      url: 'https://example.com/jd',
      platform: '../../.evil/x  Co:RP',
      extracted: { job_title: 'Injection Probe', raw_text: 'z'.repeat(200) },
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.ok(body.ok);
    const fname = body.file.replace(/^inbox\//, '');
    assert.match(fname, /^jd-\d{8}-\d{6}-[a-z0-9-]+-Injection-Probe\.json$/, 'platform 必须 slug 化为安全文件名');
    const savedName = path.basename(fname);
    const listed = fs.readdirSync(inboxDir);
    assert.ok(listed.includes(savedName), `落盘文件应在 inbox 内: ${savedName}`);
    assert.equal(listed.filter((f) => f.includes('.evil')).length, 0, '不得出现路径穿越产物');
  });

  it('platform 非字符串 → 400', async () => {
    const res = await post({ url: 'https://example.com/jd', platform: { evil: true } });
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.error, 'platform must be a string');
  });

  it('extracted.raw_text 非字符串 / 超大 → 400', async () => {
    let res = await post({ url: 'https://example.com/jd', extracted: { raw_text: 123 } });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, 'extracted.raw_text must be a string');

    res = await post({ url: 'https://example.com/jd', extracted: { raw_text: 'x'.repeat(400_001) } });
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /raw_text too large/);
  });

  it('同秒重复捕获 → 追加 -2 后缀，不覆盖', async () => {
    const payload = {
      url: 'https://example.com/jd-dup',
      platform: 'universal',
      extracted: { job_title: 'Collision Engineer', raw_text: 'c'.repeat(200) },
    };
    // 预写未来 3 秒内所有候选文件名，使本次写入必然命中冲突分支（不依赖同秒时序）
    const now = Date.now();
    for (const offset of [0, 1000, 2000]) {
      const ts = localTimestamp(new Date(now + offset));
      fs.writeFileSync(path.join(inboxDir, `jd-${ts}-universal-Collision-Engineer.json`), '{"preseeded":true}', 'utf8');
    }
    const res = await post(payload);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.match(body.file, /Collision-Engineer-2\.json$/, '应写 -2 后缀文件: ' + body.file);
    const preseeded = fs.readFileSync(path.join(inboxDir, path.basename(body.file.replace(/-2\.json$/, '.json'))), 'utf8');
    assert.equal(preseeded, '{"preseeded":true}', '原文件内容不得被覆盖');
    const saved = JSON.parse(fs.readFileSync(path.join(inboxDir, path.basename(body.file)), 'utf8'));
    assert.equal(saved.extracted.job_title, 'Collision Engineer');
  });

  it('写失败（inbox 只读）→ 500 write failed，不返回 ok:true', async () => {
    const roDir = path.join(os.tmpdir(), `jd-ro-${Date.now()}`);
    fs.mkdirSync(roDir, { mode: 0o500 });
    let child2, port2;
    try {
      ({ child: child2, port: port2 } = await startInboxServer({ port: 0, inbox: roDir }));
      const res = await fetch(`http://127.0.0.1:${port2}/jd`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://example.com/jd', extracted: { job_title: 'X', raw_text: 'y' } }),
      });
      assert.equal(res.status, 500);
      const body = await res.json();
      assert.equal(body.ok, false);
      assert.equal(body.error, 'write failed');
    } finally {
      await stopInboxServer(child2);
      fs.chmodSync(roDir, 0o700);
      fs.rmSync(roDir, { recursive: true, force: true });
    }
  });

  it('GET /jd-get 非法 payload → 400 invalid payload', async () => {
    const res = await fetch(`${base}/jd-get?d=${encodeURIComponent(JSON.stringify({ url: 'ftp://x/y' }))}`);
    assert.equal(res.status, 400);
    assert.match(await res.text(), /invalid payload/);
  });
});

describe('jd-inbox-server token 模式', () => {
  let inboxDir;
  let child;
  let port;
  let base;
  const TOKEN = 'test-secret';

  before(async () => {
    inboxDir = tmpInboxDir('token');
    ({ child, port } = await startInboxServer({ port: 0, inbox: inboxDir, token: TOKEN }));
    base = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await stopInboxServer(child);
    fs.rmSync(inboxDir, { recursive: true, force: true });
  });

  const validPayload = { url: 'https://example.com/jd', extracted: { job_title: 'T', raw_text: 'r' } };

  it('无 token POST → 403 unauthorized', async () => {
    const res = await fetch(`${base}/jd`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validPayload),
    });
    assert.equal(res.status, 403);
    assert.equal((await res.json()).error, 'unauthorized');
  });

  it('错误 token POST → 403', async () => {
    const res = await fetch(`${base}/jd?t=wrong`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validPayload),
    });
    assert.equal(res.status, 403);
  });

  it('query t= 正确 → 200 落盘', async () => {
    const res = await fetch(`${base}/jd?t=${TOKEN}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validPayload),
    });
    assert.equal(res.status, 200);
    assert.ok((await res.json()).ok);
  });

  it('header X-JD-Token 正确 → 200', async () => {
    const res = await fetch(`${base}/jd`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-JD-Token': TOKEN },
      body: JSON.stringify(validPayload),
    });
    assert.equal(res.status, 200);
    assert.ok((await res.json()).ok);
  });

  it('GET /jd-get 无 token → 403；带 token → 200', async () => {
    const d = encodeURIComponent(JSON.stringify(validPayload));
    let res = await fetch(`${base}/jd-get?d=${d}`);
    assert.equal(res.status, 403);
    res = await fetch(`${base}/jd-get?d=${d}&t=${TOKEN}`);
    assert.equal(res.status, 200);
    assert.match(await res.text(), /✓/);
  });

  it('token 关闭时 ?t= 参数被忽略（向后兼容）', async () => {
    const inboxDir2 = tmpInboxDir('notoken');
    const { child: c2, port: p2 } = await startInboxServer({ port: 0, inbox: inboxDir2 });
    try {
      const res = await fetch(`http://127.0.0.1:${p2}/jd?t=anything`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validPayload),
      });
      assert.equal(res.status, 200);
    } finally {
      await stopInboxServer(c2);
      fs.rmSync(inboxDir2, { recursive: true, force: true });
    }
  });
});
