// 交付物采集：双主题×五页截图（1440×900）、1280×800 检查、关键状态截图、B/C/D/E 旅程连续录屏。
// 用法：node tests/capture.mjs   （需 dev server 已在 127.0.0.1:5183 运行）
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const BASE = 'http://127.0.0.1:5183';
const PAGES = [
  ['overview', '/overview'],
  ['knowledge', '/knowledge?block=q01'],
  ['interviews', '/interviews?application=337'],
  ['practice', '/practice'],
  ['replay', '/replay?session=S2&segment=2'],
];
mkdirSync('screenshots', { recursive: true });
mkdirSync('videos', { recursive: true });

const browser = await chromium.launch();

async function fresh(viewport) {
  const ctx = await browser.newContext({ viewport: viewport ?? { width: 1440, height: 900 } });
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

// ---------- 1) 双主题 × 五页（1440×900） ----------
for (const theme of ['dark', 'light']) {
  const { ctx, page } = await fresh();
  if (theme === 'light') await setTheme(page, theme);
  for (const [name, path] of PAGES) {
    await page.goto(BASE + path);
    await page.waitForTimeout(450);
    await page.screenshot({ path: `screenshots/${name}-${theme}.png` });
    console.log(`shot ${name}-${theme}`);
  }
  await ctx.close();
}

// ---------- 2) 1280×800（深色全页） ----------
{
  const { ctx, page } = await fresh({ width: 1280, height: 800 });
  for (const [name, path] of PAGES) {
    await page.goto(BASE + path);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `screenshots/${name}-1280.png` });
    console.log(`shot ${name}-1280`);
  }
  await ctx.close();
}

// ---------- 3) 关键状态 ----------
{
  // 冷启动（fresh 场景）
  const { ctx, page } = await fresh();
  await page.getByRole('button', { name: '设置' }).click();
  await page.getByTestId('scenario-fresh').click();
  await page.keyboard.press('Escape');
  await page.goto(BASE + '/overview');
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'screenshots/overview-coldstart.png' });
  await ctx.close();
}
{
  // Practice 揭示 / 评价
  const { ctx, page } = await fresh();
  await page.goto(BASE + '/practice?block=q01&mode=recall');
  await page.waitForTimeout(400);
  await page.getByTestId('answer-input').fill('评测集构建：先说数据来源与口径，再分执行/语义正确性，失败按四类分桶，最后明确实验边界与未验证项。');
  await page.getByTestId('submit-answer').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'screenshots/practice-reveal.png' });
  await page.getByTestId('anchor-0').click();
  await page.getByTestId('anchor-1').click();
  await page.getByTestId('rate-3').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'screenshots/practice-eval.png' });
  await ctx.close();
}
{
  // Pack 阅读 + 新问题浮层 + Evolution diff
  const { ctx, page } = await fresh();
  await page.goto(BASE + '/interviews?application=337&pack=1');
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'screenshots/interviews-pack.png' });
  await page.goto(BASE + '/replay?newq=1');
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'screenshots/replay-newq.png' });
  await page.keyboard.press('Escape');
  await page.goto(BASE + '/replay?session=S2&segment=2');
  await page.getByTestId('open-diff').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'screenshots/replay-diff.png' });
  await ctx.close();
}

// ---------- 4) B/C/D/E 旅程连续录屏 ----------
{
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    recordVideo: { dir: 'videos', size: { width: 1440, height: 900 } },
  });
  const page = await ctx.newPage();
  const vid = page.video();
  await page.goto(BASE + '/');
  await page.evaluate(() => localStorage.clear());
  const wait = (ms = 500) => page.waitForTimeout(ms);

  // B：工作台 → 面试空间 → Pack → 练习
  await page.goto(BASE + '/overview'); await wait(700);
  await page.getByTestId('hero-open-space').click(); await wait(700);
  await page.getByTestId('open-pack').click(); await wait(700);
  await page.getByTestId('packrow-q01').click(); await wait(600);
  await page.getByRole('button', { name: /练习这一块/ }).click(); await wait(600);

  // C：独立作答 → 揭示 → 自评 → 结束 → 知识库
  await page.getByTestId('answer-input').fill('评测集构建口径、失败归因四类分桶、实验边界与未验证能力如实说明。');
  await wait(400);
  await page.getByTestId('submit-answer').click(); await wait(700);
  await page.getByTestId('anchor-0').click(); await wait(250);
  await page.getByTestId('anchor-3').click(); await wait(250);
  await page.getByTestId('rate-3').click(); await wait(800);
  await page.getByTestId('finish-session').click(); await wait(700);
  await page.goto(BASE + '/knowledge?block=q01'); await wait(800);

  // D：复盘 → 14:11 → 完整 diff → 确认 v3
  await page.goto(BASE + '/replay?session=S2&segment=2'); await wait(800);
  await page.getByTestId('open-diff').click(); await wait(700);
  await page.getByTestId('diff-accept').click(); await wait(800);

  // E：新问题 收录 + 合并
  await page.goto(BASE + '/replay?newq=1'); await wait(600);
  await page.getByTestId('nq-create').click(); await wait(600);
  await page.getByTestId('nq-open-NQ-2').click(); await wait(500);
  await page.getByTestId('nq-merge-start').click(); await wait(400);
  await page.getByTestId('nq-merge-confirm').click(); await wait(800);
  await page.goto(BASE + '/knowledge'); await wait(900);

  await ctx.close(); // 关闭后视频落盘
  const src = await vid.path();
  const { renameSync } = await import('node:fs');
  renameSync(src, 'videos/journeys-BCDE.webm');
  console.log('video: videos/journeys-BCDE.webm');
}

await browser.close();
console.log('done');
