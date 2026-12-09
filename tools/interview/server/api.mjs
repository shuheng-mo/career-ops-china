// Studio JSON API（P3 Task 2-4）：薄封装 core 层。安全边界：
// - 路径类 id（session/pack/block_id）先经 core 校验（uuid/12hex/slug），非法 → 400
// - 盲测未揭示前不返回任何块内容/候选文本（spec §8）
// - 写操作全部走 core 的校验+原子写，server 不直接碰文件
import http from 'node:http';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { resolveRoot } from '../core/storage.mjs';
import { loadYamlSafe } from '../core/yaml.mjs';
import { ValidationError } from '../core/validation.mjs';
import { readBlocks, readBlockById, writeBlock, readManifest, RevisionConflictError } from '../core/blocks.mjs';
import { buildIndex, search } from '../retrieval/bm25.mjs';
import { decide, autoThresholdFor } from '../retrieval/rank.mjs';
import { runSearch, getRetriever } from './retrieval-service.mjs';
import { listPatches, proposePatch, setPatchStatus, applyPatch } from '../core/patches.mjs';

import { computeStats } from '../core/stats.mjs';
import { loadBootstrap, listSeeds, bootstrapFromCv, saveSeed } from '../core/bootstrap.mjs';
import { createSession, getSession, listSessions, readUtterances, readQuestions, saveQuestions, saveUtterances, appendEvent, readEvents, sessionHasContent, deleteSession } from '../core/sessions.mjs';
import { readPack } from '../packs/render.mjs';
import { freezePack } from '../packs/render.mjs';
import { compilePack } from '../packs/compile.mjs';
import { gatherContext } from '../packs/context.mjs';
import { normalizeTranscript } from '../review/normalize.mjs';
import { segmentExport, segmentApply } from '../review/segment.mjs';
import { alignExport, alignApply } from '../review/align.mjs';
import { reviewPrepare, reviewApply } from '../review/rubric.mjs';
import { findSessionByImport } from '../core/sessions.mjs';

const BLIND_MODES = ['mock_blind'];
const ANCHOR_MODES = ['mock_anchor'];
const PRACTICE_MODES = ['mock_assisted', 'mock_anchor', 'mock_blind', 'real_record_only'];

const MODE_LABEL = { mock_assisted: '完整提词', mock_anchor: '锚点', mock_blind: '盲测', real_record_only: '仅记录' };

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

// 工作区旁的 tracker md 快照（bitable 后端下是 tracker:export 产物）；缺失 → []
function readTrackerSnapshot(root) {
  const apps = [];
  let md;
  try { md = readFileSync(join(resolveRoot(root).root, '..', 'data', 'applications.md'), 'utf8'); } catch { return apps; }
  for (const line of md.split('\n')) {
    const mrow = line.match(/^\|\s*(\d+)\s*\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|/);
    if (!mrow) continue;
    const cell = (s) => s.trim();
    apps.push({
      num: Number(mrow[1]), date: cell(mrow[2]), company: cell(mrow[3]), role: cell(mrow[4]),
      score: cell(mrow[5]), status: cell(mrow[6]), pdf: cell(mrow[7]), report: cell(mrow[8]),
      notes: cell(mrow[9]), track: cell(mrow[10]) || null,
    });
  }
  return apps;
}

// 仓库 profile 的 tracker 后端只属于仓库自己的 interview-prep/；其他工作区（测试临时 root 等）不得触达真实 tracker
function isRepoWorkspace(root) {
  return resolve(resolveRoot(root).root, '..') === REPO_ROOT;
}

// 公司名从 tracker md 快照取（bitable 后端也有此快照）；读不到不阻塞，标题降级为 #num
function trackerCompanyOf(root) {
  const cache = {};
  try {
    const md = readFileSync(join(root, '..', 'data', 'applications.md'), 'utf8');
    for (const line of md.split('\n')) {
      const m = line.match(/^\|\s*(\d+)\s*\|[^|]*\|([^|]+)\|/);
      if (m) cache[Number(m[1])] = m[2].trim();
    }
  } catch { /* 快照缺失不阻塞 */ }
  return (num) => cache[num] || null;
}

function sessionTitle(s, companyOf) {
  if (s.retrospective || s.source === 'historical_import') {
    const app = s.application_num
      ? `#${s.application_num}` + (companyOf(s.application_num) ? ` ${companyOf(s.application_num)}` : '')
      : '';
    return `真实面试${app ? ' · ' + app : ''}${s.round ? ' · ' + s.round : ''}`;
  }
  const channel = s.source === 'studio-voice' ? '语音' : '文字';
  if (s.mode === 'real_record_only') return `真实面试记录（${channel}）`;
  return `${channel}练习 · ${MODE_LABEL[s.mode] || s.mode}`;
}

// Practice attempt 状态推导：从持久化事件重建（服务端权威；重启/刷新不丢）
const attemptKeyOf = (ev) => (ev.payload && (ev.payload.attempt_id || ev.payload.question_ref)) || null;
function attemptStateOf(events, key) {
  const q = events.find((e) => e.type === 'question.detected' && attemptKeyOf(e) === key) || null;
  if (!q) return null;
  return {
    q,
    submitted: events.find((e) => e.type === 'answer.submitted' && attemptKeyOf(e) === key) || null,
    hinted: events.find((e) => e.type === 'hint.requested' && attemptKeyOf(e) === key) || null,
    revealed: events.find((e) => e.type === 'hint.revealed' && attemptKeyOf(e) === key) || null,
    rating: events.filter((e) => e.type === 'rating.self' && attemptKeyOf(e) === key).at(-1) || null,
  };
}

function json(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
  return true;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 1_000_000) {
        reject(new ValidationError('请求体超过 1MB 限制'));
        req.destroy();
        return;
      }
      data += chunk;
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

async function readJsonBody(req) {
  return JSON.parse(await readBody(req));
}

export function registerCoreApi(root) {
  return async ({ req, res, url }) => {
    const path = url.pathname;
    const m = req.method;

    try {
      // ---------- 知识库 ----------
      if (path === '/api/blocks' && m === 'GET') {
        const blocks = readBlocks(root, { all: true }).map((b) => ({
          block_id: b.block_id, revision: b.frontMatter.revision, kind: b.frontMatter.kind,
          status: b.frontMatter.status, tracks: b.frontMatter.tracks,
          criticality: b.frontMatter.criticality, questions: b.frontMatter.questions,
          anchors: b.frontMatter.anchors, body: b.body,
        }));
        return json(res, 200, { ok: true, blocks });
      }
      let mm = path.match(/^\/api\/blocks\/([^/]+)$/);
      if (mm && m === 'GET') {
        const blk = readBlockById(root, decodeURIComponent(mm[1]));
        if (!blk) return json(res, 404, { ok: false, message: '块不存在' });
        return json(res, 200, { ok: true, ...blk });
      }
      if (mm && m === 'POST') {
        const payload = await readJsonBody(req);
        const { frontMatter, body, expected_revision } = payload;
        if (!frontMatter || typeof body !== 'string') return json(res, 400, { ok: false, message: '需要 {frontMatter, body}' });
        frontMatter.block_id = decodeURIComponent(mm[1]);
        try {
          const { revision } = writeBlock(root, frontMatter, body, {
            expectedRevision: expected_revision === undefined ? undefined : Number(expected_revision),
          });
          return json(res, 200, { ok: true, revision });
        } catch (e) {
          if (e instanceof RevisionConflictError) {
            return json(res, 409, { ok: false, code: 'REVISION_CONFLICT', message: e.message, current_revision: e.actual });
          }
          throw e;
        }
      }

      // ---------- 检索 ----------
      if (path === '/api/search' && m === 'GET') {
        const q = url.searchParams.get('q') || '';
        if (!q.trim()) return json(res, 400, { ok: false, message: '缺少 q' });
        const { results, threshold, mode: retrievalMode } = await runSearch(root, q, { topK: 5 });
        const decision = decide(q, results, { autoThreshold: threshold, mode: retrievalMode });
        let block = null;
        if (decision === 'hit') {
          const blk = readBlockById(root, results[0].blockId);
          block = blk ? { block_id: blk.block_id, frontMatter: blk.frontMatter, body: blk.body } : null;
        }
        return json(res, 200, {
          ok: true, decision,
          results: results.map((r) => ({ blockId: r.blockId, score: r.score })),
          block, // 仅 decision=hit 时非空；candidates 不带正文
        });
      }

      // ---------- 统计 / bootstrap / 种子 ----------
      if (path === '/api/stats' && m === 'GET') {
        const track = url.searchParams.get('track') || undefined;
        const round = url.searchParams.get('round') || undefined;
        const days = url.searchParams.get('days');
        return json(res, 200, { ok: true, ...computeStats(root, { track, round, days: days ? Number(days) : undefined }) });
      }
      if (path === '/api/bootstrap' && m === 'GET') {
        const st = loadBootstrap(root);
        const seeds = listSeeds(root);
        // 候选人名（知识库树的根节点）：profile.yml 顶层 name，读不到用中性词
        let candidateName = null;
        try {
          const profPath = join(root, '..', 'config', 'profile.yml');
          candidateName = loadYamlSafe(readFileSync(profPath, 'utf8')).name || null;
        } catch { /* name 缺失不阻塞 */ }
        return json(res, 200, { ok: true, ...st, candidateName, seeds: seeds.map((s) => ({ seed_id: s.seed_id, intent_key: s.intent_key, question: s.question, status: s.status, missing_fields: s.missing_fields })) });
      }
      if (path === '/api/seeds' && m === 'GET') {
        return json(res, 200, { ok: true, seeds: listSeeds(root) });
      }
      if (path === '/api/bootstrap/from-cv' && m === 'POST') {
        const body = await readJsonBody(req);
        const cvText = String(body.cv_text || '');
        if (cvText.trim().length < 20) return json(res, 400, { ok: false, message: 'cv_text 过短（需 ≥20 字符的简历文本）' });
        const r = bootstrapFromCv(root, cvText, { trackIds: Array.isArray(body.tracks) && body.tracks.length ? body.tracks : undefined });
        return json(res, 200, { ok: true, ...r });
      }
      if (path === '/api/knowledge/manual-block' && m === 'POST') {
        // M2 Web 冷启动：候选人手写答案直接成块（不经 LLM 草稿；claim_kind=knowledge 不触发事实闸门）
        const body = await readJsonBody(req);
        const question = String(body.question || '').trim();
        const markdown = String(body.markdown || '').trim();
        if (!question || !markdown) return json(res, 400, { ok: false, message: '需要 {question, markdown}' });
        const slugBase = question.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
        const suffix = randomUUID().slice(0, 6);
        const blockId = `web.${(slugBase || 'block')}-${suffix}`;
        const { writeBlock } = await import('../core/blocks.mjs');
        const { revision } = writeBlock(root, {
          schema_version: 1, block_id: blockId, revision: 1, kind: 'qa',
          status: 'active', tracks: Array.isArray(body.tracks) && body.tracks.length ? body.tracks : ['ai-app'],
          rounds: [], questions: [question], anchors: Array.isArray(body.anchors) ? body.anchors : [],
          fact_refs: [], claim_kind: 'knowledge', criticality: 'normal', pinned: false,
          source_refs: [{ artifact_id: String(body.source_label || 'web-manual'), locator: 'web' }],
        }, markdown);
        // 若指定 seed_id：标记 linked（与 approveDrafts 同一状态迁移）
        if (body.seed_id) {
          const seed = listSeeds(root).find((x) => x.seed_id === body.seed_id);
          if (seed && seed.status !== 'linked') {
            seed.status = 'linked';
            seed.answer_block_id = blockId;
            seed.revision += 1;
            saveSeed(root, seed);
          }
        }
        return json(res, 200, { ok: true, block_id: blockId, revision });
      }

      // ---------- packs ----------
      if (path === '/api/packs' && m === 'GET') {
        const { paths } = resolveRoot(root);
        const packs = existsSync(paths.packsDir)
          ? readdirSync(paths.packsDir)
            .filter((d) => /^pack-[a-f0-9]{12}$/.test(d) && existsSync(join(paths.packsDir, d, 'pack.json')))
            .map((d) => JSON.parse(readFileSync(join(paths.packsDir, d, 'pack.json'), 'utf8')))
          : [];
        return json(res, 200, { ok: true, packs });
      }
      mm = path.match(/^\/api\/packs\/([^/]+)$/);
      if (mm && m === 'GET') {
        const pack = readPack(root, mm[1]);
        const { renderPack } = await import('../packs/render.mjs');
        const md = renderPack(root, pack.pack_id);
        return json(res, 200, { ok: true, pack, markdown: md });
      }

      // ---------- practice（SPEC §5.1 状态机）----------
      // started → question_open → submitted → revealed_after_submit → rated；提交前 hint_requested
      // 不可逆转辅助；一切状态从持久化事件推导（服务端权威，重启可恢复），拒绝伪造时序。
      if (path === '/api/practice/start' && m === 'POST') {
        const body = await readJsonBody(req);
        const mode = body.mode;
        if (!PRACTICE_MODES.includes(mode)) {
          return json(res, 400, { ok: false, message: `mode 必须是 ${PRACTICE_MODES.join('/')}` });
        }
        const s = createSession(root, { mode, source: 'studio-practice' });
        // 队列在开跑时快照进事件（本场固定；硬闸门块排除；优先级=preparation_priority）
        let queue = [];
        if (mode !== 'real_record_only') {
          const stats = computeStats(root, {});
          const needsGate = new Set(stats.blocks.filter((b) => b.needs_review).map((b) => b.block_id));
          let pool = readBlocks(root).filter((b) => !needsGate.has(b.block_id));
          const statBy = new Map(stats.blocks.map((b) => [b.block_id, b]));
          const scope = body.scope || 'all';
          if (scope === 'priority') {
            pool = pool.filter((b) => {
              const st = statBy.get(b.block_id);
              return st && st.frequency != null && st.frequency >= 0.5 && st.mastery != null && st.mastery < 0.5;
            });
          } else if (scope === 'evaluated') {
            pool = pool.filter((b) => statBy.get(b.block_id)?.mastery != null);
          } else if (scope === 'random') {
            let seed = parseInt(s.session_id.replace(/-/g, '').slice(0, 8), 16);
            const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
            pool = pool.map((b) => ({ b, r: rnd() })).sort((x, y) => x.r - y.r).map((x) => x.b).slice(0, Math.min(5, pool.length));
          }
          queue = pool
            .sort((a, b) => (statBy.get(b.block_id)?.preparation_priority ?? -1) - (statBy.get(a.block_id)?.preparation_priority ?? -1))
            .map((b) => b.block_id);
        }
        appendEvent(root, s.session_id, { type: 'practice.started', payload: { mode, scope: body.scope || 'all', queue } });
        return json(res, 200, { ok: true, session_id: s.session_id, mode, queue_total: queue.length });
      }
      mm = path.match(/^\/api\/practice\/([^/]+)\/next$/);
      if (mm && m === 'POST') {
        const sid = mm[1];
        const sess = getSession(root, sid);
        if (!sess) return json(res, 404, { ok: false, message: 'session 不存在' });
        const events = readEvents(root, sid);
        const started = events.find((e) => e.type === 'practice.started');
        const queue = started?.payload?.queue || [];
        const idx = events.filter((e) => e.type === 'question.detected' && e.payload?.queue_idx != null).length;
        if (idx >= queue.length) return json(res, 200, { ok: true, queue_finished: true });
        const blockId = queue[idx];
        const blk = readBlockById(root, blockId);
        if (!blk) return json(res, 500, { ok: false, message: `队列块缺失：${blockId}` });
        const attemptId = `at-${randomUUID().slice(0, 8)}`;
        const questionText = (blk.frontMatter.questions || [])[0] || blockId;
        const blind = BLIND_MODES.includes(sess.mode);
        appendEvent(root, sid, { type: 'question.detected', payload: { attempt_id: attemptId, question_text: questionText, block: blockId, queue_idx: idx, blind } });
        // 盲测：只发问题与不透明 attempt id（响应/预载/store 均无答案与锚点）
        if (blind) {
          return json(res, 200, { ok: true, attempt_id: attemptId, question_text: questionText, index: idx + 1, total: queue.length });
        }
        return json(res, 200, {
          ok: true, attempt_id: attemptId, question_text: questionText, index: idx + 1, total: queue.length,
          block: { block_id: blk.block_id, frontMatter: blk.frontMatter, body: blk.body },
        });
      }
      mm = path.match(/^\/api\/practice\/([^/]+)\/question$/);
      if (mm && m === 'POST') {
        const sid = mm[1];
        const sess = getSession(root, sid);
        if (!sess) return json(res, 404, { ok: false, message: 'session 不存在' });
        const mode = sess.mode;
        const body = await readJsonBody(req);
        const q = String(body.text || '').trim();
        if (!q) return json(res, 400, { ok: false, message: '缺少 text' });
        const attemptId = `at-${randomUUID().slice(0, 8)}`;
        if (mode === 'real_record_only') {
          appendEvent(root, sid, { type: 'question.detected', payload: { attempt_id: attemptId, question_text: q, record_only: true } });
          return json(res, 200, { ok: true, attempt_id: attemptId, record_only: true });
        }
        const { results, threshold, mode: retrievalMode } = await runSearch(root, q, { topK: 5 });
        const decision = decide(q, results, { autoThreshold: threshold, mode: retrievalMode });
        const top = results[0];
        if (BLIND_MODES.includes(mode)) {
          appendEvent(root, sid, { type: 'question.detected', payload: { attempt_id: attemptId, question_text: q, mode, blind: true, decision, block: decision === 'hit' ? top.blockId : null, candidates: results.map((r) => r.blockId) } });
          return json(res, 200, { ok: true, attempt_id: attemptId, blind: true });
        }
        if (decision === 'hit' && top) {
          appendEvent(root, sid, { type: 'question.detected', payload: { attempt_id: attemptId, question_text: q, decision, block: top.blockId } });
          const blk = readBlockById(root, top.blockId);
          if (ANCHOR_MODES.includes(mode)) {
            return json(res, 200, { ok: true, attempt_id: attemptId, decision, block: { block_id: blk.block_id, anchors: blk.frontMatter.anchors, questions: blk.frontMatter.questions } });
          }
          return json(res, 200, { ok: true, attempt_id: attemptId, decision, block: { block_id: blk.block_id, frontMatter: blk.frontMatter, body: blk.body } });
        }
        if (decision === 'candidates') {
          appendEvent(root, sid, { type: 'question.detected', payload: { attempt_id: attemptId, question_text: q, decision, candidates: results.map((r) => r.blockId) } });
          return json(res, 200, { ok: true, attempt_id: attemptId, decision, candidates: results.map((r) => ({ blockId: r.blockId, score: r.score })) });
        }
        appendEvent(root, sid, { type: 'question.detected', payload: { attempt_id: attemptId, question_text: q, decision: 'unknown' } });
        return json(res, 200, { ok: true, attempt_id: attemptId, decision: 'unknown' });
      }
      mm = path.match(/^\/api\/practice\/([^/]+)\/submit$/);
      if (mm && m === 'POST') {
        const sid = mm[1];
        const body = await readJsonBody(req);
        const key = body.attempt_id || body.question_ref;
        const events = readEvents(root, sid);
        const st = attemptStateOf(events, key);
        if (!st) return json(res, 404, { ok: false, message: `attempt 不存在：${key}` });
        if (st.submitted) return json(res, 409, { ok: false, message: '该题已提交（幂等拒绝重复提交）' });
        const answer = String(body.answer ?? '');
        appendEvent(root, sid, { type: 'answer.submitted', payload: { attempt_id: st.q.payload.attempt_id, answer } });
        // 提交后解锁参考（SPEC §5.1：提交成功后才揭示；此前看到提示已是辅助）
        const blkId = st.q.payload.block;
        const blk = blkId ? readBlockById(root, blkId) : null;
        return json(res, 200, {
          ok: true,
          block: blk ? { block_id: blk.block_id, frontMatter: blk.frontMatter, body: blk.body } : null,
          candidates: st.q.payload.candidates || null,
        });
      }
      mm = path.match(/^\/api\/practice\/([^/]+)\/hint$/);
      if (mm && m === 'POST') {
        const sid = mm[1];
        const body = await readJsonBody(req);
        const key = body.attempt_id || body.question_ref;
        const events = readEvents(root, sid);
        const st = attemptStateOf(events, key);
        if (!st) return json(res, 404, { ok: false, message: `attempt 不存在：${key}` });
        if (st.submitted) return json(res, 409, { ok: false, message: '已提交：无需提示，直接查看参考（揭示不影响独立性）' });
        if (!st.hinted) {
          // 不可逆：本题自此为辅助（不计独立样本），即便从未真正看过锚点也如实标注
          appendEvent(root, sid, { type: 'hint.requested', payload: { attempt_id: st.q.payload.attempt_id } });
        }
        const blkId = st.q.payload.block;
        const blk = blkId ? readBlockById(root, blkId) : null;
        return json(res, 200, { ok: true, assisted: true, block_id: blkId, anchors: blk?.frontMatter?.anchors || [] });
      }
      mm = path.match(/^\/api\/practice\/([^/]+)\/reveal$/);
      if (mm && m === 'POST') {
        const sid = mm[1];
        const body = await readJsonBody(req);
        const key = body.attempt_id || body.question_ref;
        const events = readEvents(root, sid);
        const st = attemptStateOf(events, key);
        if (!st) return json(res, 404, { ok: false, message: `attempt 不存在：${key}` });
        if (!st.submitted) return json(res, 409, { ok: false, message: '尚未提交：提交前不能揭示（如需定位提示，用 hint——本题将如实转为辅助）' });
        if (!st.revealed) {
          appendEvent(root, sid, { type: 'hint.revealed', payload: { attempt_id: st.q.payload.attempt_id, block: st.q.payload.block || null } });
        }
        const blkId = st.q.payload.block;
        const blk = blkId ? readBlockById(root, blkId) : null;
        return json(res, 200, {
          ok: true, revealed: true,
          block: blk ? { block_id: blk.block_id, frontMatter: blk.frontMatter, body: blk.body } : null,
          candidates: st.q.payload.candidates || null,
        });
      }
      mm = path.match(/^\/api\/practice\/([^/]+)\/rate$/);
      if (mm && m === 'POST') {
        const sid = mm[1];
        const body = await readJsonBody(req);
        const score = body.score;
        if (!Number.isInteger(score) || score < 0 || score > 4) {
          return json(res, 400, { ok: false, message: 'score 必须是 0-4 整数' });
        }
        const key = body.attempt_id || body.question_ref;
        const sess = getSession(root, sid);
        const events = readEvents(root, sid);
        const st = attemptStateOf(events, key);
        if (!st) return json(res, 404, { ok: false, message: `attempt 不存在：${key}` });
        if (!st.submitted) return json(res, 400, { ok: false, message: '未提交不能评分（先 submit）' });
        // 独立性由服务端从事件时序判定：辅助模式或提交前请求过提示 → 辅助（不信前端自报）
        const assisted = !BLIND_MODES.includes(sess.mode) || !!st.hinted;
        appendEvent(root, sid, {
          type: 'rating.self',
          payload: { attempt_id: st.q.payload.attempt_id, score, assisted, block: st.q.payload.block || null, replaces: st.rating ? st.rating.event_id : undefined },
        });
        return json(res, 200, { ok: true, assisted });
      }
      mm = path.match(/^\/api\/practice\/([^/]+)\/state$/);
      if (mm && m === 'GET') {
        const sid = mm[1];
        const sess = getSession(root, sid);
        if (!sess) return json(res, 404, { ok: false, message: 'session 不存在' });
        const events = readEvents(root, sid);
        const started = events.find((e) => e.type === 'practice.started');
        const attempts = [];
        for (const e of events) {
          if (e.type !== 'question.detected' || !e.payload?.attempt_id) continue;
          const st = attemptStateOf(events, e.payload.attempt_id);
          attempts.push({
            attempt_id: e.payload.attempt_id,
            question_text: e.payload.question_text || null,
            queue_idx: e.payload.queue_idx ?? null,
            blind: !!e.payload.blind,
            submitted: !!st.submitted,
            hinted: !!st.hinted,
            rated: !!st.rating,
            score: st.rating?.payload?.score ?? null,
            assisted: st.rating?.payload?.assisted ?? (!!st.hinted || !BLIND_MODES.includes(sess.mode)),
          });
        }
        return json(res, 200, {
          ok: true, mode: sess.mode,
          queue: started?.payload?.queue || [],
          attempts,
          finished: events.some((e) => e.type === 'session.finished'),
        });
      }
      mm = path.match(/^\/api\/practice\/([^/]+)\/finish$/);
      if (mm && m === 'POST') {
        const sid = mm[1];
        const sess = getSession(root, sid);
        if (!sess) return json(res, 404, { ok: false, message: 'session 不存在' });
        // 空场兜底：零提问零评分零转写的练习是无效场，直接删，不进 Replay（联调发现）
        if (sess.source === 'studio-practice' && !sessionHasContent(root, sid)) {
          deleteSession(root, sid);
          return json(res, 200, { ok: true, discarded: true });
        }
        appendEvent(root, sid, { type: 'session.finished', payload: {} });
        return json(res, 200, { ok: true });
      }

      // ---------- M3：转录导入 / 复盘任务包 / NQ 决策 / pack 构建 ----------
      const ROUND_WHITELIST = ['一面', '二面', '三面', 'HR面', '终面', '笔试'];
      if (path === '/api/transcript/import' && m === 'POST') {
        const body = await readJsonBody(req);
        const text = String(body.text || '');
        if (text.trim().length < 10) return json(res, 400, { ok: false, message: 'text 过短（需 ≥10 字符的转录文本）' });
        const round = body.round || null;
        if (round && !ROUND_WHITELIST.includes(round)) {
          return json(res, 400, { ok: false, message: `round 必须是 ${ROUND_WHITELIST.join(' / ')}` });
        }
        const applicationNum = Number.isInteger(body.application_num) ? body.application_num : null;
        const existing = findSessionByImport(root, { sourceText: text, applicationNum, round });
        if (existing) {
          return json(res, 200, { ok: true, session_id: existing, reused: true, message: '同 hash+申请+轮次已导入过，复用 session（不重复计数）' });
        }
        let utterances;
        try {
          utterances = normalizeTranscript(text, String(body.format || 'md'));
        } catch (e) {
          return json(res, 400, { ok: false, message: `转录解析失败：${e.message}` });
        }
        const session = createSession(root, { mode: 'historical_import', source: 'web-import', applicationNum, round, sourceText: text });
        saveUtterances(root, session.session_id, utterances);
        return json(res, 200, { ok: true, session_id: session.session_id, utterances: utterances.length, reused: false });
      }
      mm = path.match(/^\/api\/sessions\/([^/]+)\/(segment|align|review)-(task|apply)$/);
      if (mm) {
        const sid = mm[1];
        const stage = mm[2];
        const act = mm[3];
        if (!getSession(root, sid)) return json(res, 404, { ok: false, message: 'session 不存在' });
        try {
          if (stage === 'segment' && act === 'task') return json(res, 200, { ok: true, ...segmentExport(root, sid) });
          if (stage === 'segment' && act === 'apply') {
            const body = await readJsonBody(req);
            return json(res, 200, { ok: true, ...segmentApply(root, sid, body) });
          }
          if (stage === 'align' && act === 'task') return json(res, 200, { ok: true, ...alignExport(root, sid) });
          if (stage === 'align' && act === 'apply') {
            const body = await readJsonBody(req);
            return json(res, 200, { ok: true, ...alignApply(root, sid, body) });
          }
          if (stage === 'review' && act === 'task') return json(res, 200, { ok: true, ...reviewPrepare(root, sid) });
          if (stage === 'review' && act === 'apply') {
            const body = await readJsonBody(req);
            return json(res, 200, { ok: true, ...reviewApply(root, sid, body) });
          }
        } catch (e) {
          if (e instanceof ValidationError) return json(res, 400, { ok: false, message: e.message });
          throw e;
        }
      }
      if (path === '/api/packs/build' && m === 'POST') {
        const body = await readJsonBody(req);
        const applicationNum = Number(body.application_num);
        if (!Number.isInteger(applicationNum)) return json(res, 400, { ok: false, message: 'application_num 必须是整数' });
        const round = body.round && ROUND_WHITELIST.includes(body.round) ? body.round : null;
        let trackerRows;
        if (isRepoWorkspace(root)) {
          try {
            const { listApplications } = await import('../../tracker-backend.mjs');
            trackerRows = await listApplications();
          } catch (e) {
            return json(res, 400, { ok: false, message: `tracker 读取失败（${e.message}）——md 后端需 data/applications.md；bitable 后端需 lark 凭证可用` });
          }
        } else {
          trackerRows = readTrackerSnapshot(root);
          if (!trackerRows.length) return json(res, 400, { ok: false, message: '该工作区旁没有 data/applications.md 快照（非仓库工作区只读本地快照，不触达仓库 tracker）' });
        }
        try {
          const pack = compilePack(root, gatherContext(root, {
            applicationNum, round, trackerRows,
            reportsDir: join(resolveRoot(root).root, '..', 'reports'),
            cvFile: join(resolveRoot(root).root, '..', 'cv.md'),
          }), { prepMinutes: Number.isInteger(body.minutes) ? body.minutes : 60 });
          return json(res, 200, { ok: true, pack });
        } catch (e) {
          if (e instanceof ValidationError) return json(res, 400, { ok: false, message: e.message });
          throw e;
        }
      }
      mm = path.match(/^\/api\/packs\/([^/]+)\/freeze$/);
      if (mm && m === 'POST') {
        try {
          const r = freezePack(root, mm[1]);
          return json(res, 200, { ok: true, ...r });
        } catch (e) {
          if (e instanceof ValidationError) return json(res, 400, { ok: false, message: e.message });
          throw e;
        }
      }
      if (path === '/api/applications' && m === 'GET') {
        // md 快照只读（bitable 后端下滞后于最近一次 tracker:export，如实标注）。
        // 轮次：仓库工作区走 Interviews 表（interviews.mjs 双后端——bitable 读表 / md 读 jsonl），
        // 非仓库工作区（测试临时 root）只读旁路 jsonl，不触达真实 tracker（isRepoWorkspace 契约）。
        const apps = readTrackerSnapshot(root);
        let rounds = [];
        let rounds_note = null;
        if (isRepoWorkspace(root)) {
          try {
            const { listRounds } = await import('../../feishu/interviews.mjs');
            rounds = await listRounds();
          } catch (e) {
            rounds_note = `Interviews 轮次读取失败（${e.message}）——工作台「下一场面试」为空`;
          }
        } else {
          try {
            const jl = readFileSync(join(root, '..', 'data', 'interviews.jsonl'), 'utf8');
            for (const line of jl.split('\n')) {
              if (!line.trim()) continue;
              try { rounds.push(JSON.parse(line)); } catch { /* 跳过坏行 */ }
            }
          } catch { /* 无 jsonl → 空列表 */ }
        }
        return json(res, 200, {
          ok: true,
          applications: apps,
          rounds,
          ...(rounds_note ? { rounds_note } : {}),
          snapshot_note: apps.length
            ? 'tracker md 快照（bitable 后端下为最近一次导出，非实时）'
            : '未找到 tracker md 快照（data/applications.md）—— Interviews 页为空属预期',
        });
      }
      if (path === '/api/patches' && m === 'GET') {
        return json(res, 200, { ok: true, patches: listPatches(root) });
      }
      if (path === '/api/patches' && m === 'POST') {
        const body = await readJsonBody(req);
        const patch = proposePatch(root, body);
        return json(res, 200, { ok: true, patch_id: patch.patch_id, status: patch.status });
      }
      mm = path.match(/^\/api\/patches\/([^/]+)\/(approve|reject|apply)$/);
      if (mm && m === 'POST') {
        try {
          if (mm[2] === 'apply') {
            const r = applyPatch(root, mm[1]);
            return json(res, 200, { ok: true, ...r });
          }
          const patch = setPatchStatus(root, mm[1], mm[2]);
          return json(res, 200, { ok: true, patch_id: patch.patch_id, status: patch.status });
        } catch (e) {
          if (e instanceof ValidationError) return json(res, 409, { ok: false, message: e.message });
          throw e;
        }
      }
      mm = path.match(/^\/api\/blocks\/([^/]+)\/versions$/);
      if (mm && m === 'GET') {
        const blockId = decodeURIComponent(mm[1]);
        const blk = readBlockById(root, blockId);
        if (!blk) return json(res, 404, { ok: false, message: '块不存在' });
        const entry = readManifest(root).blocks[blockId] || [];
        const { paths } = resolveRoot(root);
        return json(res, 200, {
          ok: true,
          block_id: blockId,
          current_revision: blk.frontMatter.revision,
          versions: entry.map((v) => ({ ...v, has_snapshot: existsSync(join(paths.versionsDir, 'snapshots', blockId, `rev-${v.revision}.md`)) })),
        });
      }
      mm = path.match(/^\/api\/blocks\/([^/]+)\/versions\/(\d+)$/);
      if (mm && m === 'GET') {
        const blockId = decodeURIComponent(mm[1]);
        const { paths } = resolveRoot(root);
        const snapFile = join(paths.versionsDir, 'snapshots', blockId, `rev-${Number(mm[2])}.md`);
        if (!existsSync(snapFile)) {
          return json(res, 404, { ok: false, message: `rev ${mm[2]} 无正文快照（快照自 M2 起保存，更早历史不补造）` });
        }
        return json(res, 200, { ok: true, block_id: blockId, revision: Number(mm[2]), content: readFileSync(snapFile, 'utf8') });
      }
      if (path === '/api/server-info' && m === 'GET') {
        const r = getRetriever();
        return json(res, 200, {
          ok: true,
          retrieval: { mode: r.mode, detail: r.detail, last_error: r.lastError || null },
          generated_at: new Date().toISOString(),
        });
      }

      // ---------- replay ----------
      if (path === '/api/sessions' && m === 'GET') {
        // 空场过滤 + 人性化标题 + 事件计数，按时间倒序（此前按 uuid 排序≈随机）
        const companyOf = trackerCompanyOf(root);
        const sessions = listSessions(root)
          .filter((s) => !['studio-practice', 'studio-voice'].includes(s.source) || sessionHasContent(root, s.session_id))
          .map((s) => {
            const events = readEvents(root, s.session_id);
            const counts = {
              q: events.filter((e) => e.type === 'question.detected').length,
              rate: events.filter((e) => e.type === 'rating.self').length,
              finals: events.filter((e) => e.type === 'asr.final').length,
              finished: events.some((e) => e.type === 'session.finished'),
            };
            return {
              session_id: s.session_id, mode: s.mode, round: s.round, source: s.source,
              application_num: s.application_num, created_at: s.created_at, retrospective: s.retrospective || false,
              title: sessionTitle(s, companyOf), counts,
            };
          })
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        return json(res, 200, { ok: true, sessions });
      }
      mm = path.match(/^\/api\/sessions\/([^/]+)$/);
      if (mm && m === 'GET') {
        const sess = getSession(root, mm[1]);
        if (!sess) return json(res, 404, { ok: false, message: 'session 不存在' });
        const { paths } = resolveRoot(root);
        const reviewFile = join(paths.reviewsDir, sess.session_id, 'review.json');
        const review = existsSync(reviewFile) ? JSON.parse(readFileSync(reviewFile, 'utf8')) : null;
        const rawEvents = readEvents(root, sess.session_id);
        // 盲测进行中（未 finish）：question.detected 的 payload 剥离 block/candidates（SPEC §5.1 盲测不泄漏）
        const finished = rawEvents.some((e) => e.type === 'session.finished');
        const events = !finished && BLIND_MODES.includes(sess.mode)
          ? rawEvents.map((e) => e.type === 'question.detected' && e.payload?.blind
            ? { type: e.type, seq: e.seq, at: e.at, payload: { attempt_id: e.payload.attempt_id, question_text: e.payload.question_text, blind: true, queue_idx: e.payload.queue_idx } }
            : { type: e.type, seq: e.seq, at: e.at, payload: e.payload })
          : rawEvents.map((e) => ({ type: e.type, seq: e.seq, at: e.at, payload: e.payload }));
        return json(res, 200, {
          ok: true, session: sess,
          utterances: readUtterances(root, sess.session_id),
          questions: readQuestions(root, sess.session_id),
          review,
          events,
        });
      }
      mm = path.match(/^\/api\/sessions\/([^/]+)\/correct$/);
      if (mm && m === 'POST') {
        const sid = mm[1];
        const body = await readJsonBody(req);
        const utterances = readUtterances(root, sid);
        const u = utterances.find((x) => x.id === body.utterance_id);
        if (!u) return json(res, 404, { ok: false, message: `utterance 不存在：${body.utterance_id}` });
        if (!['interviewer', 'candidate', 'unknown'].includes(body.role)) {
          return json(res, 400, { ok: false, message: 'role 必须是 interviewer/candidate/unknown' });
        }
        u.role = body.role; // raw_text 永不改写
        saveUtterances(root, sid, utterances);
        appendEvent(root, sid, { type: 'segment.corrected', payload: { utterance_id: u.id, new_role: body.role } });
        return json(res, 200, { ok: true });
      }
      mm = path.match(/^\/api\/sessions\/([^/]+)\/confirm-alignment$/);
      if (mm && m === 'POST') {
        const sid = mm[1];
        const body = await readJsonBody(req);
        const questions = readQuestions(root, sid);
        const q = questions.find((x) => x.question_id === body.question_id);
        if (!q) return json(res, 404, { ok: false, message: `question 不存在：${body.question_id}` });
        if (!['matched', 'ambiguous', 'unmatched', 'pending'].includes(body.status)) {
          return json(res, 400, { ok: false, message: 'status 非法' });
        }
        q.alignment = { status: body.status, matched_block_ids: body.matched_block_ids || [], evidence_refs: q.alignment?.evidence_refs || [] };
        saveQuestions(root, sid, questions);
        appendEvent(root, sid, { type: 'alignment.confirmed', payload: { question_id: q.question_id, status: body.status, matched_block_ids: q.alignment.matched_block_ids } });
        return json(res, 200, { ok: true });
      }

      return false; // 未处理 → 404
    } catch (e) {
      if (e instanceof ValidationError) return json(res, 400, { ok: false, message: e.message });
      if (e instanceof SyntaxError) return json(res, 400, { ok: false, message: `请求体不是合法 JSON：${e.message}` });
      return json(res, 500, { ok: false, message: `未预期错误：${e.message}` });
    }
  };
}

void http;
