// 生成 Knowledge / Replay 修改前后并排对照图（typography-before vs 修改后）
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const BASE = 'http://127.0.0.1:5183';
mkdirSync('screenshots/typography-compare', { recursive: true });
const PAIRS = [
  ['knowledge', 'dark'], ['knowledge', 'light'],
  ['replay', 'dark'], ['replay', 'light'],
  ['practice-reveal', 'dark'],
];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 460 } });
for (const [name, theme] of PAIRS) {
  const file = name.includes('practice') ? name : `${name}-${theme}`;
  const before = resolve(`screenshots/typography-before/${file}.png`);
  const after = resolve(`screenshots/${file}.png`);
  await page.setContent(`
    <body style="margin:0;background:#0d0b12;font-family:sans-serif">
      <div style="display:flex;gap:2px;align-items:flex-start">
        <div style="flex:1">
          <div style="color:#a9a0c4;font-size:13px;padding:4px 8px">BEFORE（v1.0 排版）· ${file}</div>
          <img src="file://${before}" style="width:100%;display:block">
        </div>
        <div style="flex:1">
          <div style="color:#a9a0c4;font-size:13px;padding:4px 8px">AFTER（typography v1.1）· ${file}</div>
          <img src="file://${after}" style="width:100%;display:block">
        </div>
      </div>
    </body>`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `screenshots/typography-compare/${file}.png`, fullPage: false });
  console.log('compare:', file);
}
await browser.close();
console.log('done');
