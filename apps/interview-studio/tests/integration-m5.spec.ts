// M5 集成验收：面试空间列表 UX —— status 筛选（多选/叠加/深链）、状态分色、编号醒目。
// M3 模式：隔离临时 root + 虚构 tracker 快照（多状态行）。
import { test, expect } from '@playwright/test';
import { spawn, execSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const PORT = 5197;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const REPO = resolve(process.cwd(), '..', '..');
const CLI = join(REPO, 'tools', 'interview', 'cli.mjs');
const DIST = join(REPO, 'apps', 'interview-studio', 'dist');

let serverUrl = '';
let child: ReturnType<typeof spawn> | null = null;
let root = '';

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
    child!.on('exit', (code: number | null) => { clearTimeout(timer); reject(new Error(`server 退出（${code}）`)); });
  });
}

test.describe.configure({ mode: 'serial' });

const SEED_ROWS = [
  ['990001', '2026-11-20', '虚构科技', 'AI 应用工程师', '4.5/5', 'Interview', 'ai-app'],
  ['990002', '2026-11-21', '南极招聘', '平台工程师', '4.0/5', 'Applied', 'ai-app'],
  ['990003', '2026-11-22', '北极公司', '数据工程师', '3.8/5', 'Contacted', 'ai-app'],
  ['990004', '2026-11-23', '西洲集团', '后端工程师', '3.5/5', 'Rejected', 'ai-app'],
] as const;

test.beforeAll(async () => {
  if (!existsSync(DIST)) execSync('npm run build', { cwd: join(REPO, 'apps', 'interview-studio'), stdio: 'inherit' });
  root = mkdtempSync(join(tmpdir(), 'iv-studio-m5-'));
  const ivRoot = join(root, 'interview-prep');
  for (const d of ['knowledge/blocks', 'knowledge/versions', 'sessions', 'reviews', 'packs', 'patches', 'drafts', 'imports', 'cache', 'eval-private']) {
    mkdirSync(join(ivRoot, d), { recursive: true });
  }
  mkdirSync(join(root, 'data'), { recursive: true });
  const mdLines = SEED_ROWS.map(([num, date, co, role, score, status, track]) =>
    `| ${num} | ${date} | ${co} | ${role} | ${score} | ${status} | ✅ |  | M5 集成 | ${track} |`).join('\n');
  writeFileSync(join(root, 'data', 'applications.md'),
    '# Applications Tracker\n\n| # | Date | Company | Role | Score | Status | PDF | Report | Notes | track |\n|---|---|---|---|---|---|---|---|---|---|\n'
    + mdLines + '\n');
  // 轮次 jsonl（非仓库工作区读旁路文件）——990001 一条待定笔试（voice/import 入口的挂靠点）
  writeFileSync(join(root, 'data', 'interviews.jsonl'),
    JSON.stringify({ num: 990001, company: '虚构科技', round: '笔试', date: '2026-12-18', format: '电话', result: '待定', feedback: '' }) + '\n');
  serverUrl = await startServer(root);
});

test.afterAll(async () => {
  child?.kill('SIGKILL');
  if (root) rmSync(root, { recursive: true, force: true });
});

async function openInterviews(page: import('@playwright/test').Page, query = '') {
  await page.goto(`${ORIGIN}/interviews${query}`);
  await page.waitForSelector('[data-testid="api-interviews-filter-button"]');
}

test('M5-1 四状态徽章分色：Interview 紫 / Applied 蓝 / Contacted 中性 / Rejected 琥珀', async ({ page }) => {
  await page.goto(serverUrl);
  await openInterviews(page);
  const expectClass = (num: string, cls: string) =>
    expect(page.locator(`[data-testid="api-app-${num}"] .chip`)).toHaveClass(new RegExp(`chip( ${cls})?$`));
  await expectClass('990001', 'chip-brand');
  await expectClass('990002', 'chip-info');
  await expectClass('990003', 'chip');
  await expectClass('990004', 'chip-warn');
});

test('M5-2 筛选多选并集 + 全部重置', async ({ page }) => {
  await page.goto(serverUrl);
  await openInterviews(page);
  const visibleNums = async () =>
    page.locator('[data-testid="api-interviews-list"] button[data-testid^="api-app-"]').evaluateAll(
      (els) => els.map((e) => e.getAttribute('data-testid')));

  expect(await visibleNums()).toHaveLength(4);
  await page.getByTestId('api-interviews-filter-button').click();
  await page.getByTestId('api-status-chip-Interview').click();
  expect(await visibleNums()).toEqual(['api-app-990001']);
  await page.getByTestId('api-status-chip-Applied').click();
  expect((await visibleNums()).sort()).toEqual(['api-app-990001', 'api-app-990002']);
  // 再点一次取消 → 只剩 Interview
  await page.getByTestId('api-status-chip-Applied').click();
  expect(await visibleNums()).toEqual(['api-app-990001']);
  // 全部重置
  await page.getByTestId('api-status-chip-全部').click();
  expect(await visibleNums()).toHaveLength(4);
});

test('M5-3 筛选与搜索叠加：Interview 筛选下搜索 990002 → 空态', async ({ page }) => {
  await page.goto(serverUrl);
  await openInterviews(page);
  await page.getByTestId('api-interviews-filter-button').click();
  await page.getByTestId('api-status-chip-Interview').click();
  await page.getByTestId('api-interviews-search').fill('990002');
  await expect(page.getByText('无匹配申请')).toBeVisible();
  await page.getByTestId('api-interviews-search').fill('990001');
  await expect(page.getByTestId('api-app-990001')).toBeVisible();
});

test('M5-4 编号醒目色 ≠ 日期灰字', async ({ page }) => {
  await page.goto(serverUrl);
  await openInterviews(page);
  const row = page.locator('[data-testid="api-app-990001"]');
  const numColor = await row.locator('span[style*="brand-accent"]').evaluate((el) => getComputedStyle(el).color);
  const dateColor = await row.locator('.t-caption').evaluate((el) => getComputedStyle(el).color);
  expect(numColor).not.toBe(dateColor);
  expect(numColor).not.toBe('rgb(0, 0, 0)');
});

test('M5-5 URL 深链 ?status=Interview,Applied 直开筛选态', async ({ page }) => {
  await page.goto(serverUrl);
  await openInterviews(page, '?status=Interview,Applied');
  const nums = await page.locator('[data-testid="api-interviews-list"] button[data-testid^="api-app-"]').evaluateAll(
    (els) => els.map((e) => e.getAttribute('data-testid')));
  expect(nums.sort()).toEqual(['api-app-990001', 'api-app-990002']);
  // 按钮计数徽标 + 面板行选中态（打开面板断言）
  await expect(page.getByTestId('api-interviews-filter-button')).toContainText('2');
  await page.getByTestId('api-interviews-filter-button').click();
  await expect(page.getByTestId('api-status-chip-Interview').locator('span').first()).toHaveCSS('background-color', /rgb\(124, 58, 237|rgb\(109, 40, 217/);
});

// ---------------------------------------------------------------- 对比度（chip-info 新语义色，两主题 ≥ 4.5）
function wcagRatio(fg: string, bg: string): number {
  const lum = (rgb: string) => {
    const m = rgb.match(/\d+/g)!.map(Number);
    const lin = [m[0], m[1], m[2]].map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  };
  const l1 = lum(fg), l2 = lum(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

for (const theme of ['dark', 'light'] as const) {
  test(`M5-6 ${theme} 主题 chip-info 文字对比度 ≥ 4.5:1`, async ({ page }) => {
    await page.goto(serverUrl);
    await openInterviews(page);
    await page.evaluate((t) => localStorage.setItem('interview-studio-theme', t), theme);
    await page.reload();
    await page.waitForSelector('[data-testid="api-interviews-filter-button"]');
    // chip-info 的文字色/底色来自 CSS 变量——直接在列表徽章上取（Applied 行 chip-info）
    const rowChip = page.locator('[data-testid="api-app-990002"] .chip');
    const { fg, bg } = await rowChip.evaluate((el) => ({
      fg: getComputedStyle(el).color,
      bg: getComputedStyle(el).backgroundColor,
    }));
    const ratio = wcagRatio(fg, bg);
    expect(ratio, `chip-info ${theme} fg=${fg} bg=${bg}`).toBeGreaterThan(4.5);
  });
}

// ---------------------------------------------------------------- 轮次转录入口 + 会话关联（C3）
test('M5-7 轮次行转录入口：实时转录跳 /voice 带参；导入弹窗预填绑定只读', async ({ page }) => {
  await page.goto(serverUrl);
  await page.goto(`${ORIGIN}/interviews?application=990001`);
  await page.waitForSelector('[data-testid="api-interviews-detail"]');

  // 实时转录 → /voice?application=990001&round=笔试 → 绑定条可见
  await page.getByTestId('api-round-voice-笔试').click();
  await page.waitForSelector('[data-testid="voice-binding"]');
  await expect(page.getByTestId('voice-binding')).toContainText('#990001');
  await expect(page.getByTestId('voice-binding')).toContainText('虚构科技');
  await expect(page.getByTestId('voice-binding')).toContainText('笔试');

  // 导入转录 → modal 预填只读
  await page.goto(`${ORIGIN}/interviews?application=990001`);
  await page.waitForSelector('[data-testid="api-interviews-detail"]');
  await page.getByTestId('api-round-import-笔试').click();
  await expect(page.getByTestId('import-prefill')).toContainText('#990001');
  await expect(page.getByTestId('import-app')).toHaveValue('990001');
  await expect(page.getByTestId('import-app')).toHaveAttribute('readonly', '');
  await expect(page.locator('select').first()).toBeDisabled();
  await page.getByRole('button', { name: '取消' }).click();
});

test('M5-8 导入转录绑定轮次 → 会话出现在轮次下并跳 Replay', async ({ page }) => {
  await page.goto(serverUrl);
  await page.goto(`${ORIGIN}/interviews?application=990001`);
  await page.waitForSelector('[data-testid="api-interviews-detail"]');
  await page.getByTestId('api-round-import-笔试').click();
  await page.getByTestId('import-text').fill('面试官：请介绍你的检索架构。\n我：BM25 加向量混合，再过 cross-encoder 重排。\n面试官：权限怎么控？\n我：生成前过滤加 SELECT-only。');
  await page.getByTestId('import-go').click();
  await page.waitForTimeout(1200); // onDone → refresh
  await page.waitForSelector('[data-testid="api-round-session-笔试"]');
  await expect(page.getByTestId('api-round-session-笔试')).toContainText('导入');
  // 点击 → Replay 详情
  await page.getByTestId('api-round-session-笔试').click();
  await page.waitForSelector('[data-testid="api-replay-detail"]');
  await expect(page.getByTestId('api-replay-detail')).toContainText('检索架构');
});
