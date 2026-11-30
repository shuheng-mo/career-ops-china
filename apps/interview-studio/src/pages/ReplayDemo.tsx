// Replay 复盘 — 证据驱动的回答演进。无音频播放器/波形（文本时间轴）。
// R03：右列五段命名 问题定位/回答对照/表现与证据/回答演进/新问题；diff 先完整可审，人工确认后才生效。
// R05：会话时点参考版本按生效时间解析，快照未存档就显示未知，不回溯附挂当前版本。
// R08：摘录如实标注 8/42；同场同块至多计一次；练习不计频率。
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Page } from '../shell/AppShellDemo';
import { useDemo, DEMO_NOW_ISO } from '../state/store';
import { deriveBlocks, deriveNewQuestions, sessionsInView } from '../state/derive';
import { PrimaryButton, SecondaryButton, GhostButton, SectionLabel, EmptyState, Modal } from '../components/ui';
import * as icons from '../components/icons';
import { fixture } from '../data/demo';

type SegRole = 'interviewer' | 'candidate';

export function ReplayPage() {
  const { o, patch } = useDemo();
  const [sp, setSp] = useSearchParams();
  const sessions = useMemo(() => sessionsInView(o), [o]);
  const blocks = useMemo(() => deriveBlocks(o), [o]);
  const sessionId = sp.get('session') ?? 'S2';
  const segIdx = Number(sp.get('segment') ?? '-1');
  const newqParam = sp.get('newq') === '1';
  const sel = sessions.find((s) => s.id === sessionId);
  const [nqModal, setNqModal] = useState<string | null>(null);
  const [diffOpen, setDiffOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => { if (newqParam) setNqModal('NQ-1'); }, [newqParam]);

  const realCount = sessions.filter((s) => s.kind !== 'practice').length;
  const confirmedCount = sessions.filter((s) => s.kind !== 'practice' && s.confirmed).length;
  const withTranscript = sessions.filter((s) => s.kind === 'real' && s.transcript !== 'none').length;
  const reviewed = sessions.filter((s) => s.kind !== 'practice' && s.reviewed).length;

  if (sessions.length === 0) {
    return (
      <Page title="复盘" sub="证据驱动的回答演进空间。">
        <div className="stage" style={{ flex: 1, display: 'grid', placeItems: 'center' }}>
          <EmptyState icon={<icons.IconHistory size={40} />} title="暂无复盘记录"
            desc="真实面试转录与练习记录会归档在这里。导入转录后需人工确认对齐，才会计入频率。" >
            <SecondaryButton onClick={() => setImportOpen(true)}><icons.IconDoc size={15} />导入真实转录（演示）</SecondaryButton>
          </EmptyState>
        </div>
        {importOpen ? <ImportTranscriptModal onClose={() => setImportOpen(false)} /> : null}
      </Page>
    );
  }

  return (
    <Page
      title="复盘"
      sub="证据驱动的回答演进 · 仅真实面试计入 k/n（口径常驻）"
      tools={<SecondaryButton data-testid="import-transcript" onClick={() => setImportOpen(true)}><icons.IconDoc size={15} />导入真实转录</SecondaryButton>}
    >
      <div className="t-secondary num" data-testid="coverage-note">
        合格真实面试 {confirmedCount} 场（频率分母）· 转录可用 {withTranscript} · 已复盘 {reviewed} · 练习记录 {sessions.filter((s) => s.kind === 'practice').length} 条（不计入频率）。覆盖说明：演示 fixture 的 7 场为已确认命中口径，不代表录音覆盖。
      </div>

      <div style={{ display: 'flex', gap: 14, flex: 1, minHeight: 0 }}>
        {/* 左列：记录列表 */}
        <div className="stage" style={{ width: 252, flex: 'none', padding: 10, overflowY: 'auto', display: 'grid', gap: 6, alignContent: 'start' }}>
          {sessions.map((s) => (
            <button key={s.id} className={`row-card${s.id === sessionId ? ' selected' : ''}`} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 2, padding: '8px 10px', textAlign: 'left' }}
              onClick={() => { const n = new URLSearchParams(sp); n.set('session', s.id); n.delete('segment'); setSp(n, { replace: true }); }}
              data-testid={`record-${s.id}`}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {s.kind === 'practice' ? <icons.IconMic size={13} /> : <icons.IconBuilding size={13} />}
                <span className="t-2" style={{ flex: 1, fontWeight: 600 }}>{s.kind === 'practice' ? s.mode : s.label}</span>
                <span className="mono t-caption num">{s.date.slice(5)}</span>
              </div>
              <div className="t-caption">{s.kind === 'practice' ? s.detail : s.company}</div>
              {s.kind === 'real' ? (
                <div className="t-caption num" style={{ color: s.transcript === 'none' ? 'var(--d-text-3)' : 'var(--d-ok)' }}>
                  {s.transcript === 'none' ? '无转录' : s.transcript === 'excerpt' ? '转录 42 段（摘录 8）' : '有转录 · 已复盘'}
                  {s.reviewed ? ' · 已复盘' : ''}
                </div>
              ) : s.kind === 'imported' ? (
                <div className="t-caption" style={{ color: 'var(--d-warn)' }}>未确认对齐 · 不计频率</div>
              ) : null}
            </button>
          ))}
        </div>

        {/* 中列：转录时间轴 / 记录详情 */}
        <div className="stage" style={{ flex: '1 1 44%', minWidth: 0, padding: 14, overflowY: 'auto' }} data-testid="transcript-panel">
          {sel?.id === 'S2' ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <SectionLabel mono="S2 · 星桥智能 · 二面">转录时间轴</SectionLabel>
                <span className="chip chip-warn">示例摘录 8/42</span>
                <span className="t-caption">完整 42 段需导入原始转录</span>
              </div>
              <div className="t-caption" style={{ marginBottom: 10 }}>{fixture.pages.transcript_S2_starbridge_2nd.title} · {fixture.pages.transcript_S2_starbridge_2nd.review.status}</div>
              <div style={{ display: 'grid', gap: 6 }}>
                {fixture.pages.transcript_S2_starbridge_2nd.segments.map((seg, i) => {
                  const role = (o.segmentRoleFix[`S2:${i}`] ?? seg.role) as SegRole;
                  const isSel = segIdx === i;
                  return (
                    <div key={i} className={`row-card${isSel ? ' selected' : ''}`} style={{ alignItems: 'flex-start', padding: '9px 12px', cursor: 'pointer' }}
                      onClick={() => { const n = new URLSearchParams(sp); n.set('session', 'S2'); n.set('segment', String(i)); setSp(n, { replace: true }); }}
                      data-testid={`seg-${i}`}>
                      <span className="mono t-caption num" style={{ width: 36, flex: 'none', paddingTop: 2 }}>{seg.t}</span>
                      <RoleChip sessionKey={`S2:${i}`} role={role} original={seg.role} />
                      <span className="t-transcript" style={{ flex: 1 }}>{seg.text}</span>
                      <span style={{ flex: 'none', paddingTop: 2 }}>
                        {seg.align?.startsWith('q') ? <span className="chip chip-ok">{seg.align}</span>
                          : seg.align ? <span className="chip chip-warn">{seg.align}</span>
                          : seg.note ? <span className="chip">{seg.note}</span> : null}
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          ) : sel?.id === 'S3' ? (
            <>
              <SectionLabel mono="S3 · 澜山一面">记录详情</SectionLabel>
              <div className="hint-note" style={{ marginTop: 10 }}>
                有转录 · 已复盘。演示数据未加载该场分段（不虚构缺失段落）——工程阶段接入原始转录后可逐段对齐。
              </div>
            </>
          ) : sel?.kind === 'real' && sel.id === 'S4' ? (
            <>
              <SectionLabel mono="S4 · 澜山二面">反馈记录（无转录）</SectionLabel>
              <div className="panel" style={{ padding: 14, marginTop: 10, background: 'var(--d-surface-2)', boxShadow: 'none' }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                  <span className="chip">未通过</span>
                  <span className="mono t-caption num">2026-11-05 · 二面 · 技术</span>
                </div>
                <div className="t-content">「Agent 效果论证缺少评测口径与实验边界」— 面试官原话（反馈-only 记录，本场无转录，不生成假转录）</div>
                <div className="t-caption" style={{ marginTop: 6 }}>→ 触发 q01 的 v1 创建与后续 v2 修订（见右列「回答演进」）</div>
              </div>
            </>
          ) : sel?.kind === 'practice' ? (
            <>
              <SectionLabel mono={sel.id}>练习记录</SectionLabel>
              <div className="hint-note" style={{ marginTop: 10 }}>
                {sel.mode} · {sel.detail}。练习事件不更新真实频率（口径：仅确认过的真实面试计入 k/n）。
              </div>
            </>
          ) : sel?.kind === 'imported' ? (
            <ImportedSessionView sessionId={sel.id} />
          ) : sel ? (
            <>
              <SectionLabel mono={`${sel.id} · ${sel.label}`}>记录详情</SectionLabel>
              <div className="hint-note" style={{ marginTop: 10 }}>无转录。结果与轮次信息来自 Tracker 只读同步；未复盘场次不做内容推断。</div>
            </>
          ) : null}
        </div>

        {/* 右列：分析面板（R03 五段命名） */}
        <div className="panel" style={{ flex: '1 1 30%', minWidth: 0, padding: 16, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }} data-testid="analysis-panel">
          <AnalysisPanel
            blocks={blocks}
            segIdx={segIdx}
            sessionId={sessionId}
            onOpenDiff={() => setDiffOpen(true)}
            onOpenNq={(id) => setNqModal(id)}
          />
        </div>
      </div>

      {nqModal ? <NewQuestionModal nqId={nqModal} onClose={() => setNqModal(null)} /> : null}
      {diffOpen ? <EvolutionDiffModal onClose={() => setDiffOpen(false)} /> : null}
      {importOpen ? <ImportTranscriptModal onClose={() => setImportOpen(false)} /> : null}
    </Page>
  );
}

// ---------------------------------------------------------------- 角色 chip（可纠正 + 撤销）
function RoleChip({ sessionKey, role, original }: { sessionKey: string; role: SegRole; original: SegRole }) {
  const { o, patch } = useDemo();
  const fixed = o.segmentRoleFix[sessionKey];
  return (
    <span style={{ display: 'inline-flex', gap: 5, alignItems: 'center', flex: 'none' }}>
      <button
        className={`chip ${role === 'interviewer' ? 'chip-brand' : ''}`}
        style={{ cursor: 'pointer' }}
        title="点击纠正角色（口误转写）"
        onClick={(e) => {
          e.stopPropagation();
          patch((s) => ({ ...s, segmentRoleFix: { ...s.segmentRoleFix, [sessionKey]: role === 'interviewer' ? 'candidate' : 'interviewer' } }));
        }}
      >
        {role === 'interviewer' ? '面试官' : '我'}
      </button>
      {fixed && fixed !== original ? (
        <button className="t-3" style={{ color: 'var(--d-brand-accent)' }} onClick={(e) => {
          e.stopPropagation();
          const n = { ...o.segmentRoleFix };
          delete n[sessionKey];
          patch((s) => ({ ...s, segmentRoleFix: n }));
        }}>撤销</button>
      ) : null}
    </span>
  );
}

// ---------------------------------------------------------------- 右列五段
function AnalysisPanel({ blocks, segIdx, sessionId, onOpenDiff, onOpenNq }: {
  blocks: ReturnType<typeof deriveBlocks>; segIdx: number; sessionId: string;
  onOpenDiff: () => void; onOpenNq: (id: string) => void;
}) {
  const { o } = useDemo();
  const segs = fixture.pages.transcript_S2_starbridge_2nd.segments;
  const seg = sessionId === 'S2' && segIdx >= 0 ? segs[segIdx] : null;
  const newQs = deriveNewQuestions(o);
  const pending = newQs.filter((q) => q.uiStatus === 'pending');
  const deferred = newQs.filter((q) => q.uiStatus === 'deferred');
  const vstate = o.versions.q01;

  // 选中段 → 定位到块
  const alignedBlock = seg?.align?.match(/^(q\d+)/)?.[1];
  const block = alignedBlock ? blocks.find((b) => b.id === alignedBlock) : null;
  const myAnswerSeg = seg?.role === 'interviewer' ? segs[segIdx + 1] : undefined; // 面试官问题后的候选回答段

  return (
    <>
      <section>
        <SectionLabel mono={seg ? `S2 · ${seg.t}` : ''}>① 问题定位</SectionLabel>
        {block ? (
          <div style={{ marginTop: 8 }}>
            <div className="row-card" style={{ padding: '9px 12px' }}>
              <span className="mono t-caption" style={{ width: 34 }}>{block.id}</span>
              <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>{block.title}</span>
              <span className="chip chip-ok">已确认</span>
            </div>
            <div className="t-secondary num" style={{ marginTop: 6 }}>
              被问 {block.k}/{block.n} · 样本 {block.samples} · 来源证据：S2 · {seg!.t} 转录段（人工确认对齐，同场同块至多计一次）
            </div>
          </div>
        ) : seg ? (
          <div className="t-secondary" style={{ marginTop: 8 }}>该段未对齐到知识块{seg.align ? `（${seg.align}）` : ''}。</div>
        ) : (
          <div className="t-secondary" style={{ marginTop: 8 }}>选择一个转录段查看其定位、对照与演进。</div>
        )}
      </section>

      {(block?.id === 'q01' || block?.id === 'q03') && seg ? (
        <section>
          <SectionLabel>② 回答对照</SectionLabel>
          <div style={{ marginTop: 8, background: 'var(--d-surface-2)', borderRadius: 10, padding: 10 }}>
            <div className="t-caption" style={{ marginBottom: 4 }}>我的回答（{myAnswerSeg ? `${myAnswerSeg.t} 转录摘录` : '本摘录未含'}）</div>
            <div className="t-content">{myAnswerSeg?.text ?? '（本演示摘录未包含该回答段）'}</div>
          </div>
          {block.id === 'q01' ? (
            <>
              <div style={{ marginTop: 8, borderRadius: 10, padding: 10, background: 'var(--d-brand-tint)' }}>
                <div className="t-caption" style={{ color: 'var(--d-warn)', marginBottom: 4 }}>会话时点（11-20）生效参考：<b>v1 · 快照未存档</b></div>
                <div className="t-secondary">无法回溯显示 v1 原文——不把当前版本回溯附挂到历史会话。v1 事件记录：2026-11-05 澜山二面复盘后创建。</div>
              </div>
              <div style={{ marginTop: 8, borderRadius: 10, padding: 10, background: 'var(--d-surface-2)' }}>
                <div className="t-caption" style={{ marginBottom: 4 }}>当前参考 · {blocks.find((b) => b.id === 'q01')?.version}（11-21 会话后修订{blocks.find((b) => b.id === 'q01')?.version !== 'v2' ? '，后又经确认演进' : ''}）</div>
                <div className="t-content">{blocks.find((b) => b.id === 'q01')?.reference}</div>
              </div>
            </>
          ) : (
            <div style={{ marginTop: 8, borderRadius: 10, padding: 10, background: 'var(--d-surface-2)' }}>
              <div className="t-caption" style={{ marginBottom: 4 }}>当前参考 · {block.version}</div>
              <div className="t-content">{block.reference}</div>
            </div>
          )}
        </section>
      ) : null}

      {sessionId === 'S2' ? (
        <section>
          <SectionLabel mono="五维：结构/深度/证据/口径/边界（人工复盘）">③ 表现与证据</SectionLabel>
          <div className="t-secondary" style={{ marginTop: 8 }}>
            {fixture.pages.transcript_S2_starbridge_2nd.review.summary}（冲突 {fixture.pages.transcript_S2_starbridge_2nd.review.conflicts} 处）
          </div>
          <div className="t-secondary" style={{ marginTop: 6 }}>追问原话（14:16）：「评测集具体怎么构建的？怎么避免数据泄漏？」→ 遗漏锚点：评测集口径、实验边界。人工复盘打分，不出现 AI 评分。</div>
        </section>
      ) : sessionId === 'S4' ? (
        <section>
          <SectionLabel>③ 表现与证据（反馈-only）</SectionLabel>
          <div className="t-secondary" style={{ marginTop: 8 }}>本场无转录。证据 = 面试官书面反馈原话：Agent 效果论证缺少评测口径与实验边界（q01）。</div>
        </section>
      ) : null}

      <section>
        <SectionLabel mono={vstate ? `当前 ${vstate.current} · patch ${vstate.patchStatus === 'pending' ? '待确认' : vstate.patchStatus === 'accepted' ? '已确认' : '已拒绝'}` : ''}>④ 回答演进</SectionLabel>
        {vstate ? (
          <>
            <div className="t-caption" style={{ margin: '6px 0' }}>
              {vstate.history.map((h) => <div key={h.v} className="num">{h.v} · {h.date} · {h.event}{h.v === vstate.current ? '（当前）' : ''}</div>)}
            </div>
            {vstate.patchStatus === 'pending' ? (
              <>
                <div style={{ display: 'grid', gap: 4, marginTop: 6 }}>
                  {fixture.pages.evolution_q01.pending_patch.diff.map((d, i) => (
                    <div key={i} className="t-2" style={{
                      borderRadius: 6, padding: '5px 9px',
                      background: d.type === '+' ? 'var(--d-ok-tint)' : 'var(--d-warn-tint)',
                      color: d.type === '+' ? 'var(--d-ok)' : 'var(--d-warn)',
                    }}>{d.type} {d.text}</div>
                  ))}
                </div>
                <div className="t-caption" style={{ margin: '8px 0' }}>人工确认后生成 v3；确认前 v2 仍是当前版本。</div>
                <PrimaryButton data-testid="open-diff" onClick={onOpenDiff}><icons.IconPencil size={14} />打开完整 diff（可编辑 / 拒绝 / 确认）</PrimaryButton>
              </>
            ) : vstate.patchStatus === 'rejected' ? (
              <div className="t-secondary" style={{ color: 'var(--d-warn)' }}>该 patch 已被拒绝：v2 保持当前版本，历史记录不变。</div>
            ) : (
              <div className="t-secondary" style={{ color: 'var(--d-ok)' }}>v3 已生效：知识库详情版本同步 +1，历史版本保留可查。</div>
            )}
          </>
        ) : (
          <div className="t-caption" style={{ marginTop: 6 }}>该块暂无版本演进记录。</div>
        )}
      </section>

      <section>
        <SectionLabel mono={`${pending.length} 待确认`}>⑤ 新问题</SectionLabel>
        <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
          {pending.map((q) => (
            <div key={q.id} style={{ border: '1px dashed var(--d-warn)', background: 'var(--d-warn-tint)', borderRadius: 10, padding: '9px 12px' }}>
              <div className="t-content">{q.text}</div>
              <div className="t-caption num" style={{ color: 'var(--d-warn)', margin: '4px 0 6px' }}>{q.id} · {q.from} · 建议：{q.suggestion}</div>
              <button className="btn btn-sm btn-secondary" data-testid={`nq-open-${q.id}`} onClick={() => onOpenNq(q.id)}>处理（收录 / 合并 / 暂存）</button>
            </div>
          ))}
          {deferred.length > 0 ? (
            <div style={{ border: '1px dashed var(--d-border-strong)', borderRadius: 10, padding: '9px 12px' }}>
              <div className="t-caption" style={{ marginBottom: 4 }}>已暂存（保留证据，可重开）：</div>
              {deferred.map((q) => (
                <div key={q.id} className="t-secondary" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span style={{ flex: 1 }}>{q.id} · {q.text}</span>
                  <DeferredReopen nqId={q.id} />
                </div>
              ))}
            </div>
          ) : null}
          {pending.length === 0 && deferred.length === 0 ? <div className="t-caption">暂无待确认新问题。</div> : null}
        </div>
        <div className="t-caption" style={{ marginTop: 8 }}>未确认不进正式知识库；语义判断留在人工，界面只做确认。</div>
      </section>
    </>
  );
}

function DeferredReopen({ nqId }: { nqId: string }) {
  const { patch } = useDemo();
  return (
    <GhostButton className="btn-sm" data-testid={`nq-reopen-${nqId}`} onClick={() => patch((s) => ({ ...s, nq: { ...s.nq, [nqId]: { status: 'pending' } } }))}>重开</GhostButton>
  );
}

// ---------------------------------------------------------------- 新问题处理浮层（三路 + 不入库）
function NewQuestionModal({ nqId, onClose }: { nqId: string; onClose: () => void }) {
  const { o, patch } = useDemo();
  const nq = fixture.pages.new_questions.find((q) => q.id === nqId)!;
  const blocks = useMemo(() => deriveBlocks(o), [o]);
  const [mergeTarget, setMergeTarget] = useState('q08');
  const [stage, setStage] = useState<'choose' | 'merge-confirm'>('choose');
  const status = o.nq[nqId]?.status ?? 'pending';
  if (status !== 'pending') {
    return (
      <Modal title={`${nqId} 已处理`} onClose={onClose}>
        <div className="t-secondary">当前状态：{status === 'created' ? `已收录为新块（q10）` : status === 'merged' ? `已合并到 ${o.nq[nqId].target}` : status === 'deferred' ? '已暂存（可重开）' : '不进知识库（保留会话记录）'}。徽章与各页计数已同步。</div>
        <SecondaryButton onClick={onClose}>关闭</SecondaryButton>
      </Modal>
    );
  }

  const doCreate = () => {
    patch((s) => ({
      ...s,
      nq: { ...s.nq, [nqId]: { status: 'created', at: DEMO_NOW_ISO } },
      addedBlocks: [...s.addedBlocks, {
        id: 'q10', title: '评测集构建与防泄漏', project: 'Atlas 数据 Agent',
        question: nq.text, origin: 'nq' as const,
        sourceLabel: `${nqId} 收录 · S2 11-20 复盘发现 · 种子状态`, createdAt: DEMO_NOW_ISO,
      }],
    }));
    onClose();
  };
  const doMerge = () => {
    patch((s) => ({
      ...s,
      nq: { ...s.nq, [nqId]: { status: 'merged', target: mergeTarget, at: DEMO_NOW_ISO } },
    }));
    onClose();
  };

  const target = blocks.find((b) => b.id === mergeTarget);

  return (
    <Modal title={`处理新问题 · ${nqId}`} onClose={onClose} data-testid="nq-modal">
      <div style={{ background: 'var(--d-warn-tint)', borderRadius: 10, padding: 12 }}>
        <div className="t-content">「{nq.text}」</div>
        <div className="t-caption num" style={{ color: 'var(--d-warn)', marginTop: 4 }}>来源：{nq.from} · 不自动入库</div>
      </div>
      {stage === 'choose' ? (
        <>
          <div className="t-secondary">三条处理路径 + 不入库（均保留原始会话证据；徽章即时递减）：</div>
          <button className="row-card" style={{ cursor: 'pointer', textAlign: 'left', borderColor: 'var(--d-brand)' }} data-testid="nq-create" onClick={doCreate}>
            <icons.IconPlus size={16} />
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', fontWeight: 600 }}>收录为新知识块（推荐）</span>
              <span className="t-secondary">创建 q10「评测集构建与防泄漏」· 种子状态 · 不产生掌握度 · 知识库 9→10</span>
            </span>
          </button>
          <button className="row-card" style={{ cursor: 'pointer', textAlign: 'left' }} data-testid="nq-merge-start" onClick={() => setStage('merge-confirm')}>
            <icons.IconMerge size={16} />
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', fontWeight: 600 }}>合并到已有块（alias）</span>
              <span className="t-secondary">与 q08「并发与限流」同义 — 合并后该场计数一次</span>
            </span>
          </button>
          <button className="row-card" style={{ cursor: 'pointer', textAlign: 'left' }} data-testid="nq-defer" onClick={() => { patch((s) => ({ ...s, nq: { ...s.nq, [nqId]: { status: 'deferred', at: DEMO_NOW_ISO } } })); onClose(); }}>
            <icons.IconInbox size={16} />
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', fontWeight: 600 }}>暂存待定</span>
              <span className="t-secondary">保留条目与证据，出现在「已暂存」区，可随时重开</span>
            </span>
          </button>
          <button className="row-card" style={{ cursor: 'pointer', textAlign: 'left' }} onClick={() => { patch((s) => ({ ...s, nq: { ...s.nq, [nqId]: { status: 'kept_in_session', at: DEMO_NOW_ISO } } })); onClose(); }}>
            <icons.IconX size={16} />
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', fontWeight: 600 }}>不进知识库</span>
              <span className="t-secondary">仅保留原始会话记录，不产生通用知识块</span>
            </span>
          </button>
        </>
      ) : (
        <>
          <SectionLabel mono="证据映射确认">合并到已有块</SectionLabel>
          <div className="t-secondary">选择目标块（该问题将记录为块的 alias；来源场次 S2 计数一次，不新增块、不新增独立样本）：</div>
          <select value={mergeTarget} onChange={(e) => setMergeTarget(e.target.value)}
            style={{ background: 'var(--d-surface-2)', border: '1px solid var(--d-border)', borderRadius: 8, padding: '8px 10px' }} data-testid="nq-merge-target">
            {blocks.filter((b) => !b.needsReview).map((b) => <option key={b.id} value={b.id}>{b.id} · {b.title}</option>)}
          </select>
          {target ? (
            <div className="hint-note">
              确认后：{target.id} 被问 {target.k}/{target.n} → <span className="mono">{target.k + 1}/{target.n}</span>（S2 · 14:26 该段对齐到 {target.id}，同场只计一次）。
              {target.mastery === null ? ' 该块仍未评估——掌握度未知，不入散点（未知≠0）。' : ''}
            </div>
          ) : null}
          <div style={{ display: 'flex', gap: 10 }}>
            <SecondaryButton onClick={() => setStage('choose')}>返回</SecondaryButton>
            <PrimaryButton data-testid="nq-merge-confirm" onClick={doMerge}>确认合并（alias）</PrimaryButton>
          </div>
        </>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- Answer Evolution diff（R03：先完整可审）
function EvolutionDiffModal({ onClose }: { onClose: () => void }) {
  const { o, patch } = useDemo();
  const base = deriveBlocks(o).find((b) => b.id === 'q01')!;
  const [lines, setLines] = useState<string[]>(
    o.versions.q01?.patchEdits ?? fixture.pages.evolution_q01.pending_patch.diff.map((d) => `${d.type} ${d.text}`),
  );
  const accept = () => {
    patch((s) => ({
      ...s,
      versions: {
        ...s.versions,
        q01: {
          current: 'v3',
          history: [...(s.versions.q01?.history ?? []), { v: 'v3', date: '2026-11-28', event: '复盘 patch 人工确认后生效（演示）' }],
          patchStatus: 'accepted', patchEdits: lines, appliedAt: DEMO_NOW_ISO,
        },
      },
    }));
    onClose();
  };
  const reject = () => {
    patch((s) => ({ ...s, versions: { ...s.versions, q01: { ...s.versions.q01!, patchStatus: 'rejected' } } }));
    onClose();
  };
  return (
    <Modal
      wide
      title="Answer Evolution · v2 → v3 patch（确认前 v2 仍是当前版本）"
      onClose={onClose}
      footer={
        <>
          <SecondaryButton data-testid="diff-reject" onClick={reject}>拒绝（保持 v2）</SecondaryButton>
          <PrimaryButton data-testid="diff-accept" onClick={accept}>确认生成 v3</PrimaryButton>
        </>
      }
      data-testid="diff-modal"
    >
      <div className="t-read" style={{ background: 'var(--d-surface-2)', borderRadius: 10, padding: 12 }}>
        <div className="t-caption" style={{ marginBottom: 4 }}>基线：当前参考 v2（来源 q01 · 星桥二面复盘修订）</div>
        <div style={{ whiteSpace: 'pre-wrap' }}>{base.reference}</div>
      </div>
      <SectionLabel mono="可编辑 · '-' 行在原文未命中时按追加处理（如实标注）">变更行</SectionLabel>
      <div style={{ display: 'grid', gap: 8 }}>
        {lines.map((l, i) => (
          <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <span className="mono t-2" style={{ flex: 'none', paddingTop: 7, color: l.startsWith('+') ? 'var(--d-ok)' : 'var(--d-warn)' }}>{l.slice(0, 1)}</span>
            <textarea rows={2} value={l.slice(2)} onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? `${x.slice(0, 1)} ${e.target.value}` : x)))}
              style={{
                flex: 1, background: l.startsWith('+') ? 'var(--d-ok-tint)' : 'var(--d-warn-tint)',
                border: '1px solid var(--d-border)', borderRadius: 8, padding: '7px 10px', resize: 'vertical', lineHeight: 1.7,
              }} data-testid={`diff-line-${i}`} />
          </div>
        ))}
      </div>
      <div className="t-secondary">确认后：知识库 q01 当前版本 → v3、版本历史追加一条；v2 与历史会话引用保留不被改写（S2 会话时点参考仍按生效时间解析）。</div>
    </Modal>
  );
}

// ---------------------------------------------------------------- 真实转录导入（R07：确认对齐前不计频率）
function ImportTranscriptModal({ onClose }: { onClose: () => void }) {
  const { o, patch } = useDemo();
  const [stage, setStage] = useState<'confirm' | 'done'>('confirm');
  const id = `IMP-${o.importedTranscripts.length + 1}`;
  return (
    <Modal
      title="导入真实转录（进入复盘确认流）"
      onClose={onClose}
      footer={
        stage === 'confirm' ? (
          <>
            <SecondaryButton onClick={onClose}>取消</SecondaryButton>
            <PrimaryButton data-testid="import-confirm" onClick={() => {
              patch((s) => ({
                ...s,
                importedTranscripts: [...s.importedTranscripts, {
                  id, company: '青梧科技（虚构演示）', round: '一面 · 技术', date: '2026-11-27',
                  segments: [
                    { t: '10:02', role: 'interviewer', text: '介绍一下你在 Atlas 里做的混合检索方案。' },
                    { t: '10:06', role: 'candidate', text: '（演示摘录）三层召回，词法保底、向量主路……' },
                    { t: '10:12', role: 'interviewer', text: '评测集怎么避免泄漏？' },
                  ],
                  alignments: {}, createdAt: DEMO_NOW_ISO,
                }],
              }));
              setStage('done');
            }}>导入演示转录</PrimaryButton>
          </>
        ) : (
          <PrimaryButton onClick={onClose}>去确认对齐</PrimaryButton>
        )
      }
    >
      <div className="warn-bar">
        <icons.IconWarn size={15} />
        真实转录与「参考逐字稿」不同：只有人工确认问题对齐后，本场才计入频率分母。导入后每段均为「待确认」，不确认就永远不计。
      </div>
      <div className="t-secondary">演示导入一份虚构转录（青梧科技一面 · 3 段）。原型不读取任何真实录音/转录文件。</div>
      {stage === 'done' ? <div className="t-secondary num" style={{ color: 'var(--d-ok)' }}>已导入 {id}：分母暂时不变（当前 {7 + o.importedTranscripts.filter((t) => Object.keys(t.alignments).length > 0).length - 1} 场），去记录列表选中它逐段确认对齐。</div> : null}
    </Modal>
  );
}

// ---------------------------------------------------------------- 导入会话视图（逐段人工对齐）
function ImportedSessionView({ sessionId }: { sessionId: string }) {
  const { o, patch } = useDemo();
  const blocks = useMemo(() => deriveBlocks(o), [o]);
  const t = o.importedTranscripts.find((x) => x.id === sessionId);
  const [selIdx, setSelIdx] = useState<number>(0);
  if (!t) return null;
  const nBefore = 7 + o.importedTranscripts.filter((x) => x.id !== t.id && Object.keys(x.alignments).length > 0).length;
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <SectionLabel mono={t.id}>导入转录（待确认）</SectionLabel>
        <span className="chip chip-warn">未确认对齐 · 不计频率</span>
      </div>
      <div className="t-caption num" style={{ marginBottom: 10 }}>{t.company} · {t.round} · {t.date}</div>
      <div style={{ display: 'grid', gap: 6 }}>
        {t.segments.map((seg, i) => {
          const aligned = t.alignments[i];
          return (
            <div key={i} className={`row-card${selIdx === i ? ' selected' : ''}`} style={{ alignItems: 'flex-start', cursor: 'pointer' }} onClick={() => setSelIdx(i)}>
              <span className="mono t-caption num" style={{ width: 36, flex: 'none', paddingTop: 2 }}>{seg.t}</span>
              <span className={`chip ${seg.role === 'interviewer' ? 'chip-brand' : ''}`} style={{ flex: 'none' }}>{seg.role === 'interviewer' ? '面试官' : '我'}</span>
              <span className="t-transcript" style={{ flex: 1 }}>{seg.text}</span>
              {aligned ? <span className="chip chip-ok">{aligned} · 已确认</span> : <span className="chip chip-warn">待确认</span>}
            </div>
          );
        })}
      </div>
      <div className="panel" style={{ padding: 12, marginTop: 10, background: 'var(--d-surface-2)', boxShadow: 'none' }}>
        <div className="t-secondary num">把选中段对齐到知识块（人工确认；整场至少确认一段才进入分母 {nBefore} → {nBefore + (Object.keys(t.alignments).length > 0 ? 0 : 1)}）：</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
          {blocks.filter((b) => !b.needsReview).map((b) => (
            <button key={b.id} className={`chip${t.alignments[selIdx] === b.id ? ' chip-ok' : ''}`} style={{ cursor: 'pointer' }}
              onClick={() => patch((s) => ({
                ...s,
                importedTranscripts: s.importedTranscripts.map((x) => x.id === t.id ? { ...x, alignments: { ...x.alignments, [selIdx]: b.id } } : x),
              }))} data-testid={`align-${b.id}`}>
              {b.id} · {b.title}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
