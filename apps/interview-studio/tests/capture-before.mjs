// Round 4.1 Typography 精修 — 修改前基线采集（Knowledge / Replay 双主题 + Practice 揭示态）
// 用法：node tests/capture-before.mjs   （需 dev server 已在 127.0.0.1:5183 运行）
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const BASE = 'http://127.0.0.1:5183';
mkdirSync('screenshots/typography-before', { recursive: true });

const browser = await chromium.launch();

async function fresh() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(BASE + '/');
  await page.evaluate(() => localStorage.clear());
  return { ctx, page };
}

async function setTheme(page, theme) {
  await page.getByRole('button', { name: '设置' }).click();
  await page.getByTestId(`theme-${theme}`).click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
}

for (const theme of ['dark', 'light']) {
  const { ctx, page } = await fresh();
  if (theme === 'light') await setTheme(page, theme);
  await page.goto(BASE + '/knowledge?block=q01');
  await page.waitForTimeout(450);
  await page.screenshot({ path: `screenshots/typography-before/knowledge-${theme}.png` });
  await page.goto(BASE + '/replay?session=S2&segment=2');
  await page.waitForTimeout(450);
  await page.screenshot({ path: `screenshots/typography-before/replay-${theme}.png` });
  console.log(`before: knowledge/replay ${theme}`);
  await ctx.close();
}

{
  const { ctx, page } = await fresh();
  await page.goto(BASE + '/practice?block=q01&mode=recall');
  await page.waitForTimeout(400);
  await page.getByTestId('answer-input').fill('评测集构建：先说数据来源与口径，再分执行/语义正确性，失败按四类分桶，最后明确实验边界与未验证项。');
  await page.getByTestId('submit-answer').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'screenshots/typography-before/practice-reveal.png' });
  console.log('before: practice-reveal');
  await ctx.close();
}

await browser.close();
console.log('done');
