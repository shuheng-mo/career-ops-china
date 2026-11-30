// M3 集成验收：转录导入 → 三段复盘（segment/align/review 任务包回填）→ 新问题决策 →
// 角色纠正/对齐确认 → Pack 构建与冻结 + 全文阅读。隔离临时 root + 虚构 tracker 快照。
import { test, expect } from '@playwright/test';
import { spawn, execSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const PORT = 5194;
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

test.beforeAll(async () => {
  if (!existsSync(DIST)) execSync('npm run build', { cwd: join(REPO, 'apps', 'interview-studio'), stdio: 'inherit' });
  root = mkdtempSync(join(tmpdir(), 'iv-studio-m3-'));
  const ivRoot = join(root, 'interview-prep');
  for (const d of ['knowledge/blocks', 'knowledge/versions', 'sessions', 'reviews', 'packs', 'patches', 'drafts', 'imports', 'cache', 'eval-private']) {
    mkdirSync(join(ivRoot, d), { recursive: true });
  }
  const { writeBlock } = await import('../../../tools/interview/core/blocks.mjs');
  writeBlock(ivRoot, {
    schema_version: 1, block_id: 'atlas.evalq', revision: 1, kind: 'qa', project: 'atlas', status: 'active',
    tracks: ['ai-app'], rounds: [], questions: ['评测口径怎么定？'], anchors: ['命中率', '首位率'],
    fact_refs: [], claim_kind: 'knowledge', criticality: 'normal', pinned: false,
    source_refs: [{ artifact_id: 'm3-seed', locator: 'integration-m3' }],
  }, '## 30 秒版\n命中率与首位率分开报，不合成单一分数。');
  // 虚构 tracker md 快照（/api/applications 与 pack build 的 md 后端路径）
  mkdirSync(join(root, 'data'), { recursive: true });
  writeFileSync(join(root, 'data', 'applications.md'),
    '# Applications Tracker\n\n| # | Date | Company | Role | Score | Status | PDF | Report | Notes | track |\n|---|---|---|---|---|---|---|---|---|---|\n| 990001 | 2026-11-20 | 虚构科技 | AI 应用工程师 | 4.5/5 | Interview | ✅ |  | M3 集成 | ai-app |\n');
  serverUrl = await startServer(root);
});

test.afterAll(async () => {
  child?.kill('SIGKILL');
  if (root) rmSync(root, { recursive: true, force: true });
});

const SEGMENT_RESULT = JSON.stringify({ results: [
  { question_id: 'q001', utterance_refs: ['u001'], kind: 'question' },
  { question_id: 'q002', utterance_refs: ['u003'], kind: 'non_question' },
] });
const ALIGN_RESULT = JSON.stringify({ results: [
  { question_id: 'q001', status: 'matched', matched_block_ids: ['atlas.evalq'], evidence_refs: ['u001'], reasoning_summary: '精确匹配' },
] });
const REVIEW_RESULT = JSON.stringify([
  { question_id: 'q001', dimensions: {
    accuracy: { score: 3, reason: '口径正确', evidence_refs: ['u002'] },
    coverage: { score: 3, reason: '要点覆盖', evidence_refs: ['u002'] },
    relevance: { score: 4, reason: '切题', evidence_refs: ['u002'] },
    clarity: { score: 3, reason: '结构清晰', evidence_refs: ['u002'] },
    boundary_honesty: { score: 3, reason: '边界如实', evidence_refs: ['u002'] },
  }, fact_conflicts: [], practice_action: '补盲测一次', new_question: '评测集多久更新一次？' },
]);

test('M3-复盘全链：导入 → 切分 → 对齐 → 确认 → 评审 → 新问题决策', async ({ page }) => {
  await page.goto(serverUrl);
  await page.goto(`${ORIGIN}/replay`);
  await page.getByTestId('api-import-transcript').click();
  await page.getByTestId('import-text').fill('面试官：你们的评测口径怎么定？\n我：命中率与首位率分开报。\n面试官：好的，今天先这样。');
  await page.getByTestId('import-go').click();
  await page.waitForTimeout(600);
  await page.reload();

  // 选中真实场（导入后刷新列表）
  await page.locator('[data-testid="api-replay-list"] .row-card', { hasText: '真实面试' }).first().click();
  await expect(page.getByTestId('api-replay-detail')).toBeVisible();
  await expect(page.getByTestId('api-replay-detail')).toContainText('逐字稿');
  await expect(page.getByText('评测口径怎么定')).toBeVisible();

  // 角色纠正（raw 不变）
  await page.getByTestId('role-u001').selectOption('interviewer');
  await page.waitForTimeout(300);

  // 三段流水：任务包导出 → 结果回填
  await page.getByRole('button', { name: /导出① 切分问题/ }).click();
  await page.getByText('上次导出的任务包').click(); // 展开 details
  await expect(page.locator('pre').filter({ hasText: 'instructions' })).toBeVisible();
  void 0;
  await page.getByTestId('pipeline-result').fill(SEGMENT_RESULT);
  await page.getByRole('button', { name: /应用到① 切分问题/ }).click();
  await expect(page.getByText('✓ segment 已应用')).toBeVisible({ timeout: 8_000 });
  await expect(page.getByTestId('api-replay-detail')).toContainText('问题对齐');
  await expect(page.getByTestId('api-replay-detail')).toContainText('q001');

  await page.getByRole('button', { name: /导出② 对齐知识块/ }).click();
  await page.getByTestId('pipeline-result').fill(ALIGN_RESULT);
  await page.getByRole('button', { name: /应用到② 对齐知识块/ }).click();
  await expect(page.getByText('✓ align 已应用')).toBeVisible({ timeout: 8_000 });

  await page.getByTestId('confirm-q001').click();
  await page.waitForTimeout(400);

  await page.getByRole('button', { name: /导出③ 评审复盘/ }).click();
  await page.getByTestId('pipeline-result').fill(REVIEW_RESULT);
  await page.getByRole('button', { name: /应用到③ 评审复盘/ }).click();
  await expect(page.getByText('✓ review 已应用')).toBeVisible({ timeout: 8_000 });
  await page.reload();
  await page.locator('[data-testid="api-replay-list"] .row-card', { hasText: '真实面试' }).first().click();

  // 复盘摘要 + 新问题面板
  await expect(page.getByTestId('api-replay-detail')).toContainText('复盘摘要');
  await expect(page.getByTestId('api-nq-panel')).toContainText('评测集多久更新一次？');

  // NQ 收录为新块（立即可练习）
  const blocksBefore = await page.evaluate(() => 0); // 计数经 API 断言
  void blocksBefore;
  await page.getByRole('button', { name: '收录为新块' }).click();
  await page.locator('[data-testid="api-nq-panel"] textarea').fill('## 30 秒版\n按版本演进冻结回归集，更新需评审。');
  await page.getByRole('button', { name: '创建知识块' }).click();
  await page.waitForTimeout(800);
});

test('M3-NQ 收录与频率一致性（API 直查）', async ({ request }) => {
  const tok = serverUrl.match(/token=([0-9a-f]+)/)![1];
  const H = { 'X-Studio-Token': tok };
  const blocks = await (await request.get(`${ORIGIN}/api/blocks`, { headers: H })).json();
  expect(blocks.blocks.length).toBe(2); // 种子块 + NQ 收录块
  expect(blocks.blocks.some((b: { questions: string[] }) => b.questions[0] === '评测集多久更新一次？')).toBe(true);
  const stats = await (await request.get(`${ORIGIN}/api/stats`, { headers: H })).json();
  expect(stats.real_samples).toBe(1);
  const evalq = stats.blocks.find((b: { block_id: string }) => b.block_id === 'atlas.evalq');
  expect(evalq.frequency).toBe(1); // 确认对齐的真实场计入频率
});

test('M3-Pack：构建（tracker md 快照）→ 全文 → 冻结', async ({ page, request }) => {
  await page.goto(serverUrl);
  await page.goto(`${ORIGIN}/interviews`);
  await page.getByTestId('api-app-990001').click();
  await page.getByTestId('api-pack-build').click();
  const built = page.waitForResponse((r) => r.url().includes('/api/packs/build'));
  await page.getByTestId('pack-build-go').click();
  expect((await built).status(), '构建接口应成功').toBe(200);
  await page.reload();
  await page.getByTestId('api-app-990001').click();
  await expect(page.getByText(/pack-[a-f0-9]{12}/).first()).toBeVisible();

  // 全文阅读（markdown 渲染：考前一页 + 知识块正文）
  await page.getByRole('button', { name: /阅读全文/ }).click();
  await expect(page.getByTestId('pack-full')).toBeVisible();
  await expect(page.getByTestId('pack-full')).toContainText('考前一页');
  await expect(page.getByTestId('pack-full')).toContainText('命中率与首位率分开报');

  // 冻结（幂等，快照落盘）
  const tok = serverUrl.match(/token=([0-9a-f]+)/)![1];
  const H = { 'X-Studio-Token': tok };
  const packs = await (await request.get(`${ORIGIN}/api/packs`, { headers: H })).json();
  const packId = packs.packs[0].pack_id;
  const freezeBtn = page.getByTestId(`pack-freeze-${packId}`);
  if (await freezeBtn.count()) {
    await freezeBtn.click();
    await page.waitForTimeout(500);
  }
  const after = await (await request.get(`${ORIGIN}/api/packs`, { headers: H })).json();
  expect(after.packs[0].status).toBe('frozen');
});
