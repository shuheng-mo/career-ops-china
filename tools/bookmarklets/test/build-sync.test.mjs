// install.html freshness: every bookmarklet's built artifact must appear in the committed page.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { encodeBookmarklet, BOOKMARKLET_DIR, REPO_ROOT } from './helpers.mjs';

test('install.html 与书签源码保持同步', () => {
  const html = fs.readFileSync(path.join(REPO_ROOT, 'tools', 'install.html'), 'utf8');
  const files = fs.readdirSync(BOOKMARKLET_DIR).filter((f) => f.endsWith('.js')).sort();
  assert.ok(files.length >= 6, `至少 6 个书签，实际 ${files.length}`);
  for (const f of files) {
    const encoded = encodeBookmarklet(fs.readFileSync(path.join(BOOKMARKLET_DIR, f), 'utf8'));
    assert.ok(html.includes(encoded), `${f} 的构建产物未出现在 install.html —— 跑 npm run build-bookmarklets`);
  }
});
