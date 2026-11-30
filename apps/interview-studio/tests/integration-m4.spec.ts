// M4 集成验收：语音练习离线全链（假麦克风 + mock ASR provider，零云调用零真实音频）。
// 披露确认 → 采集 → 实时转写 → 盲测不泄漏提示 → 停止收尾 → 会话落盘进 Replay。
import { test, expect } from '@playwright/test';
import { spawn, execSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const PORT = 5196;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const REPO = resolve(process.cwd(), '..', '..');
const CLI = join(REPO, 'tools', 'interview', 'cli.mjs');
const DIST = join(REPO, 'apps', 'interview-studio', 'dist');

test.use({
  launchOptions: {
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
  },
});

test.describe.configure({ mode: 'serial' });

let serverUrl = '';
let child: ReturnType<typeof spawn> | null = null;
let root = '';

test.beforeAll(async () => {
  if (!existsSync(DIST)) execSync('npm run build', { cwd: join(REPO, 'apps', 'interview-studio'), stdio: 'inherit' });
  root = mkdtempSync(join(tmpdir(), 'iv-studio-m4-'));
  const ivRoot = join(root, 'interview-prep');
  for (const d of ['knowledge/blocks', 'knowledge/versions', 'sessions', 'reviews', 'packs', 'patches', 'drafts', 'imports', 'cache', 'eval-private']) {
    mkdirSync(join(ivRoot, d), { recursive: true });
  }
  const { writeBlock } = await import('../../../tools/interview/core/blocks.mjs');
  writeBlock(ivRoot, {
    schema_version: 1, block_id: 'atlas.voice-q', revision: 1, kind: 'intro', project: 'atlas', status: 'active',
    tracks: ['ai-app'], rounds: [], questions: ['请先做一下自我介绍？'], anchors: ['自我介绍'],
    fact_refs: [], claim_kind: 'knowledge', criticality: 'normal', pinned: false,
    source_refs: [{ artifact_id: 'm4-seed', locator: 'integration-m4' }],
  }, '## 30 秒版\n数据到决策链路的 AI 应用工程师，评测与落地并重。');
  child = spawn(process.execPath, [CLI, 'studio', '--root', ivRoot, '--port', String(PORT), '--config', join(root, 'none.yml')], {
    cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'],
  });
  serverUrl = await new Promise<string>((resolvePromise, reject) => {
    let out = '';
    const timer = setTimeout(() => reject(new Error(`server 启动超时：${out}`)), 15_000);
    child!.stdout!.on('data', (d: Buffer) => {
      out += String(d);
      const m = out.match(/token=([0-9a-f]+)/);
      if (m) { clearTimeout(timer); resolvePromise(`${ORIGIN}/?token=${m[1]}`); }
    });
    child!.on('exit', (code: number | null) => { clearTimeout(timer); reject(new Error(`server 退出（${code}）`)); });
  });
});

test.afterAll(async () => {
  child?.kill('SIGKILL');
  if (root) rmSync(root, { recursive: true, force: true });
});

test('M4-语音练习：披露确认 → 采集 → 转写 → 盲测不泄漏 → 停止 → 会话进 Replay', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto(serverUrl);
  await page.goto(`${ORIGIN}/practice`);
  await page.getByTestId('voice-toggle').click();
  await expect(page.getByTestId('voice-panel')).toBeVisible();
  // 披露闸门：数据去向 + 费用 + 预算说明（SPEC §7）
  await page.getByTestId('voice-start').click();
  await expect(page.getByText('数据去向')).toBeVisible();
  await expect(page.getByText(/按量计费/)).toBeVisible();
  await page.getByTestId('voice-confirm').click();
  await expect(page.getByTestId('voice-live-panel')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('● 录制中')).toBeVisible();
  // mock provider：每 ~3s 音频吐一句脚本问题；等待首句转写
  await expect(page.getByText('🟢')).toBeVisible({ timeout: 30_000 });
  // 盲测（recall 模式）：提示面板只显示盲测占位，不出现块正文
  const hintVisible = await page.getByTestId('voice-hint').isVisible().catch(() => false);
  if (hintVisible) {
    await expect(page.getByTestId('voice-hint')).toContainText('盲测');
  }
  await page.getByTestId('voice-stop').click();
  await expect(page.getByTestId('voice-done')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/转写 \d+ 句|已丢弃/)).toBeVisible();

  // 会话落盘：studio-voice 场进 Replay 列表
  await page.getByRole('button', { name: '完成' }).click();
  await page.goto(`${ORIGIN}/replay`);
  await page.waitForTimeout(800);
  await expect(page.getByTestId('api-replay-list').locator('.row-card').first()).toBeVisible();
});
