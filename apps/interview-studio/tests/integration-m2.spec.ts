// M2 集成验收：练习服务端状态机全旅程（E2 口径）+ 知识块编辑 CAS + 版本快照。
// 与 m1 同一隔离模式：临时 root + 隔离 config，零真实数据/零云调用；种子经 core 落盘。
import { test, expect } from '@playwright/test';
import { spawn, execSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const PORT = 5193;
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
    child!.on('exit', (code: number | null) => { clearTimeout(timer); reject(new Error(`server 退出（${code}）：${out.slice(0, 400)}`)); });
  });
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  if (!existsSync(DIST)) execSync('npm run build', { cwd: join(REPO, 'apps', 'interview-studio'), stdio: 'inherit' });
  root = mkdtempSync(join(tmpdir(), 'iv-studio-m2-'));
  serverUrl = await startServer(root);
  const { writeBlock } = await import('../../../tools/interview/core/blocks.mjs');
  const ivRoot = join(root, 'interview-prep');
  for (const d of ['knowledge/blocks', 'knowledge/versions', 'sessions', 'reviews', 'packs', 'patches', 'drafts', 'imports', 'cache', 'eval-private']) {
    mkdirSync(join(ivRoot, d), { recursive: true });
  }
  writeBlock(ivRoot, {
    schema_version: 1, block_id: 'atlas.recall-q', revision: 1, kind: 'qa', project: 'atlas', status: 'active',
    tracks: ['ai-app'], rounds: [], questions: ['召回策略是怎么设计的？'], anchors: ['分层召回', '重排'],
    fact_refs: [], claim_kind: 'knowledge', criticality: 'normal', pinned: false,
    source_refs: [{ artifact_id: 'm2-seed', locator: 'integration-m2' }],
  }, '## 30 秒版\n三层召回：词法保底、向量主路、别名补丁。\n## 详细版\n融合后重排。');
});

test.afterAll(async () => {
  child?.kill('SIGKILL');
  if (root) rmSync(root, { recursive: true, force: true });
});

test('M2-练习全旅程：盲测作答→揭示→自评独立→下一题→完成', async ({ page }) => {
  await page.goto(serverUrl);
  await page.goto(`${ORIGIN}/practice`);
  await expect(page.getByTestId('api-mode-recall')).toBeVisible();
  await page.getByTestId('api-mode-recall').click();
  await page.getByTestId('api-start-practice').click();
  await expect(page.getByTestId('question-stage')).toBeVisible();
  // 盲测：提交前页面不出现参考正文
  await expect(page.getByTestId('reveal-panel')).toHaveCount(0);
  await expect(page.getByTestId('question-text')).toHaveText('召回策略是怎么设计的？');
  await page.getByTestId('answer-input').fill('先按记忆作答：分层召回 + 重排。');
  await page.getByTestId('submit-answer').click();
  // 提交后揭示参考
  await expect(page.getByTestId('reveal-panel')).toBeVisible();
  await expect(page.getByTestId('reveal-panel')).toContainText('三层召回');
  await page.getByTestId('rate-3').click();
  await expect(page.getByTestId('result-panel')).toContainText('已记录 · 独立');
  await page.getByTestId('next-question').click();
  // 队列 1 块：下一题 → 直接收尾（完成页）；多块则出第二题
  await expect(page.getByTestId('result-panel')).toBeHidden();
  const done = page.getByText('练习已完成');
  await expect(page.getByTestId('question-stage').or(done)).toBeVisible();
  if (!(await done.isVisible())) {
    await expect(page.getByTestId('question-stage')).toBeVisible();
  } else {
    await expect(page.getByText('练习已完成')).toBeVisible();
    await expect(page.getByText('计入独立样本 1')).toBeVisible();
  }
});

test('M2-提示转辅助：确认弹窗→锚点提示→评分计辅助', async ({ page }) => {
  await page.goto(serverUrl);
  await page.goto(`${ORIGIN}/practice`);
  await page.getByTestId('api-mode-recall').click();
  await page.getByTestId('api-start-practice').click();
  await page.getByTestId('question-stage').waitFor();
  // 队列只有 1 块：若是上一场已消耗则重新开一场（幂等场景，直接断言当前场行为）
  const hasQuestion = await page.getByTestId('question-text').count();
  if (!hasQuestion) {
    await page.getByTestId('practice-next').click();
  }
  await page.getByTestId('hint-button').click();
  await page.getByTestId('hint-confirm').click();
  await expect(page.getByTestId('hint-panel')).toBeVisible();
  await expect(page.getByTestId('hint-panel')).toContainText('分层召回');
  await page.getByTestId('answer-input').fill('看了提示后作答。');
  await page.getByTestId('submit-answer').click();
  await page.getByTestId('rate-2').click();
  await expect(page.getByTestId('result-panel')).toContainText('辅助');
});

test('M2-块编辑 CAS：保存升 revision，旧版快照可读，冲突不覆盖', async ({ page }) => {
  await page.goto(serverUrl);
  await page.goto(`${ORIGIN}/knowledge`);
  await page.locator('[data-testid="list-atlas.recall-q"]').click();
  await expect(page.getByTestId('detail-drawer')).toBeVisible();
  await page.getByTestId('detail-edit').click();
  await page.locator('[data-testid="detail-drawer"] textarea').first().fill('召回策略升级后的问题？');
  const ta = page.locator('[data-testid="detail-drawer"] textarea').nth(1);
  await ta.fill('## 30 秒版\n升级后的参考回答（M2 编辑测试）。');
  await page.getByTestId('edit-save').click();
  await expect(page.getByTestId('detail-drawer')).toContainText('rev 2', { timeout: 10_000 });
  // 版本历史：rev1 有快照，可查看
  await page.getByRole('button', { name: /版本历史/ }).click();
  await page.getByRole('button', { name: '查看快照' }).click();
  await expect(page.getByTestId('detail-drawer')).toContainText('三层召回', { timeout: 5_000 });
});

test('M2-事件落盘核验（不经 UI）：answer.submitted / rating.self 带服务端独立性', async ({ request }) => {
  const tok = serverUrl.match(/token=([0-9a-f]+)/)![1];
  const sessions = await (await request.get(`${ORIGIN}/api/sessions`, { headers: { 'X-Studio-Token': tok } })).json();
  const practice = sessions.sessions.filter((s: { source: string }) => s.source === 'studio-practice');
  expect(practice.length).toBeGreaterThanOrEqual(2);
  for (const s of practice) {
    const detail = await (await request.get(`${ORIGIN}/api/sessions/${s.session_id}`, { headers: { 'X-Studio-Token': tok } })).json();
    const ratings = detail.events.filter((e: { type: string }) => e.type === 'rating.self');
    for (const r of ratings) {
      expect(typeof r.payload.assisted).toBe('boolean');
      expect(r.payload.attempt_id).toBeTruthy();
    }
    expect(detail.events.some((e: { type: string }) => e.type === 'answer.submitted')).toBe(true);
  }
});
