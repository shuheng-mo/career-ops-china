// 前端 UI 静态检查（M1 起指向 Vite 构建产物 apps/interview-studio/dist）。
// React 渲染天然转义，XSS 断言改为「不得出现 dangerouslySetInnerHTML」；
// token/语音披露等行为断言分别在 p3-fixes [I4] 与 p4-review-fixes [I8]。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DIST = join(HERE, '..', '..', '..', 'apps', 'interview-studio', 'dist');

function requireDist(t) {
  if (!existsSync(join(DIST, 'index.html'))) {
    t.skip('前端未构建：npm --prefix apps/interview-studio install && npm run interview:studio:build');
    return null;
  }
  return readFileSync(join(DIST, 'index.html'), 'utf8');
}

/** index.html 引用到的本地 assets（script/link） */
function referencedAssets(html) {
  const out = [];
  for (const m of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) out.push(m[1]);
  return out;
}

test('[S3.5] 构建产物齐全（index + assets + worklet）', (t) => {
  const html = requireDist(t);
  if (!html) return;
  const assets = referencedAssets(html);
  assert.ok(assets.length >= 2, 'index 应引用 js + css');
  for (const a of assets) {
    assert.ok(existsSync(join(DIST, a)), `缺构建产物 ${a}`);
  }
  assert.ok(existsSync(join(DIST, 'worklet.js')), 'worklet.js 缺失（语音采集 M4 仍需）');
});

test('[S3.5] bundle 语法合法（node --check 全部引用产物）', (t) => {
  const html = requireDist(t);
  if (!html) return;
  for (const a of referencedAssets(html)) {
    if (a.endsWith('.js')) {
      execFileSync('node', ['--check', join(DIST, a)], { encoding: 'utf8' });
    }
  }
  // 动态 chunk（AppApi/source）也要合法
  for (const f of readdirSync(join(DIST, 'assets'))) {
    if (f.endsWith('.js')) execFileSync('node', ['--check', join(DIST, 'assets', f)], { encoding: 'utf8' });
  }
});

test('[S3.5] 无 CDN / 无外链资源（CSP self 语义）', (t) => {
  const html = requireDist(t);
  if (!html) return;
  const cdnRe = new RegExp('https?://(cdn|unpkg|jsdelivr|googleapis|cloudflare)');
  const files = [join(DIST, 'index.html'), ...readdirSync(join(DIST, 'assets')).map((f) => join(DIST, 'assets', f)), join(DIST, 'worklet.js')];
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    assert.ok(!cdnRe.test(text), `${f} 疑似 CDN 引用`);
    assert.ok(!/src="http/.test(text), `${f} 有外链 script`);
    assert.ok(!/href="http/.test(text), `${f} 有外链 css`);
  }
});

test('[S3.5] 源码不得使用 dangerouslySetInnerHTML（React 转义纪律；react-dom 运行时自带该串，不扫 dist）', () => {
  const SRC = join(DIST, '..', 'src');
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
  for (const f of walk(SRC)) {
    if (!/\.(tsx?|css)$/.test(f)) continue;
    const text = readFileSync(f, 'utf8');
    assert.ok(!text.includes('dangerouslySetInnerHTML'), `${f} 出现 dangerouslySetInnerHTML`);
  }
});

test('[S3.5] 无内联事件处理器（CSP script-src self）', (t) => {
  const html = requireDist(t);
  if (!html) return;
  assert.ok(!/on(click|load|change)=/.test(html), 'index.html 含内联事件');
});

test('[S3.5] 生产包不含演示数据源（fixture 隔离）', (t) => {
  const html = requireDist(t);
  if (!html) return;
  for (const f of readdirSync(join(DIST, 'assets'))) {
    const text = readFileSync(join(DIST, 'assets', f), 'utf8');
    for (const banned of ['演示时钟', '星桥', '澜山数据', '陈默', 'qaStress', 'Reset Demo']) {
      assert.ok(!text.includes(banned), `${f} 泄漏演示数据：${banned}`);
    }
  }
});

test('[P4.6] worklet.js 就绪：16k 重采样 + 无外链', (t) => {
  const html = requireDist(t);
  if (!html) return;
  const p = join(DIST, 'worklet.js');
  const text = readFileSync(p, 'utf8');
  assert.ok(text.includes('16000'), '重采样目标 16k');
  assert.ok(text.includes('registerProcessor'), 'AudioWorklet 注册');
  assert.ok(!/https?:\/\//.test(text.replace(/\/\/.*$/gm, '')), 'worklet 有外链');
});
