// 布局 / 导航回归：真实 ID 长度下知识库列表不重叠、无轴分支抽屉占右栏；练习页（板 + 会话）可回工作台。
// 隔离模式同 m1/m2：临时 root + 隔离 config，虚构块，零真实数据/零云调用。
import { test, expect, type Locator } from '@playwright/test';
import { spawn, execSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const PORT = 5196;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const REPO = resolve(process.cwd(), '..', '..');
const CLI = join(REPO, 'tools', 'interview', 'cli.mjs');
const DIST = join(REPO, 'apps', 'interview-studio', 'dist');

let serverUrl = '';
let child: ReturnType<typeof spawn> | null = null;
let root = '';

const BLOCKS = [
  { id: 'demo.northwind.contribution-boundary', q: '在 Northwind 项目里你个人的具体贡献是什么（区别于团队整体产出）？边界怎么划？' },
  { id: 'demo.northwind.decision', q: 'Northwind 里你做过的最关键的技术决策是什么？当时的权衡是什么？' },
  { id: 'demo.intro.self', q: '请做一个 1 分钟自我介绍' },
];

async function startServer(rootDir: string) {
  const isolatedCfg = join(rootDir, 'no-profile.yml');
  child = spawn(process.execPath, [CLI, 'studio', '--root', join(rootDir, 'interview-prep'), '--port', String(PORT), '--config', isolatedCfg], {
    cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  return new Promise<string>((resolvePromise, reject) => {
    const timer = setTimeout(() => reject(new Error(`server 启动超时：${out}`)), 15_000);
    child!.stdout!.on('data', (d: Buffer) => {
      out += String(d);
      const m = out.match(/token=([0-9a-f]+)/);
      if (m) { clearTimeout(timer); resolvePromise(`${ORIGIN}/?token=${m[1]}`); }
    });
    child!.stderr!.on('data', (d: Buffer) => { out += String(d); });
    child!.on('exit', (code: number | null) => { clearTimeout(timer); reject(new Error(`server 退出（${code}）：${out.slice(0, 400)}`)); });
  });
}

async function box(l: Locator) {
  const b = await l.boundingBox();
  if (!b) throw new Error('元素无几何信息');
  return b;
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  if (!existsSync(DIST)) execSync('npm run build', { cwd: join(REPO, 'apps', 'interview-studio'), stdio: 'inherit' });
  root = mkdtempSync(join(tmpdir(), 'iv-studio-layout-'));
  serverUrl = await startServer(root);
  const { writeBlock } = await import('../../../tools/interview/core/blocks.mjs');
  const ivRoot = join(root, 'interview-prep');
  for (const d of ['knowledge/blocks', 'knowledge/versions', 'sessions', 'reviews', 'packs', 'patches', 'drafts', 'imports', 'cache', 'eval-private']) {
    mkdirSync(join(ivRoot, d), { recursive: true });
  }
  for (const b of BLOCKS) {
    writeBlock(ivRoot, {
      schema_version: 1, block_id: b.id, revision: 1, kind: 'qa', project: 'northwind', status: 'active',
      tracks: ['ai-app'], rounds: [], questions: [b.q], anchors: ['边界', '证据'],
      fact_refs: [], claim_kind: 'knowledge', criticality: 'normal', pinned: false,
      source_refs: [{ artifact_id: 'layout-seed', locator: 'integration-layout' }],
    }, '## 30 秒版\n虚构参考回答。\n## 详细版\n虚构详细版。');
  }
});

test.afterAll(async () => {
  child?.kill('SIGKILL');
  if (root) rmSync(root, { recursive: true, force: true });
});

test('L1 知识库无轴：长 ID 不压标题；抽屉在列表右侧且不掉出视口', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(serverUrl);
  await page.goto(`${ORIGIN}/knowledge`);
  const list = page.getByTestId('kb-list');
  await expect(list).toBeVisible();

  for (const b of BLOCKS) {
    const row = page.getByTestId(`list-${b.id}`);
    const idSpan = row.locator('span.mono').first();
    const title = row.locator(':scope > span').nth(1).locator('span').first();
    const [ib, tb] = [await box(idSpan), await box(title)];
    expect(ib.x + ib.width, `${b.id} 的 ID 列压到了标题上`).toBeLessThanOrEqual(tb.x + 0.5);
    // 盒子坐标不够：文字可以溢出盒子画到标题上。内容超宽时必须被裁剪（省略号）。
    const spill = await idSpan.evaluate((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'hidden');
    expect(spill, `${b.id} 的 ID 文字溢出到标题上`).toBe(false);
  }

  const titleXs: number[] = [];
  for (const b of BLOCKS) {
    const title = page.getByTestId(`list-${b.id}`).locator(':scope > span').nth(1);
    titleXs.push((await box(title)).x);
  }
  expect(Math.max(...titleXs) - Math.min(...titleXs), '各行标题起点应对齐').toBeLessThan(1);

  await page.getByTestId(`list-${BLOCKS[0].id}`).click();
  const drawer = page.getByTestId('detail-drawer');
  await expect(drawer).toBeVisible();
  const ref = page.getByTestId('reference-body');
  await expect(ref).toContainText('30 秒版');
  await expect(ref).not.toContainText('##');
  const [lb, db] = [await box(list), await box(drawer)];
  expect(db.x, '抽屉应在列表右侧').toBeGreaterThanOrEqual(lb.x + lb.width);
  expect(db.y, '抽屉不应排到列表下方').toBeLessThan(lb.y + 40);
  expect(db.y + 40).toBeLessThan(900);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('L2 练习板有「回工作台」；直接打开练习页仍按已存主题渲染', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('interview-studio-theme', 'light'));
  await page.goto(serverUrl);
  await page.goto(`${ORIGIN}/practice`);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByTestId('back-overview').click();
  await expect(page).toHaveURL(/\/overview$/);
});

test('L3 练习会话「回工作台」：有未提交作答先确认，确认后收尾并回工作台', async ({ page }) => {
  await page.goto(serverUrl);
  await page.goto(`${ORIGIN}/practice`);
  await page.getByTestId('api-mode-recall').click();
  await page.getByTestId('api-start-practice').click();
  await expect(page.getByTestId('question-stage')).toBeVisible();
  await page.getByTestId('answer-input').fill('写了一半');
  await page.getByTestId('session-back-overview').click();
  await expect(page.getByTestId('leave-confirm')).toBeVisible();
  await page.getByTestId('leave-confirm').click();
  await expect(page).toHaveURL(/\/overview$/);
});
