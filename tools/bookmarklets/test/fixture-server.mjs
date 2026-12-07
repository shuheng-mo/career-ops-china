// Minimal static server for bookmarklet test fixtures (ephemeral port, loopback only).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// ATS 风格路径 → fixture 文件名（书签的 path-derived company/job_id 解析需要真实路径形态）
const ALIASES = {
  '/acme/jobs/7293456': 'greenhouse-detail.html',
  '/binance/7c5d03b5-ce74-45b7-b38d-c46adce58047': 'lever-detail.html',
  '/withclutch/9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d': 'ashby-detail.html',
};

export function startFixtureServer(fixturesDir) {
  const root = path.resolve(fixturesDir);
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      let rel;
      try {
        rel = decodeURIComponent((req.url || '/').split('?')[0]);
      } catch {
        res.writeHead(400);
        return res.end('bad request');
      }
      const alias = ALIASES[rel];
      const full = alias
        ? path.join(root, alias)
        : path.resolve(root, '.' + (rel.endsWith('/') ? rel + 'index.html' : rel));
      if (full !== root && !full.startsWith(root + path.sep)) {
        res.writeHead(403);
        return res.end('forbidden');
      }
      let html;
      try {
        html = fs.readFileSync(full, 'utf8');
      } catch {
        res.writeHead(404);
        return res.end('not found');
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      resolve({ server, port, base: `http://127.0.0.1:${port}` });
    });
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const dir = process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
  const { port, base } = await startFixtureServer(dir);
  console.log(`fixtures at ${base} (dir: ${dir})`);
}
