// 冒烟：每页加载、控制台无错误、截图落地（正式验收在 journeys.spec.ts）
import { chromium } from '@playwright/test';

const BASE = 'http://127.0.0.1:5183';
const PAGES = ['/overview', '/knowledge', '/interviews', '/practice', '/replay'];

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

for (const p of PAGES) {
  await page.goto(BASE + p, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  const title = await page.title();
  console.log(p, '→', title, '| body len:', (await page.locator('#root').innerText()).length);
}
console.log('console errors:', errors.length ? errors : 'none');
await browser.close();
