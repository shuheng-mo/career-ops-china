// M2 Practice 服务端状态机（SPEC §5.1）专项：队列出题、提交前提示=辅助、
// 重复评级替换、恢复视图、盲测事件脱敏、块 CAS 409、patch apply 重验。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createStudioServer } from '../server/server.mjs';
import { writeBlock } from '../core/blocks.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

function seedRoot(t) {
  execFileSync('node', [join(HERE, '..', 'cli.mjs'), 'init', '--root', t], { encoding: 'utf8' });
  const fm = (id, q) => ({
    schema_version: 1, block_id: id, revision: 1, kind: 'qa', status: 'active',
    tracks: ['ai-app'], rounds: [], questions: [q], anchors: ['锚点A'],
    fact_refs: [], claim_kind: 'knowledge', criticality: 'normal', pinned: false, source_refs: [],
  });
  writeBlock(t, fm('demo.p1', '问题一是什么？'), '## 30 秒版\n答案一。');
  writeBlock(t, fm('demo.p2', '问题二是什么？'), '## 30 秒版\n答案二。');
}

async function withApi(t, fn) {
  const srv = await createStudioServer(t, { port: 0, token: 'tok' });
  const port = srv.address().port;
  const F = async (p, { method = 'GET', body } = {}) => {
    const r = await fetch(`http://127.0.0.1:${port}${p}?token=tok`, {
      method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined,
    });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  try {
    await fn(F);
  } finally {
    srv.closeAllConnections();
    await new Promise((r) => srv.close(r));
  }
}

test('[M2] 队列出题：盲测 next 只有问题文本；read 模式直接带参考；完成后 queue_finished', async () => {
  const t = mkdtempSync(join(tmpdir(), 'ib-pstate-1-'));
  seedRoot(t);
  await withApi(t, async (F) => {
    const blind = await F('/api/practice/start', { method: 'POST', body: { mode: 'mock_blind', scope: 'all' } });
    assert.equal(blind.json.queue_total, 2);
    const sid = blind.json.session_id;
    const n1 = await F(`/api/practice/${sid}/next`, { method: 'POST' });
    assert.equal(n1.json.total, 2);
    assert.equal(n1.json.question_text, '问题一是什么？');
    assert.equal(n1.json.block, undefined, '盲测 next 响应不得含块');
    assert.equal(n1.json.anchors, undefined, '盲测 next 响应不得含锚点');
    const n2 = await F(`/api/practice/${sid}/next`, { method: 'POST' });
    assert.equal(n2.json.index, 2);
    const n3 = await F(`/api/practice/${sid}/next`, { method: 'POST' });
    assert.equal(n3.json.queue_finished, true);

    const read = await F('/api/practice/start', { method: 'POST', body: { mode: 'mock_assisted', scope: 'all' } });
    const rn = await F(`/api/practice/${read.json.session_id}/next`, { method: 'POST' });
    assert.ok(rn.json.block.body.includes('答案'), 'read 模式（辅助）直接带参考正文');
  });
  rmSync(t, { recursive: true, force: true });
});

test('[M2] 提交前提示 → 本题不可逆转辅助；提交后揭示不影响独立性；重复评级替换', async () => {
  const t = mkdtempSync(join(tmpdir(), 'ib-pstate-2-'));
  seedRoot(t);
  await withApi(t, async (F) => {
    const start = await F('/api/practice/start', { method: 'POST', body: { mode: 'mock_blind', scope: 'all' } });
    const sid = start.json.session_id;
    const n1 = await F(`/api/practice/${sid}/next`, { method: 'POST' });
    const at = n1.json.attempt_id;
    const hint = await F(`/api/practice/${sid}/hint`, { method: 'POST', body: { attempt_id: at } });
    assert.deepEqual(hint.json.anchors, ['锚点A'], '提示=锚点定位，不给正文');
    assert.equal(hint.json.body, undefined);
    await F(`/api/practice/${sid}/submit`, { method: 'POST', body: { attempt_id: at, answer: '我的回答' } });
    await F(`/api/practice/${sid}/reveal`, { method: 'POST', body: { attempt_id: at } });
    const rate = await F(`/api/practice/${sid}/rate`, { method: 'POST', body: { attempt_id: at, score: 2 } });
    assert.equal(rate.json.assisted, true, '提交前看过提示 → 服务端判辅助（不信前端自报）');
    // 重复评级 = 替换（新事件，stats 取最后）
    const rate2 = await F(`/api/practice/${sid}/rate`, { method: 'POST', body: { attempt_id: at, score: 4 } });
    assert.equal(rate2.json.assisted, true);
    const state = await F(`/api/practice/${sid}/state`);
    const a0 = state.json.attempts[0];
    assert.equal(a0.score, 4, 'state 反映替换后的评分');
    assert.equal(a0.assisted, true);
  });
  rmSync(t, { recursive: true, force: true });
});

test('[M2] 恢复视图：重启后 state 从事件重建（服务端无内存态依赖）', async () => {
  const t = mkdtempSync(join(tmpdir(), 'ib-pstate-3-'));
  seedRoot(t);
  let sid;
  await withApi(t, async (F) => {
    const start = await F('/api/practice/start', { method: 'POST', body: { mode: 'mock_blind', scope: 'all' } });
    sid = start.json.session_id;
    const n1 = await F(`/api/practice/${sid}/next`, { method: 'POST' });
    await F(`/api/practice/${sid}/submit`, { method: 'POST', body: { attempt_id: n1.json.attempt_id, answer: '答了一半' } });
  });
  // “重启”：全新 server 实例（practiceState 内存态已不存在）
  await withApi(t, async (F) => {
    const state = await F(`/api/practice/${sid}/state`);
    assert.equal(state.json.attempts.length, 1);
    assert.equal(state.json.attempts[0].submitted, true);
    assert.equal(state.json.attempts[0].score, null, '未评分');
    // 继续把这场答完：揭示 + 评分仍可用
    const at = state.json.attempts[0].attempt_id;
    const r = await F(`/api/practice/${sid}/rate`, { method: 'POST', body: { attempt_id: at, score: 3 } });
    assert.equal(r.json.assisted, false, '盲测且无提交前提示 → 独立');
  });
  rmSync(t, { recursive: true, force: true });
});

test('[M2] 盲测进行中的会话详情：question.detected 事件脱敏（不外泄 block）', async () => {
  const t = mkdtempSync(join(tmpdir(), 'ib-pstate-4-'));
  seedRoot(t);
  await withApi(t, async (F) => {
    const start = await F('/api/practice/start', { method: 'POST', body: { mode: 'mock_blind', scope: 'all' } });
    const sid = start.json.session_id;
    await F(`/api/practice/${sid}/next`, { method: 'POST' });
    const detail = await F(`/api/sessions/${sid}`);
    const qd = detail.json.events.filter((e) => e.type === 'question.detected');
    assert.ok(qd.length >= 1);
    for (const e of qd) {
      assert.equal(e.payload.block, undefined, '未收尾盲测场的事件不得含 block');
      assert.equal(e.payload.candidates, undefined);
    }
    // finish 后（本题已结束）不再脱敏——复盘需要完整轨迹
    await F(`/api/practice/${sid}/finish`, { method: 'POST' });
    const after = await F(`/api/sessions/${sid}`);
    const qd2 = after.json.events.filter((e) => e.type === 'question.detected');
    assert.equal(qd2[0].payload.block, 'demo.p1', '收尾后事件完整（复盘可回放）');
  });
  rmSync(t, { recursive: true, force: true });
});

test('[M2] 块编辑 CAS：expected_revision 过期 → 409；重载后保存成功 + 旧版快照可读', async () => {
  const t = mkdtempSync(join(tmpdir(), 'ib-pstate-5-'));
  seedRoot(t);
  await withApi(t, async (F) => {
    const b = await F('/api/blocks/demo.p1');
    const fm = b.json.frontMatter;
    // 基于过期 revision 保存 → 409（先偷偷改一次让 revision 前进）
    const other = await F('/api/blocks/demo.p1', { method: 'POST', body: { frontMatter: fm, body: '## 30 秒版\n别人先改了。' } });
    assert.equal(other.json.revision, 2);
    const stale = await F('/api/blocks/demo.p1', { method: 'POST', body: { frontMatter: fm, body: '## 30 秒版\n我基于旧版的内容。', expected_revision: 1 } });
    assert.equal(stale.status, 409);
    assert.equal(stale.json.code, 'REVISION_CONFLICT');
    // 基于最新版再保存 → 成功，且 rev1 快照存在
    const fresh = await F('/api/blocks/demo.p1');
    const okSave = await F('/api/blocks/demo.p1', { method: 'POST', body: { frontMatter: fresh.json.frontMatter, body: '## 30 秒版\n基于最新的修改。', expected_revision: 2 } });
    assert.equal(okSave.json.revision, 3);
    const versions = await F('/api/blocks/demo.p1/versions');
    assert.equal(versions.json.current_revision, 3);
    const rev1 = versions.json.versions.find((v) => v.revision === 1);
    assert.equal(rev1.has_snapshot, true, '旧正文快照落盘');
  });
  rmSync(t, { recursive: true, force: true });
});

test('[M2] patch apply 重验：批准后块被改 → apply 置 stale 拒写', async () => {
  const t = mkdtempSync(join(tmpdir(), 'ib-pstate-6-'));
  seedRoot(t);
  // 走 core 直接构造（Web 路由同路径）：propose（基于 rev1）→ 别人改块 → approve → apply 应 stale
  const { proposePatch, setPatchStatus, applyPatch, listPatches } = await import('../core/patches.mjs');
  const p = proposePatch(t, {
    type: 'block_edit',
    target_id: 'demo.p1',
    base_revision: 1,
    proposed_diff: { new_body: '## 30 秒版\npatch 的新内容。' },
    reason: 'M2 stale 窗口测试',
    source_refs: [],
  });
  writeBlock(t, { ...(await import('../core/blocks.mjs')).readBlockById(t, 'demo.p1').frontMatter }, '## 30 秒版\n块在批准后被人改了。');
  setPatchStatus(t, p.patch_id, 'approve', { reviewer: 'test' });
  assert.throws(() => applyPatch(t, p.patch_id), /stale/);
  const after = listPatches(t).find((x) => x.patch_id === p.patch_id);
  assert.equal(after.status, 'stale');
  const blk = (await import('../core/blocks.mjs')).readBlockById(t, 'demo.p1');
  assert.ok(blk.body.includes('被人改了'), 'stale patch 不得写入');
  rmSync(t, { recursive: true, force: true });
});
