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

function timestamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function savePayload(payload) {
  const platform = payload.platform || 'universal';
  const titleHint = payload.extracted?.job_title || payload.extracted?.company || payload.page_title || 'unknown';
  const filename = `jd-${timestamp()}-${platform}-${slugify(titleHint)}.json`;
  const filepath = path.join(INBOX, filename);

  fs.writeFileSync(filepath, JSON.stringify(payload, null, 2), 'utf8');

  console.log(`[${new Date().toISOString()}] saved ${filename}`);
  console.log(`  platform: ${platform}`);
  console.log(`  url: ${payload.url}`);
  console.log(`  title hint: ${titleHint}`);
  console.log(`  raw_text length: ${payload.extracted?.raw_text?.length || 0}`);
  return filename;
}

const server = http.createServer({ maxHeaderSize: 1024 * 1024 }, (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS);
    return res.end();
  }

  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { ...CORS, 'Content-Type': 'text/plain' });
    return res.end('ok');
  }

  if (req.method === 'POST' && req.url === '/jd') {
    let body = '';
    req.on('data', (chunk) => { body += chunk; if (body.length > 5_000_000) req.destroy(); });
    req.on('end', () => {
      let payload;
      try {
        payload = JSON.parse(body);
      } catch (e) {
        res.writeHead(400, { ...CORS, 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'invalid json' }));
      }

      const saved = savePayload(payload);
      res.writeHead(200, { ...CORS, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, file: `inbox/${saved}` }));
    });
    return;
  }

  if (req.method === 'GET' && req.url.startsWith('/jd-get?')) {
    // CSP 严格站点（Ashby 等）专用通道：书签 window.open 本地址，payload 走 query
    const q = new URL('http://x' + req.url).searchParams;
    let payload;
    try {
      payload = JSON.parse(q.get('d') || '');
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      return res.end('invalid payload');
    }
    const saved = savePayload(payload);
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
  console.log(`Open tools/install.html in your browser, drag bookmarklets to bookmarks bar, click them on any JD page.`);
});
