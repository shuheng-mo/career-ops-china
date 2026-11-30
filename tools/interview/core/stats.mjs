// 统计与优先级（spec §6.1）。核心纪律：
// - 只有「真实面试」（real_* / historical_import）进 frequency 分母；mock 全部排除
// - mastery 只数独立回答（mock_blind / real_*）；assisted 单列
// - 事实冲突块 mastery=null + needs_review，不被综合分抵消
// - 无样本显示 null，不用预测填补
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveRoot } from './storage.mjs';
import { listSessions, readQuestions, readEvents } from './sessions.mjs';
import { readBlocks } from './blocks.mjs';
import { RUBRIC_WEIGHTS } from '../review/rubric.mjs';

const REAL_MODES = ['real_record_only', 'real_reference_allowed', 'historical_import'];
const INDEPENDENT_MODES = ['real_record_only', 'real_reference_allowed', 'historical_import', 'mock_blind'];
const ASSISTED_MODES = ['mock_assisted', 'mock_anchor'];

function readReview(paths, sessionId) {
  const f = join(paths.reviewsDir, sessionId, 'review.json');
  if (!existsSync(f)) return null;
  return JSON.parse(readFileSync(f, 'utf8'));
}

function dimScore0to1(dims) {
  let num = 0;
  let den = 0;
  for (const [dim, info] of Object.entries(dims)) {
    const w = RUBRIC_WEIGHTS[dim];
    if (typeof info.score !== 'number') continue; // na/unknown 不计分母值但也不计 0
    num += info.score * w;
    den += 4 * w;
  }
  if (!den) return null;
  return num / den; // 0-1
}

function daysSince(iso) {
  return (Date.now() - new Date(iso).getTime()) / 86400000;
}

// review 落盘之后又发生角色纠正 / 对齐确认的场：review 结论已不可靠（SPEC §3.6）
// —— mastery 排除、标记待重新复盘；频率不受影响（读对齐现状而非 review）
function reviewStale(root, session, review) {
  if (!review) return false;
  const reviewedAt = new Date(review.reviewed_at).getTime();
  try {
    return readEvents(root, session.session_id).some((e) =>
      (e.type === 'segment.corrected' || e.type === 'alignment.confirmed')
      && new Date(e.at).getTime() > reviewedAt);
  } catch {
    return false;
  }
}

export function computeStats(root, { track, round, days } = {}) {
  const { paths } = resolveRoot(root);
  const blocks = readBlocks(root).filter((b) => !track || (b.frontMatter.tracks || []).includes(track));
  const cutoff = days ? Date.now() - days * 86400000 : null;
  const sessions = listSessions(root)
    .filter((s) => !round || s.round === round)
    .filter((s) => !cutoff || new Date(s.created_at).getTime() >= cutoff);
  const realSamples = [];

  for (const s of sessions) {
    if (!REAL_MODES.includes(s.mode)) continue;
    const questions = readQuestions(root, s.session_id);
    if (!questions.length) continue;
    // pending（角色/问题未确认）按题排除，不否定整场——有任一确认对齐即可入分母（规格 §6.1：pending 不进统计，非取消 session）
    if (questions.every((q) => !q.alignment || q.alignment.status === 'pending')) continue;
    const review = readReview(paths, s.session_id);
    if (!review) continue;
    realSamples.push({ session: s, questions, review });
  }

  const hitsByBlock = new Map(); // block_id -> Set(session_id)
  const indepScores = new Map(); // block_id -> [{score, at, session_id}]
  const assistedScores = new Map();
  const needsReviewBlocks = new Set();
  const staleReviews = []; // review 之后又发生角色/对齐纠正的场：mastery 排除、待重新复盘

  // 事实冲突仍以 review 为权威源（复盘判定的 needs_review）
  // 频率：以 questions.json 的确认对齐为权威现状（review.questions 可能滞后于确认后的修改）
  // 仅 status=matched 计 hit（ambiguous 待人工二选一，不算命中）；同场同块至多一次
  for (const { session, questions, review } of realSamples) {
    for (const q of review.questions) {
      if (q.block_id && q.needs_review) needsReviewBlocks.add(q.block_id);
    }
    const stale = reviewStale(root, session, review);
    if (stale) staleReviews.push(session.session_id);
    for (const q of questions) {
      if (q.alignment?.status !== 'matched') continue;
      for (const bid of q.alignment.matched_block_ids || []) {
        const hits = hitsByBlock.get(bid) || new Set();
        hits.add(session.session_id);
        hitsByBlock.set(bid, hits);
      }
    }
  }
  // mastery 池：independent（含 mock_blind）与 assisted，来自全部 session 的 review
  // review 之后发生角色/对齐纠正的场排除（不可靠，待重新复盘；不影响频率——频率读对齐现状）
  // 无 review 的练习 session：rating.self 事件作为掌握度样本（同 attempt 重复评级取最后一次）
  // 冲突块从所有场次收集（硬闸门不区分场次类型）
  const ratingSelfPool = (s, pool, ev) => {
    const arr = pool.get(ev.payload.block) || [];
    arr.push({ score: ev.payload.score / 4, at: ev.at, session_id: s.session_id });
    pool.set(ev.payload.block, arr);
  };
  for (const s of sessions) {
    const review = readReview(paths, s.session_id);
    if (!review) {
      // 练习 session（Practice 页产生）：从事件流取自评；按 attempt 去重取最后
      if (s.mode === 'mock_blind' || s.mode === 'mock_assisted' || s.mode === 'mock_anchor') {
        const lastByAttempt = new Map();
        for (const ev of readEvents(root, s.session_id)) {
          if (ev.type !== 'rating.self' || !ev.payload?.block) continue;
          lastByAttempt.set(ev.payload.attempt_id || ev.payload.question_ref || `seq-${ev.seq}`, ev);
        }
        for (const ev of lastByAttempt.values()) {
          // 独立性判定（SPEC §3.3 双重门槛）：服务端 assisted 标记优先；
          // 旧事件无该字段 → mode + 提交前提示回溯（mock_assisted/mock_anchor 提问即见正文，
          // 曾被误计独立；无法证明独立则不计独立）
          const independent = typeof ev.payload.assisted === 'boolean'
            ? !ev.payload.assisted
            : (s.mode === 'mock_blind' && !ev.payload.revealed);
          ratingSelfPool(s, independent ? indepScores : assistedScores, ev);
        }
      }
      continue;
    }
    if (reviewStale(root, s, review)) continue; // 纠正后未重新复盘：本场 mastery 不采
    for (const q of review.questions) {
      if (!q.block_id) continue;
      if (q.needs_review) needsReviewBlocks.add(q.block_id);
      if (q.needs_review) continue;
      const score = dimScore0to1(q.dimensions);
      if (score === null) continue;
      if (INDEPENDENT_MODES.includes(s.mode)) {
        const arr = indepScores.get(q.block_id) || [];
        arr.push({ score, at: review.reviewed_at, session_id: s.session_id });
        indepScores.set(q.block_id, arr);
      } else if (ASSISTED_MODES.includes(s.mode)) {
        const arr = assistedScores.get(q.block_id) || [];
        arr.push({ score, at: review.reviewed_at, session_id: s.session_id });
        assistedScores.set(q.block_id, arr);
      }
    }
  }

  const masteryOf = (pool) => {
    if (!pool || !pool.length) return null;
    const last5 = [...pool].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 5);
    return last5.reduce((s, x) => s + x.score, 0) / last5.length;
  };

  const outBlocks = blocks.map((b) => {
    const bid = b.block_id;
    const hits = hitsByBlock.get(bid);
    const hitCount = hits ? hits.size : 0;
    const eligible = realSamples.length;
    const frequency = eligible > 0 ? hitCount / eligible : null;
    const frequencyLowSample = eligible > 0 && eligible < 5;
    const conflict = needsReviewBlocks.has(bid);
    const fm = b.frontMatter;
    const masteryRaw = masteryOf(indepScores.get(bid));
    const mastery = conflict ? null : masteryRaw;
    const masterySamples = (indepScores.get(bid) || []).length;
    const masteryLowSample = masterySamples > 0 && masterySamples < 5;
    const forgetting = masteryRaw === null ? null
      : (() => {
        const pool = indepScores.get(bid) || [];
        if (!pool.length) return null;
        const last = Math.max(...pool.map((p) => new Date(p.at).getTime()));
        const d = (Date.now() - last) / 86400000;
        return Math.min(1, Math.max(0, (d - 7) / 23)); // 7 天后开始加权，30 天封顶
      })();
    const risk = fm.pinned ? 1 : (fm.criticality === 'high' ? 0.5 : 0);
    const parts = [];
    if (frequency !== null) parts.push([0.25, frequency]);
    if (mastery !== null) parts.push([0.35, 1 - mastery]);
    parts.push([0.10, risk]);
    if (forgetting !== null) parts.push([0.05, forgetting]);
    // relevance 在 P1 恒为 null（无 JD 关联数据），不进加权
    const wSum = parts.reduce((s, [w]) => s + w, 0);
    const priority = wSum > 0 ? parts.reduce((s, [w, v]) => s + w * v, 0) / wSum : null;
    // Web「最值得准备」用的临时公式（SPEC §3.1）：F × (1 − M)，与 CLI priority 并存不混称。
    // 任一轴未知 → null（不伪造 0）；冲突块本就 mastery=null。
    const preparationPriority = frequency !== null && masteryRaw !== null && !conflict
      ? frequency * (1 - masteryRaw)
      : null;
    return {
      block_id: bid,
      criticality: fm.criticality || 'normal',
      pinned: !!fm.pinned,
      hits: hitCount,
      frequency,
      frequency_low_sample: frequencyLowSample || undefined,
      mastery,
      mastery_assisted: masteryOf(assistedScores.get(bid)),
      mastery_samples: masterySamples,
      mastery_low_sample: masteryLowSample || undefined,
      needs_review: conflict || undefined,
      relevance: null,
      risk,
      forgetting,
      priority,
      preparation_priority: preparationPriority,
    };
  });

  outBlocks.sort((a, b) => (b.priority ?? -1) - (a.priority ?? -1));
  return {
    schema_version: 1,
    generated_at: new Date().toISOString(),
    filters: { track: track || null, round: round || null, days: days || null },
    real_samples: realSamples.length,
    stale_reviews: staleReviews.length ? staleReviews : undefined,
    note: realSamples.length === 0 ? '暂无真实面试样本：frequency/mastery 为 null，预测信号见 signals（不填补热度）' : null,
    blocks: outBlocks,
  };
}
