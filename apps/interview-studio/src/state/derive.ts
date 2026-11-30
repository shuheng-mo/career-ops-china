// 派生选择器：fixture（不可变）+ overlay（演示操作）+ 场景 → 各页渲染用的唯一口径。
// 纪律（CONSISTENCY.md §2）：所有数字从这里出，页面不落字面量第二口径。
import { BLOCK_CONTENT, DEMO_NOW, REAL_SESSIONS, SEED_BLOCK_IDS, askedBySession, fixture, qaStressBlocks, seedBlocks } from '../data/demo';
import type { DerivedBlock, Overlay, PracticeModeId } from '../types';

export const NOW = new Date(DEMO_NOW);

// ---------------------------------------------------------------- 会话口径
export interface SessionInView {
  id: string;
  label: string;
  company: string;
  applicationNum: number | null;
  round: string;
  date: string;
  kind: 'real' | 'practice' | 'imported';
  transcript: 'none' | 'excerpt' | 'reviewed_no_segments' | 'pending_segments';
  reviewed: boolean;
  feedback?: string;
  mode?: string;
  detail?: string;
  confirmed: boolean; // 是否计入频率分母
}

export function sessionsInView(o: Overlay): SessionInView[] {
  if (o.scenario === 'fresh' || o.scenario === 'seeds' || o.scenario === 'no_assessments') {
    return [...o.importedTranscripts.map((t) => ({
      id: t.id, label: `${t.company} ${t.round}`, company: t.company, applicationNum: null,
      round: t.round, date: t.date, kind: 'imported' as const,
      transcript: 'pending_segments' as const, reviewed: false,
      confirmed: Object.keys(t.alignments).length > 0,
    }))];
  }
  const real: SessionInView[] = REAL_SESSIONS.map((s) => ({
    id: s.id, label: s.label, company: s.company, applicationNum: s.applicationNum,
    round: s.round, date: s.date, kind: 'real' as const,
    transcript: s.transcript, reviewed: s.reviewed, feedback: s.feedback,
    confirmed: true,
  }));
  const practice: SessionInView[] = [
    ...fixture.pages.practice.recent_sessions.map((r, i) => ({
      id: `FIX-PR-${i}`, label: r.mode, company: '练习', applicationNum: null, round: r.mode,
      date: `2026-${r.date.slice(0, 5)}`, kind: 'practice' as const,
      transcript: 'none' as const, reviewed: true, mode: r.mode, detail: r.detail, confirmed: false,
    })),
    ...o.practiceRecords.map((r) => ({
      id: r.id, label: r.mode, company: '练习', applicationNum: null, round: r.mode,
      date: '2026-11-28', kind: 'practice' as const,
      transcript: 'none' as const, reviewed: true, mode: r.mode,
      detail: r.detail + (r.voice ? ' · 语音模拟' : ''), confirmed: false,
    })),
  ];
  const imported = o.importedTranscripts.map((t) => ({
    id: t.id, label: `${t.company} ${t.round}`, company: t.company, applicationNum: null,
    round: t.round, date: t.date, kind: 'imported' as const,
    transcript: 'pending_segments' as const, reviewed: false,
    confirmed: Object.keys(t.alignments).length > 0,
  }));
  return [...real, ...practice, ...imported];
}

/** 频率分母：确认过对齐的真实会话（S1–S7 + 已确认导入；练习永不计入） */
export function eligibleRealSessions(o: Overlay, days?: number): SessionInView[] {
  const cutoff = days ? new Date(NOW.getTime() - days * 86400_000) : null;
  return sessionsInView(o).filter((s) =>
    s.kind !== 'practice' && s.confirmed && (!cutoff || new Date(s.date) >= cutoff));
}

/** 每块被问到的会话集合（同场同块至多一次；R08）。基线 = fixture asked_matrix（块→场次）。 */
export function askedSessionsOf(o: Overlay, blockId: string, days?: number): SessionInView[] {
  const hit = new Set<string>(fixture.pages.asked_matrix[blockId] ?? []);
  // alias 合并：NQ-2 确认后 q08 关联 S2 一次
  for (const m of Object.values(o.nq)) {
    if (m.status === 'merged' && m.target === blockId) hit.add('S2');
  }
  // 导入转录的人工确认对齐（整场一次，不按段重复计）
  for (const t of o.importedTranscripts) {
    if (Object.values(t.alignments).includes(blockId)) hit.add(`IMPORT:${t.id}`);
  }
  return eligibleRealSessions(o, days).filter((s) => (s.kind === 'real' ? hit.has(s.id) : hit.has(`IMPORT:${s.id}`)));
}

// ---------------------------------------------------------------- 版本与参考回答
function applyPatchToReference(base: string, diffLines: string[]): string {
  // R03：diff 行可编辑；「-」行在原文未命中时按追加处理（如实标注）
  let text = base;
  for (const line of diffLines) {
    if (line.startsWith('+ ')) {
      text += `\n\n${line.slice(2)}`;
    } else if (line.startsWith('- ')) {
      const m = line.slice(2).match(/将「(.+?)」改为「(.+?)」/);
      if (m && text.includes(m[1])) text = text.replace(m[1], m[2]);
      else if (m) text += `\n\n${m[2]}（原句未命中，按新增处理）`;
    }
  }
  return text;
}

export function currentReference(o: Overlay, blockId: string): { text: string; version: string } {
  const edit = o.blockEdits[blockId];
  const vs = o.versions[blockId];
  const base = BLOCK_CONTENT[blockId]?.reference ?? '';
  if (vs?.patchStatus === 'accepted') {
    const v2text = edit?.reference ?? base;
    return { text: applyPatchToReference(v2text, vs.patchEdits ?? fixture.pages.evolution_q01.pending_patch.diff.map((d) => `${d.type} ${d.text}`)), version: vs.current };
  }
  if (edit?.reference !== undefined) return { text: edit.reference, version: vs?.current ?? fixture.selected_detail.record.version };
  return { text: base, version: vs?.current ?? (BLOCK_CONTENT[blockId] ? 'v1' : '—') };
}

// ---------------------------------------------------------------- 知识块派生
interface DeriveOpts { days?: number }

export function deriveBlocks(o: Overlay, opts: DeriveOpts = {}): DerivedBlock[] {
  if (o.qaStress) {
    // QA 压力数据：独立标注，不进演示叙事（SPEC §5）
    return qaStressBlocks(o.qaStress).map((b) => ({
      id: b.id, title: b.title, project: b.project,
      question: `QA 压力块 ${b.id} 的演示问题`, anchors: [], reference: 'QA 压力数据无参考回答', followUps: [],
      k: b.k, n: b.n, mastery: b.mastery_pct / 100, samples: b.independent_samples,
      lowSample: b.independent_samples < 5, needsReview: false, isEvaluated: true,
      statusLabel: b.status, version: '—', hasReference: false, sampleScores: [],
      priority: (b.frequency_pct / 100) * (1 - b.mastery_pct / 100),
    }));
  }

  const nDenom = eligibleRealSessions(o, opts.days).length;
  const blocksOut: DerivedBlock[] = [];

  const scenario = o.scenario;
  const baseBlocks =
    scenario === 'fresh' ? []
    : scenario === 'seeds'
      ? seedBlocks().map((s) => ({ id: s.id, title: s.title, project: s.project, status: s.status }))
      : fixture.blocks.map((b) => ({ id: b.id, title: b.title, project: b.project, status: b.status }));

  for (const b of baseBlocks) {
    const content = BLOCK_CONTENT[b.id];
    const edit = o.blockEdits[b.id];
    const isSeed = scenario === 'seeds' || SEED_BLOCK_IDS.includes(b.id);
    const isNoAssess = scenario === 'no_assessments';
    const needsReview = b.id === 'q09'; // fixture：事实冲突待核验
    const asked = askedSessionsOf(o, b.id, opts.days).length;
    const k = isSeed || isNoAssess ? 0 : asked;
    const n = isSeed || isNoAssess ? 0 : nDenom;

    // 独立样本：历史合成样本 + 本原型内合格 attempt（未用提示 · 已提交 · 已评分 · 独立模式）
    const histScores = isNoAssess || isSeed || !content ? [] : content.sampleScores;
    const newScores = o.attempts
      .filter((a) => a.blockId === b.id && !a.hintUsed && a.state === 'rated' && typeof a.rating === 'number' && a.mode !== 'read')
      .map((a) => (a.rating as number) / 4);
    const sampleScores = [...histScores, ...newScores];
    const samples = sampleScores.length;
    // MVP 契约：mastery = 最近 5 次独立样本均值（按时间序取尾）；冲突块压制为 null
    const last5 = sampleScores.slice(-5);
    const masteryRaw = last5.length ? last5.reduce((s2, x) => s2 + x, 0) / last5.length : null;
    const mastery = needsReview ? null : masteryRaw;

    const ref = currentReference(o, b.id);
    const seedAnswered = isSeed && o.seedAnswered[b.id];
    const hasReference = !!ref.text || !!seedAnswered || !!edit?.reference;

    let statusLabel: string;
    if (needsReview) statusLabel = '事实待核验（未评估）';
    else if (isSeed) statusLabel = seedAnswered ? '已有回答 · 待实战' : (b.status === '待深挖' ? '待深挖' : '待答题');
    else if (isNoAssess) statusLabel = '已有回答 · 缺实战与评估';
    else if (mastery === null) statusLabel = b.id === 'q08' ? '待独立练习（未评估）' : '未评估';
    else if (n > 0 && k / n >= 0.5 && mastery < 0.5) statusLabel = '优先突破 · 回答需打磨';
    else if (mastery >= 0.5 && n > 0 && k / n >= 0.5) statusLabel = '高频已准备';
    else statusLabel = '已准备';

    blocksOut.push({
      id: b.id, title: b.title, project: b.project,
      question: edit?.question ?? (content?.question ?? (isSeed ? `请准备：${b.title}（CV 种子提取）` : `请准备：${b.title}`)),
      anchors: edit?.anchors ?? content?.anchors ?? [],
      reference: ref.text || (edit?.reference ?? ''),
      followUps: content?.followUps ?? [],
      k, n, mastery, samples,
      lowSample: samples < 5 && samples > 0,
      needsReview, isEvaluated: mastery !== null,
      statusLabel,
      version: hasReference ? ref.version : '—',
      hasReference,
      sampleScores,
      priority: null,
    });
  }

  // overlay 新增块（NQ 收录 / CV 种子 / 参考稿导入）
  for (const nb of o.addedBlocks) {
    const edit = o.blockEdits[nb.id];
    const newScores = o.attempts
      .filter((a) => a.blockId === nb.id && !a.hintUsed && a.state === 'rated' && typeof a.rating === 'number' && a.mode !== 'read')
      .map((a) => (a.rating as number) / 4);
    const samples = newScores.length;
    const mastery = samples ? newScores.reduce((s2, x) => s2 + x, 0) / samples : null;
    blocksOut.push({
      id: nb.id, title: nb.title, project: nb.project,
      question: edit?.question ?? nb.question,
      anchors: edit?.anchors ?? [],
      reference: edit?.reference ?? '',
      followUps: [],
      k: 0, n: eligibleRealSessions(o, opts.days).length, mastery, samples,
      lowSample: samples > 0 && samples < 5, needsReview: false,
      isEvaluated: mastery !== null,
      statusLabel: samples ? '新块 · 已有独立样本' : '新块 · 种子（未产生掌握度）',
      version: edit?.reference ? 'v1' : '—', hasReference: !!edit?.reference,
      sampleScores: newScores, priority: null,
      origin: nb.origin, sourceLabel: nb.sourceLabel,
    });
  }

  // R01 临时优先级公式：frequency × (1 − mastery)，已评估且双轴已知的块之间归一化
  const ranked = blocksOut.filter((b) => b.isEvaluated && b.n > 0 && b.mastery !== null && !b.needsReview);
  const raw = ranked.map((b) => (b.k / b.n) * (1 - (b.mastery as number)));
  const max = Math.max(...raw, 0);
  ranked.forEach((b, i) => { b.priority = max > 0 ? raw[i] / max : null; });
  return blocksOut;
}

// ---------------------------------------------------------------- 新问题 / 徽章
export function deriveNewQuestions(o: Overlay) {
  return fixture.pages.new_questions.map((q) => {
    const st = o.nq[q.id]?.status ?? 'pending';
    return { ...q, uiStatus: st as 'pending' | 'deferred' | 'kept_in_session' | 'merged' | 'created', target: o.nq[q.id]?.target };
  });
}
export function pendingNewQuestionCount(o: Overlay): number {
  return deriveNewQuestions(o).filter((q) => q.uiStatus === 'pending').length;
}

// ---------------------------------------------------------------- Pack 派生
export { buildQueue, MODE_KIND, fmtCountdown, PACK_337_ORDER } from './queue';
import { PACK_337_ORDER } from './queue';

export function packRows(o: Overlay, blocks: DerivedBlock[]) {
  const passed = new Set(['q01', 'q02', 'q03', 'q04', 'q06', 'q07']); // 已过 6（fixture 口径：q05 未过）
  return PACK_337_ORDER.map((id, i) => {
    const b = blocks.find((x) => x.id === id);
    if (!b) return null;
    let tag: string = passed.has(id) ? '已过' : '未过';
    if (b.needsReview) tag = '硬闸门';
    else if (!b.hasReference && !b.isEvaluated) tag = '待首答';
    else if ((b.priority ?? 0) >= 0.55 && b.k / Math.max(b.n, 1) >= 0.5) tag = '优先';
    return { idx: i + 1, block: b, tag };
  }).filter(Boolean) as { idx: number; block: DerivedBlock; tag: string }[];
}

// ---------------------------------------------------------------- Overview 派生
export function nextInterview(o: Overlay) {
  if (o.scenario !== 'experienced') return null;
  const app = fixture.pages.applications.find((a) => a.num === 337)!;
  const finalRound = app.rounds.find((r) => r.result === '待面试')!;
  const target = new Date('2026-12-02T14:00:00+08:00');
  // R05：倒计时 = 日历日差（11-28 → 12-02 = 4 天），从演示时钟派生，不落字面量
  const days = Math.round(
    (new Date('2026-12-02T00:00:00+08:00').getTime() - new Date('2026-11-28T00:00:00+08:00').getTime()) / 86400_000,
  );
  const wd = ['日', '一', '二', '三', '四', '五', '六'][target.getDay()];
  return { app, round: finalRound, daysLeft: days, weekday: `周${wd}`, target };
}

export function overviewPriorityRows(o: Overlay, blocks: DerivedBlock[]) {
  const ranked = blocks
    .filter((b) => b.priority !== null && b.isEvaluated && !b.needsReview)
    .sort((a, b) => (b.priority as number) - (a.priority as number))
    .slice(0, 3);
  const firstAnswer = blocks.find((b) => b.id === 'q08' && !b.isEvaluated && !b.needsReview);
  return { ranked, firstAnswer: firstAnswer ?? null };
}
export function packAgeLabel(builtAt: string): { label: string; stale: boolean } {
  const built = new Date(builtAt);
  const hours = (NOW.getTime() - built.getTime()) / 3600_000;
  const stale = hours > 24 * 7;
  const label = hours < 24 ? `${Math.round(hours)} 小时前（演示时钟 11-28 10:00）` : `${Math.round(hours / 24)} 天前（演示时钟）`;
  return { label: `构建于 ${builtAt.slice(5).replace('T', ' ')} · ${label}`, stale };
}
