#!/usr/bin/env node
// JD Inbox Server — receives JD payloads from browser bookmarklets and
// writes them to inbox/ for Claude to process via /career-ops inbox.
//
// Usage:
//   node tools/jd-inbox-server.mjs [--port=8787] [--inbox=<dir>] [--token=<secret>]
//
//   --port=0        随机端口（测试用）；启动日志打印实际端口
//   --inbox=<dir>   覆盖 inbox 目录（测试用，默认 <repo>/inbox）
//   --token=<s>     可选共享口令：开启后 POST/GET 需带 ?t=<s> 或 header X-JD-Token
//
// Endpoints:
//   POST /jd       — accepts JSON body (see schema in tools/bookmarklets/*)
//   GET  /jd-get?d=<urlencoded-json> — 同功能的 GET 通道：CSP 严格站点（如 Ashby，
//                    connect-src 'self'）禁页面 fetch 任何外部地址，书签改用
//                    window.open 走本路由完成捕获。d 可能很大，header 上限放宽到 1MB
//   GET  /health   — returns "ok"
//
// CORS is open (Allow-Origin: *) so bookmarklets running on any site can POST.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const args = Object.fromEntries(
  process.argv.slice(2)
    .filter(a => a.startsWith('--'))
    .map(a => {
      const i = a.indexOf('=');
      return i === -1 ? [a.slice(2), ''] : [a.slice(2, i), a.slice(i + 1)];
    })
);
const PORT = args.port !== undefined && args.port !== '' ? Number(args.port) : 8787;
const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const INBOX = path.resolve(args.inbox || path.join(ROOT, 'inbox'));

if (!fs.existsSync(INBOX)) fs.mkdirSync(INBOX, { recursive: true });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
  // Chromium Private/Local Network Access: a public https page calling
  // localhost sends a preflight that must be answered with this header.
  'Access-Control-Allow-Private-Network': 'true',
};

function slugify(s, max = 40) {
  if (!s) return 'unknown';
  return s
    .replace(/[\/\\<>:"|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, '-')
    .slice(0, max)
    .trim() || 'unknown';
}

// platform 也参与文件名构造：与 slugify 同强度处理，杜绝路径注入
function slugPlatform(s) {
  if (typeof s !== 'string' || !s.trim()) return 'universal';
  return s.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'universal';
}

const MAX_RAW_TEXT = 400_000;

// 返回 { ok: true } 或 { ok: false, error }。非法即 400 拒绝，不静默修正/截断；
// 未识别字段一律透传（前向兼容未来新增的可选字段）。
function validatePayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, error: 'payload must be an object' };
  }
  if (typeof payload.url !== 'string' || !payload.url) {
    return { ok: false, error: 'url is required' };
  }
  if (payload.url.length > 2048) {
    return { ok: false, error: 'url too large' };
  }
  let parsed;
  try {
    parsed = new URL(payload.url);
  } catch {
    return { ok: false, error: 'invalid url' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'invalid url protocol' };
  }
  if (payload.platform !== undefined && typeof payload.platform !== 'string') {
    return { ok: false, error: 'platform must be a string' };
  }
  const ex = payload.extracted;
  if (ex !== undefined && (typeof ex !== 'object' || ex === null || Array.isArray(ex))) {
    return { ok: false, error: 'extracted must be an object' };
  }
  for (const k of ['raw_text', 'description']) {
    const v = ex?.[k];
    if (v !== undefined && typeof v !== 'string') {
      return { ok: false, error: `extracted.${k} must be a string` };
    }
  }
  if (typeof ex?.raw_text === 'string' && ex.raw_text.length > MAX_RAW_TEXT) {
    return { ok: false, error: `extracted.raw_text too large (max ${MAX_RAW_TEXT})` };
  }
  return { ok: true };
}

function timestamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function savePayload(payload) {
  const platform = slugPlatform(payload.platform);
  const titleHint = payload.extracted?.job_title || payload.extracted?.company || payload.page_title || 'unknown';
  const base = `jd-${timestamp()}-${platform}-${slugify(titleHint)}`;
  let filename = `${base}.json`;
  // 同秒重复捕获：追加 -2..-999，绝不静默覆盖
  for (let i = 2; i < 1000; i++) {
    if (!fs.existsSync(path.join(INBOX, filename))) break;
    filename = `${base}-${i}.json`;
  }
  const filepath = path.join(INBOX, filename);
  const resolved = path.resolve(filepath);
  if (resolved !== INBOX && !resolved.startsWith(INBOX + path.sep)) {
    throw new Error('resolved path escaped inbox');
  }

  fs.writeFileSync(resolved, JSON.stringify(payload, null, 2), 'utf8');

  console.log(`[${new Date().toISOString()}] saved ${filename}`);
  console.log(`  platform: ${platform}`);
  console.log(`  url: ${payload.url}`);
  console.log(`  title hint: ${titleHint}`);
  console.log(`  raw_text length: ${payload.extracted?.raw_text?.length || 0}`);
  return filename;
}

// 可选共享口令（默认关闭）：--token=<secret> 启动后，写请求必须带
// ?t=<secret>（GET/window.open 通道）或 X-JD-Token 头 / ?t=（POST 通道）。
const TOKEN = args.token || '';

function hasValidToken(req, searchParams) {
  if (!TOKEN) return true;
  const fromQuery = searchParams?.get('t');
  const fromHeader = req.headers['x-jd-token'];
  return fromQuery === TOKEN || (fromHeader !== undefined && fromHeader === TOKEN);
}

const server = http.createServer({ maxHeaderSize: 1024 * 1024 }, (req, res) => {
  const pathname = new URL(req.url, 'http://x').pathname;

  // 预检必须无条件 204（带 token 模式下浏览器预检不会带自定义头之外的信息）
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS);
    return res.end();
  }

  if (req.method === 'GET' && pathname === '/health') {
    res.writeHead(200, { ...CORS, 'Content-Type': 'text/plain' });
    return res.end('ok');
  }

  if (req.method === 'POST' && pathname === '/jd') {
    const searchParams = new URL(req.url, 'http://x').searchParams;
    let body = '';
    req.on('data', (chunk) => { body += chunk; if (body.length > 5_000_000) req.destroy(); });
    req.on('end', () => {
      if (!hasValidToken(req, searchParams)) {
        res.writeHead(403, { ...CORS, 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'unauthorized' }));
      }
      let payload;
      try {
        payload = JSON.parse(body);
      } catch (e) {
        res.writeHead(400, { ...CORS, 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'invalid json' }));
      }
      const verdict = validatePayload(payload);
      if (!verdict.ok) {
        res.writeHead(400, { ...CORS, 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: verdict.error }));
      }
      let saved;
      try {
        saved = savePayload(payload);
      } catch (e) {
        console.error(`[${new Date().toISOString()}] write failed: ${e.message}`);
        res.writeHead(500, { ...CORS, 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'write failed' }));
      }
      res.writeHead(200, { ...CORS, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, file: `inbox/${saved}` }));
    });
    return;
  }

  if (req.method === 'GET' && req.url.startsWith('/jd-get?')) {
    // CSP 严格站点（Ashby 等）专用通道：书签 window.open 本地址，payload 走 query
    const fullUrl = new URL(req.url, 'http://x');
    if (!hasValidToken(req, fullUrl.searchParams)) {
      res.writeHead(403, { ...CORS, 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('unauthorized（token 不匹配）');
    }
    let payload;
    try {
      payload = JSON.parse(fullUrl.searchParams.get('d') || '');
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      return res.end('invalid payload');
    }
    const verdict = validatePayload(payload);
    if (!verdict.ok) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('invalid payload: ' + verdict.error);
    }
    let saved;
    try {
      saved = savePayload(payload);
    } catch (e) {
      console.error(`[${new Date().toISOString()}] write failed: ${e.message}`);
      res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(`<!DOCTYPE html><html lang="zh"><meta charset="utf-8"><title>JD capture failed</title>
<body style="font-family:-apple-system,'PingFang SC',sans-serif;background:#171129;color:#F5F1FF;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;margin:0">
<div style="font-size:22px;font-weight:700;color:#ff7a7a;">❌ 落盘失败</div>
<div style="margin-top:10px;color:#B7ACC8;">检查 inbox 目录权限后重试</div>
</body></html>`);
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(`<!DOCTYPE html><html lang="zh"><meta charset="utf-8">
<title>JD captured</title><body style="font-family:-apple-system,'PingFang SC',sans-serif;background:#171129;color:#F5F1FF;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;margin:0">
<div style="font-size:22px;font-weight:700;color:#B98AFF;">✓ JD 已捕获</div>
<div style="margin-top:10px;">inbox/${saved}</div>
<div style="margin-top:14px;color:#B7ACC8;font-size:13px;">回到 Claude 跑 /career-ops inbox 处理 · 本标签页可关闭</div>
</body></html>`);
  }

  res.writeHead(404, { ...CORS, 'Content-Type': 'text/plain' });
  res.end('not found');
});

server.listen(PORT, '127.0.0.1', () => {
  const actualPort = server.address()?.port ?? PORT;
  console.log(`JD Inbox Server listening on http://localhost:${actualPort}`);
  console.log(`  POST /jd   → writes to ${INBOX}/`);
  console.log(`  GET /health → ok`);
  console.log(`  token: ${TOKEN ? 'ENABLED（书签需带 ?t= / X-JD-Token）' : 'disabled（默认开放，仅 loopback 可达）'}`);
  console.log(`Open tools/install.html in your browser, drag bookmarklets to bookmarks bar, click them on any JD page.`);
});
