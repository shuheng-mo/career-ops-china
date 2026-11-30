import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeStats } from '../core/stats.mjs';
import { writeBlock } from '../core/blocks.mjs';
import { appendSignal } from '../core/signals.mjs';
import { createSession, saveQuestions, appendEvent } from '../core/sessions.mjs';
import { resolveRoot, atomicWriteJson } from '../core/storage.mjs';
import { mkdirSync } from 'node:fs';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, '..', 'cli.mjs');

function runCli(args) {
  try {
    return { code: 0, out: execFileSync('node', [CLI, ...args], { encoding: 'utf8' }) };
  } catch (e) {
    return { code: e.status, out: String(e.stdout || '') + String(e.stderr || '') };
  }
}

function blockFm(blockId, extra = {}) {
  return {
    schema_version: 1, block_id: blockId, revision: 1, kind: 'qa', status: 'active',
    tracks: ['ai-app'], rounds: [], questions: [`问题 ${blockId}？`], anchors: [],
    fact_refs: [], claim_kind: 'knowledge', criticality: 'normal', pinned: false,
    source_refs: [], ...extra,
  };
}

// 手工造一场 session：questions（对齐 matched）+ review.json
function craftSession(t, { mode, blockId, questionScore, questionId = 'q001', needsReview = false, utteranceRefs = ['u001'] }) {
  const s = createSession(t, { mode, source: 'craft' });
  saveQuestions(t, s.session_id, [{
    question_id: questionId,
    utterance_refs: utteranceRefs,
    kind: 'question',
    text: `问题 ${blockId}？`,
    alignment: { status: 'matched', matched_block_ids: [blockId], evidence_refs: utteranceRefs },
  }]);
  const dims = {};
  for (const d of ['accuracy', 'coverage', 'relevance', 'clarity', 'boundary_honesty']) {
    dims[d] = { score: typeof questionScore === 'number' ? questionScore : (d === 'accuracy' ? 1 : 3), reason: 'craft', evidence_refs: utteranceRefs };
  }
  const review = {
    schema_version: 1,
    session_id: s.session_id,
    application_num: null,
    round: null,
    rubric_version: 'rubric-v1-2026-11-24',
    reviewed_at: new Date().toISOString(),
    questions: [{
      question_id: questionId,
      block_id: blockId,
      needs_review: needsReview,
      mastery_eligible: !needsReview,
      dimensions: dims,
      fact_conflicts: needsReview ? [{ fact_ref: 'x', claimed: 'c', actual: 'a' }] : [],
      practice_action: null,
      new_question: null,
    }],
    summary: { top_improvements: [], needs_review: needsReview ? [questionId] : [], new_questions: [] },
  };
  const { paths } = resolveRoot(t);
  mkdirSync(join(paths.reviewsDir, s.session_id), { recursive: true });
  atomicWriteJson(join(paths.reviewsDir, s.session_id, 'review.json'), review);
  return s;
}

let _fs;
function require_fs() {
  return _fs ||= {};
}

test('只有 predicted 信号 → frequency/mastery 全 null + real_samples 0', () => {
  const t = mkdtempSync(join(tmpdir(), 'ib-stats-'));
  runCli(['init', '--root', t]);
  writeBlock(t, blockFm('demo.solo'), '正文');
  appendSignal(t, { kind: 'predicted', source_kind: 'manual', source_ref: 'x', intent_key: 'm.x' });
  const stats = computeStats(t, {});
  const solo = stats.blocks.find((b) => b.block_id === 'demo.solo');
  assert.equal(solo.frequency, null);
  assert.equal(solo.mastery, null);
  assert.equal(stats.real_samples, 0);
  assert.match(stats.note, /暂无真实面试样本/);
});

test('real session 命中 + mock_blind 打分：frequency=1/1（规格 §6.1），mastery≈0.75，assisted 分开', () => {
  const t = mkdtempSync(join(tmpdir(), 'ib-stats-2-'));
  runCli(['init', '--root', t]);
  writeBlock(t, blockFm('demo.a'), '正文');
  craftSession(t, { mode: 'historical_import', blockId: 'demo.a', questionScore: 3 }); // 真实命中（同为独立回答）
  craftSession(t, { mode: 'mock_blind', blockId: 'demo.a', questionScore: 3 });
  craftSession(t, { mode: 'mock_assisted', blockId: 'demo.a', questionScore: 4 });
  const stats = computeStats(t, {});
  const a = stats.blocks.find((b) => b.block_id === 'demo.a');
  assert.equal(stats.real_samples, 1);
  assert.equal(a.frequency, 1); // distinct_hit 1 / eligible 1
  assert.equal(a.frequency_low_sample, true);
  assert.ok(Math.abs(a.mastery - 0.75) < 0.01, `mastery=${a.mastery}`);
  assert.ok(Math.abs(a.mastery_assisted - 1) < 0.01, `assisted=${a.mastery_assisted}`);
});

test('同 session 同块两问只计 1 次 hit', () => {
  const t = mkdtempSync(join(tmpdir(), 'ib-stats-3-'));
  runCli(['init', '--root', t]);
  writeBlock(t, blockFm('demo.b'), '正文');
  const s = craftSession(t, { mode: 'historical_import', blockId: 'demo.b', questionScore: null });
  saveQuestions(t, s.session_id, [
    { question_id: 'q001', utterance_refs: ['u001'], kind: 'question', text: 'b 问一', alignment: { status: 'matched', matched_block_ids: ['demo.b'], evidence_refs: ['u001'] } },
    { question_id: 'q002', utterance_refs: ['u001'], kind: 'followup', text: 'b 追问', alignment: { status: 'matched', matched_block_ids: ['demo.b'], evidence_refs: ['u001'] } },
  ]);
  const stats = computeStats(t, {});
  const b = stats.blocks.find((x) => x.block_id === 'demo.b');
  assert.equal(b.hits, 1);
  assert.equal(b.frequency, 1);
});

test('事实冲突块 → mastery null + needs_review', () => {
  const t = mkdtempSync(join(tmpdir(), 'ib-stats-4-'));
  runCli(['init', '--root', t]);
  writeBlock(t, blockFm('demo.c'), '正文');
  craftSession(t, { mode: 'mock_blind', blockId: 'demo.c', questionScore: 4, needsReview: true });
  const stats = computeStats(t, {});
  const c = stats.blocks.find((x) => x.block_id === 'demo.c');
  assert.equal(c.mastery, null);
  assert.equal(c.needs_review, true);
});

test('重复 review（覆盖写）→ stats 数值不变', () => {
  const t = mkdtempSync(join(tmpdir(), 'ib-stats-5-'));
  runCli(['init', '--root', t]);
  writeBlock(t, blockFm('demo.d'), '正文');
  craftSession(t, { mode: 'historical_import', blockId: 'demo.d', questionScore: null });
  const s1 = computeStats(t, {});
  craftSession(t, { mode: 'historical_import', blockId: 'demo.d', questionScore: null });
  const s2 = computeStats(t, {});
  assert.equal(s2.real_samples, s1.real_samples + 1); // 新 session 算新样本
  const d1 = s1.blocks.find((b) => b.block_id === 'demo.d');
  const d2 = s2.blocks.find((b) => b.block_id === 'demo.d');
  assert.equal(d2.hits, d1.hits + 1); // 每个 session 命中一次
});

test('CLI stats --json 可运行', () => {
  const t = mkdtempSync(join(tmpdir(), 'ib-stats-6-'));
  runCli(['init', '--root', t]);
  const r = runCli(['stats', '--root', t, '--json']);
  assert.equal(r.code, 0, r.out);
  assert.equal(JSON.parse(r.out).real_samples, 0);
});

function require_fs_guard() {}

test('[fix] 部分 pending 不否定整场 session：有确认对齐即 eligible', async () => {
  const { createSession, saveQuestions } = await import('../core/sessions.mjs');
  const { resolveRoot, atomicWriteJson } = await import('../core/storage.mjs');
  const { mkdirSync } = await import('node:fs');
  const t = mkdtempSync(join(tmpdir(), 'ib-stats-pending-'));
  runCli(['init', '--root', t]);
  writeBlock(t, blockFm('demo.p'), '正文');
  const s = createSession(t, { mode: 'historical_import', source: 'craft' });
  saveQuestions(t, s.session_id, [
    { question_id: 'q001', utterance_refs: ['u001'], kind: 'question', text: '确认对齐的问题', alignment: { status: 'matched', matched_block_ids: ['demo.p'], evidence_refs: ['u001'] } },
    { question_id: 'q002', utterance_refs: ['u002'], kind: 'question', text: '角色存疑的问题', alignment: { status: 'pending', matched_block_ids: [], evidence_refs: [] } },
  ]);
  const { paths } = resolveRoot(t);
  mkdirSync(join(paths.reviewsDir, s.session_id), { recursive: true });
  atomicWriteJson(join(paths.reviewsDir, s.session_id, 'review.json'), {
    schema_version: 1, session_id: s.session_id, application_num: null, round: null,
    rubric_version: 'rubric-v1-2026-11-24', reviewed_at: new Date().toISOString(),
    questions: [{
      question_id: 'q001', block_id: 'demo.p', needs_review: false, mastery_eligible: true,
      dimensions: { accuracy: { score: 4, reason: 'r', evidence_refs: ['u001'] }, coverage: { score: 4, reason: 'r', evidence_refs: [] }, relevance: { score: 4, reason: 'r', evidence_refs: [] }, clarity: { score: 4, reason: 'r', evidence_refs: [] }, boundary_honesty: { score: 4, reason: 'r', evidence_refs: [] } },
      fact_conflicts: [], practice_action: null, new_question: null,
    }],
    summary: { top_improvements: [], needs_review: [], new_questions: [] },
  });
  const stats = computeStats(t, {});
  assert.equal(stats.real_samples, 1, '有确认对齐的 session 应计入');
  const p = stats.blocks.find((b) => b.block_id === 'demo.p');
  assert.equal(p.frequency, 1);
});


// ---------------- M2 口径修复回归（SPEC §3.1 / §3.3 / §3.6） ----------------

test('[M2] 提问即见正文的辅助练习（旧事件无 assisted 字段）不得计独立样本', () => {
  const t = mkdtempSync(join(tmpdir(), 'ib-stats-m2-assist-'));
  runCli(['init', '--root', t]);
  writeBlock(t, blockFm('demo.assist'), '正文');
  // 模拟旧链路：mock_assisted 场，rating.self 无 assisted 字段、revealed=false
  // （v0 服务端对 assisted 模式在 question 时即返回块正文——曾把这类评分算成独立）
  const s = createSession(t, { mode: 'mock_assisted', source: 'studio-practice' });
  appendEvent(t, s.session_id, { type: 'question.detected', payload: { question_ref: 'pq-a1', block: 'demo.assist' } });
  appendEvent(t, s.session_id, { type: 'rating.self', payload: { question_ref: 'pq-a1', score: 4, revealed: false, block: 'demo.assist' } });
  const stats = computeStats(t, {});
  const a = stats.blocks.find((b) => b.block_id === 'demo.assist');
  assert.equal(a.mastery, null, '无法证明独立 → 不计独立（不以 4 分满分呈现）');
  assert.ok(Math.abs((a.mastery_assisted ?? 0) - 1) < 0.01, '进辅助池');
});

test('[M2] rating.self 的服务端 assisted 标记优先；同 attempt 重复评级取最后一次', () => {
  const t = mkdtempSync(join(tmpdir(), 'ib-stats-m2-dedupe-'));
  runCli(['init', '--root', t]);
  writeBlock(t, blockFm('demo.dedupe'), '正文');
  const s = createSession(t, { mode: 'mock_blind', source: 'studio-practice' });
  appendEvent(t, s.session_id, { type: 'question.detected', payload: { attempt_id: 'at1', question_ref: 'pq-b1', blind: true } });
  appendEvent(t, s.session_id, { type: 'rating.self', payload: { attempt_id: 'at1', question_ref: 'pq-b1', score: 2, assisted: false, block: 'demo.dedupe' } });
  appendEvent(t, s.session_id, { type: 'rating.self', payload: { attempt_id: 'at1', question_ref: 'pq-b1', score: 4, assisted: false, block: 'demo.dedupe' } }); // 重新评级=替换
  const blindAssisted = createSession(t, { mode: 'mock_blind', source: 'studio-practice' });
  appendEvent(t, blindAssisted.session_id, { type: 'question.detected', payload: { attempt_id: 'at2', question_ref: 'pq-b2', blind: true } });
  appendEvent(t, blindAssisted.session_id, { type: 'rating.self', payload: { attempt_id: 'at2', question_ref: 'pq-b2', score: 3, assisted: true, block: 'demo.dedupe' } }); // 提交前看提示→辅助
  const stats = computeStats(t, {});
  const a = stats.blocks.find((b) => b.block_id === 'demo.dedupe');
  assert.equal(a.mastery_samples, 1, '同一 attempt 两次评级只算一个样本（取最后）');
  assert.ok(Math.abs((a.mastery ?? 0) - 1) < 0.01, 'mastery = 替换后的 4/4');
  assert.ok(Math.abs((a.mastery_assisted ?? 0) - 0.75) < 0.01, 'assisted 标记优先于 mode');
});

test('[M2] review 之后发生对齐确认/角色纠正 → mastery 排除 + stale_reviews 标记；频率仍计（读对齐现状）', () => {
  const t = mkdtempSync(join(tmpdir(), 'ib-stats-m2-stale-'));
  runCli(['init', '--root', t]);
  writeBlock(t, blockFm('demo.stale'), '正文');
  const s = craftSession(t, { mode: 'historical_import', blockId: 'demo.stale', questionScore: 4 });
  const before = computeStats(t, {});
  assert.ok(Math.abs((before.blocks.find((b) => b.block_id === 'demo.stale').mastery ?? 0) - 1) < 0.01);
  // review 之后又确认了一次对齐（例如人工把 ambiguous 改判 matched）
  appendEvent(t, s.session_id, { type: 'alignment.confirmed', payload: { question_id: 'q001', status: 'matched', matched_block_ids: ['demo.stale'] } });
  const after = computeStats(t, {});
  const a = after.blocks.find((b) => b.block_id === 'demo.stale');
  assert.equal(a.mastery, null, '纠正后未重新复盘：本场 mastery 不采（不伪造）');
  assert.equal(a.frequency, 1, '频率读 questions.json 对齐现状，不受 review 时序影响');
  assert.ok(after.stale_reviews?.includes(s.session_id), 'stale_reviews 应列出该场');
});

test('[M2] ambiguous 对齐不计命中（待人工二选一确认后转 matched 才计）', () => {
  const t = mkdtempSync(join(tmpdir(), 'ib-stats-m2-amb-'));
  runCli(['init', '--root', t]);
  writeBlock(t, blockFm('demo.amb1'), '正文');
  writeBlock(t, blockFm('demo.amb2'), '正文');
  const s = createSession(t, { mode: 'historical_import', source: 'craft' });
  saveQuestions(t, s.session_id, [{
    question_id: 'q001', utterance_refs: ['u001'], kind: 'question', text: '含糊问题',
    alignment: { status: 'ambiguous', matched_block_ids: ['demo.amb1', 'demo.amb2'], evidence_refs: ['u001'] },
  }]);
  const { paths } = resolveRoot(t);
  mkdirSync(join(paths.reviewsDir, s.session_id), { recursive: true });
  atomicWriteJson(join(paths.reviewsDir, s.session_id, 'review.json'), {
    schema_version: 1, session_id: s.session_id, application_num: null, round: null,
    rubric_version: 'rubric-v1-2026-11-24', reviewed_at: new Date().toISOString(),
    questions: [], summary: { top_improvements: [], needs_review: [], new_questions: [] },
  });
  const stats = computeStats(t, {});
  assert.equal(stats.real_samples, 1, 'ambiguous 场有 review 仍入分母（确认过对齐动作）');
  assert.equal(stats.blocks.find((b) => b.block_id === 'demo.amb1').frequency, 0);
  assert.equal(stats.blocks.find((b) => b.block_id === 'demo.amb2').frequency, 0);
});

test('[M2] mastery_low_sample 与 frequency_low_sample 分列（空心环=独立样本<5）', () => {
  const t = mkdtempSync(join(tmpdir(), 'ib-stats-m2-split-'));
  runCli(['init', '--root', t]);
  writeBlock(t, blockFm('demo.split'), '正文');
  craftSession(t, { mode: 'historical_import', blockId: 'demo.split', questionScore: 3 }); // 1 场 + 1 独立样本
  const stats = computeStats(t, {});
  const a = stats.blocks.find((b) => b.block_id === 'demo.split');
  assert.equal(a.frequency_low_sample, true, '场次 1 < 5');
  assert.equal(a.mastery_low_sample, true, '独立样本 1 < 5（矩阵空心环）');
  assert.equal(a.mastery_samples, 1);
});
