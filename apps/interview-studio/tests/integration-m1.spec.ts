// M1 集成验收：真实 server（隔离临时 root + 隔离 config，零真实数据/零云调用）。
// 阶段一：空 root → 五页诚实空态、无演示数据痕迹、SPA 深链、主题持久化。
// 阶段二：core 直写虚构数据（块 + 真实复盘场 + 练习场）→ 矩阵/工作台/复盘真实渲染。
// 数据种子走 tools/interview core（与 CLI 同一写入路径），不经 UI 伪造。
import { test, expect } from '@playwright/test';
import { spawn, execSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const PORT = 5191;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const REPO = resolve(process.cwd(), '..', '..');
const CLI = join(REPO, 'tools', 'interview', 'cli.mjs');
const DIST = join(REPO, 'apps', 'interview-studio', 'dist');

let serverUrl = '';
let child: ReturnType<typeof spawn> | null = null;
let root = '';

async function startServer(rootDir: string) {
  // 隔离 config：不存在 → interview 模块禁用默认 → ASR mock、检索 lexical（不读真实 profile，
  // 不触碰 CAREER_OPS_ASR_API_KEY，杜绝测试中的真实云调用）
  const isolatedCfg = join(rootDir, 'no-profile.yml');
  child = spawn(process.execPath, [CLI, 'studio', '--root', join(rootDir, 'interview-prep'), '--port', String(PORT), '--config', isolatedCfg], {
    cwd: REPO,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  return new Promise<string>((resolvePromise, reject) => {
    const timer = setTimeout(() => reject(new Error(`server 启动超时；stdout：${out}`)), 15_000);
    child!.stdout!.on('data', (d: Buffer) => {
      out += String(d);
      const m = out.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=([0-9a-f]+)/);
      if (m) {
        clearTimeout(timer);
        resolvePromise(`http://127.0.0.1:${PORT}/?token=${m[1]}`);
      }
    });
    child!.stderr!.on('data', (d: Buffer) => { out += String(d); });
    child!.on('exit', (code: number | null) => {
      clearTimeout(timer);
      reject(new Error(`server 提前退出（${code}）：${out.slice(0, 500)}`));
    });
  });
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  if (!existsSync(DIST)) execSync('npm run build', { cwd: join(REPO, 'apps', 'interview-studio'), stdio: 'inherit' });
  root = mkdtempSync(join(tmpdir(), 'iv-studio-m1-'));
  serverUrl = await startServer(root); // 带 ?token= 的首访地址；后续导航一律用 ORIGIN
});

test.afterAll(async () => {
  child?.kill('SIGKILL');
  if (root) rmSync(root, { recursive: true, force: true });
});

// ---------------------------------------------------------------- 阶段一：空 root
test('M1-空库：五页诚实空态 + 无演示数据痕迹', async ({ page }) => {
  await page.goto(serverUrl); // 首访（种 cookie + sessionStorage）
  await expect(page.locator('.page-title')).toHaveText('工作台');
  // 冷启动指引（SPEC P0：无 CV 时给 CLI 建库指引）
  await expect(page.getByText('还没有知识块——先从简历冷启动')).toBeVisible();
  await expect(page.locator('[data-testid="api-coldstart-kb"]')).toBeVisible();
  // 生产模式不得出现任何演示痕迹
  expect(await page.locator('.demo-tag').count()).toBe(0);
  const bodyText = await page.locator('body').innerText();
  for (const banned of ['演示数据', '演示时钟', 'Reset Demo', '星桥', '澜山', '陈默', 'S1', 'qaStress']) {
    expect(bodyText, `生产包不应含演示痕迹：${banned}`).not.toContain(banned);
  }

  await page.goto(`${ORIGIN}/knowledge`);
  await expect(page.getByText('还没有知识块')).toBeVisible();
  await expect(page.locator('svg[data-testid="knowledge-map"]')).toHaveCount(0); // 无数据不画矩阵

  await page.goto(`${ORIGIN}/practice`);
  await expect(page.getByText('还没有可练习的块')).toBeVisible();

  await page.goto(`${ORIGIN}/replay`);
  await expect(page.getByText('还没有会话记录')).toBeVisible();

  await page.goto(`${ORIGIN}/interviews`);
  await expect(page.getByText('没有可展示的申请记录')).toBeVisible();
});

test('M1-SPA 深链 + 主题持久化（生产 server 路径）', async ({ page }) => {
  await page.goto(serverUrl); // 新 context：先种 token cookie
  await page.goto(`${ORIGIN}/knowledge?block=nope`);
  await expect(page.locator('.page-title')).toHaveText('知识库'); // 深链回落 index.html
  // 静态资源缺失仍 404（不 fallback）
  const tok = serverUrl.match(/token=([0-9a-f]+)/)![1];
  const res = await page.request.get(`${ORIGIN}/assets/no-such-file.js`, { headers: { 'X-Studio-Token': tok } });
  expect(res.status()).toBe(404); // 缺失静态资源不 SPA fallback

  await page.goto(`${ORIGIN}/`);
  await page.getByRole('button', { name: '设置' }).click();
  await page.getByTestId('theme-light').click();
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: '设置' }).click();
  await page.getByTestId('theme-dark').click();
  await page.keyboard.press('Escape');
});

// ---------------------------------------------------------------- 阶段二：core 落虚构数据
test('M1-种子：core 直写块 + 真实复盘场 + 练习场', async () => {
  const { writeBlock } = await import('../../../tools/interview/core/blocks.mjs');
  const { createSession, appendEvent, saveUtterances, saveQuestions } = await import('../../../tools/interview/core/sessions.mjs');
  const ivRoot = join(root, 'interview-prep');
  for (const d of ['knowledge/blocks', 'knowledge/versions', 'sessions', 'reviews', 'packs', 'patches', 'drafts', 'imports', 'cache', 'eval-private']) {
    mkdirSync(join(ivRoot, d), { recursive: true });
  }
  writeBlock(ivRoot, {
    schema_version: 1,
    block_id: 'atlas.evaluation-story',
    revision: 1,
    kind: 'qa',
    project: 'atlas',
    status: 'active',
    tracks: ['ai-app'],
    rounds: ['technical'],
    questions: ['评测集是怎么构建的？', '评测口径怎么定？'],
    anchors: ['分层抽样', '金标准', '回归集'],
    fact_refs: [],
    claim_kind: 'knowledge', // 通用知识题允许空 fact_refs（experience 需已确认事实背书）
    criticality: 'high',
    pinned: false,
    source_refs: [{ artifact_id: 'test-seed', locator: 'integration-m1' }],
  }, '## 30 秒版\n按场景分层抽样构建评测集，金标准双人标注仲裁，回归集冻结随版本演进。\n## 详细版\n口径按「命中率 + 首位率」分开报。\n## 技术边界\n未做自动化金标准。');

  // 真实复盘场（historical_import + questions matched + review.json——stats 频率口径的当前实现）
  const real = createSession(ivRoot, { mode: 'historical_import', source: 'integration-test', applicationNum: null, round: '一面 · 技术' });
  saveUtterances(ivRoot, real.session_id, [
    { id: 'u001', role: 'interviewer', speaker_id: null, start_ms: null, end_ms: null, raw_text: '你们的评测集是怎么构建的？', source_span: { line_start: 1, line_end: 1 } },
    { id: 'u002', role: 'candidate', speaker_id: null, start_ms: null, end_ms: null, raw_text: '按场景分层抽样，金标准双人标注。', source_span: { line_start: 2, line_end: 2 } },
  ]);
  saveQuestions(ivRoot, real.session_id, [
    { question_id: 'q001', utterance_refs: ['u001'], kind: 'question', text: '你们的评测集是怎么构建的？', alignment: { status: 'matched', matched_block_ids: ['atlas.evaluation-story'], evidence_refs: ['u001'] }, notes: null },
  ]);
  mkdirSync(join(ivRoot, 'reviews', real.session_id), { recursive: true });
  const dim = (score: number) => ({ score, reason: 'integration seed', evidence_refs: ['u002'] });
  writeFileSync(join(ivRoot, 'reviews', real.session_id, 'review.json'), JSON.stringify({
    schema_version: 1,
    session_id: real.session_id,
    application_num: null,
    round: '一面 · 技术',
    rubric_version: 'integration-m1',
    reviewed_at: new Date().toISOString(),
    questions: [{ question_id: 'q001', block_id: 'atlas.evaluation-story', needs_review: false, mastery_eligible: true, dimensions: { accuracy: dim(3), coverage: dim(3), relevance: dim(4), clarity: dim(3), boundary_honesty: dim(3) }, fact_conflicts: [], practice_action: null, new_question: null }],
    summary: { top_improvements: [], needs_review: [], new_questions: [] },
  }, null, 2));

  // 练习场（盲测独立样本 → mastery 0.75）
  const pr = createSession(ivRoot, { mode: 'mock_blind', source: 'studio-practice' });
  appendEvent(ivRoot, pr.session_id, { type: 'question.detected', payload: { question_ref: 'pq-test0001', blind: true } });
  appendEvent(ivRoot, pr.session_id, { type: 'rating.self', payload: { question_ref: 'pq-test0001', score: 3, revealed: false, block: 'atlas.evaluation-story' } });
  appendEvent(ivRoot, pr.session_id, { type: 'session.finished', payload: {} });
});

test('M1-真实渲染：矩阵节点 / 工作台优先级 / 复盘列表与详情', async ({ page }) => {
  await page.goto(serverUrl); // 新 context：先种 token cookie
  await page.goto(`${ORIGIN}/knowledge`);
  await expect(page.locator('.page-sub')).toContainText('1 块');
  // 矩阵：plotted（frequency=1/1, mastery=0.75 → 右上象限）+ 待评估条带为空
  await expect(page.locator('[data-testid="hit-atlas.evaluation-story"]')).toBeVisible();
  await page.locator('[data-testid="hit-atlas.evaluation-story"]').click();
  await expect(page.locator('[data-testid="detail-drawer"]')).toBeVisible();
  await expect(page.locator('[data-testid="detail-drawer"]')).toContainText('分层抽样');
  await expect(page.locator('[data-testid="detail-drawer"]')).toContainText('1/1');
  // mastery = mean(复盘 0.8, 盲测自评 0.75) = 0.775 → 78%（样本 2，独立）
  await expect(page.locator('[data-testid="detail-drawer"]')).toContainText('78%');

  await page.goto(`${ORIGIN}/overview`);
  await expect(page.locator('[data-testid="api-prep-atlas.evaluation-story"]')).toBeVisible();
  await expect(page.locator('[data-testid="api-prep-atlas.evaluation-story"]')).toContainText('高频 1/1');

  await page.goto(`${ORIGIN}/replay`);
  await expect(page.locator('[data-testid="api-replay-list"] .row-card')).toHaveCount(2);
  await page.locator('[data-testid="api-replay-list"] .row-card', { hasText: '真实面试' }).first().click();
  await expect(page.locator('[data-testid="api-replay-detail"]')).toBeVisible();
  // 复盘摘要 + 对齐状态（matched）来自真实落盘
  await expect(page.locator('[data-testid="api-replay-detail"]')).toContainText('matched');
});
