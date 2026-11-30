// Replay 复盘（api 模式，M3）：真实会话列表 + 详情（转录/对齐/复盘摘要）+ 写入链路——
// 转录导入（hash 去重）、segment/align/review 三段任务包（复制给 Claude Code，结果粘贴回填）、
// 角色纠正、对齐确认、新问题决策（收录/合并 alias/拒绝）。原话不改写。
import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Page } from '../shell/PageFrame';
import { api, useStudio } from '../state/source';
import type { SessionDetail } from '../api/client';
import { PrimaryButton, SecondaryButton, SectionLabel, EmptyState, Modal } from '../components/ui';
import * as icons from '../components/icons';

const ROUNDS = ['一面', '二面', '三面', 'HR面', '终面', '笔试'];

export function ReplayPage() {
  const { ready, error, refresh, sessions } = useStudio();
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'' | 'real' | 'practice'>('');
  const [importing, setImporting] = useState(false);
  const selectedId = sp.get('session');

  if (!ready) {
    return (
      <Page title="复盘" sub="每一次面试都成为下一次的训练数据。">
        <div className="stage" style={{ padding: 48 }}>
          {error ? <EmptyState icon={<icons.IconWarn size={28} />} title="数据加载失败" desc={error}><PrimaryButton onClick={refresh}>重试</PrimaryButton></EmptyState> : <span className="t-secondary">加载中…</span>}
        </div>
      </Page>
    );
  }

  const rows = sessions
    .filter((s) => !kind || s.kind === kind)
    .filter((s) => !q || s.label.toLowerCase().includes(q.toLowerCase()) || s.id.includes(q));
  const realCount = sessions.filter((s) => s.kind === 'real').length;

  return (
    <Page
      title="复盘"
      sub={`真实 ${realCount} · 练习 ${sessions.length - realCount} · 空场已自动丢弃`}
      tools={
        <>
          <PrimaryButton className="btn-sm" data-testid="api-import-transcript" onClick={() => setImporting(true)}><icons.IconDoc size={14} />导入转录</PrimaryButton>
          <label className="search-input">
            <icons.IconSearch size={14} />
            <input data-testid="api-replay-search" placeholder="搜索标题 / 模式 / ID" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <div className="seg">
            <button className={!kind ? 'on' : ''} onClick={() => setKind('')}>全部</button>
            <button className={kind === 'real' ? 'on' : ''} onClick={() => setKind('real')}>真实面试</button>
            <button className={kind === 'practice' ? 'on' : ''} onClick={() => setKind('practice')}>练习</button>
          </div>
        </>
      }
    >
      {!sessions.length ? (
        <div className="stage" style={{ flex: 1, display: 'grid', placeItems: 'center' }}>
          <EmptyState icon={<icons.IconHistory size={40} />} title="还没有会话记录" desc="导入真实转录（确认对齐后才计入频率），或去练习产生会话。">
            <PrimaryButton onClick={() => setImporting(true)}>导入转录</PrimaryButton>
          </EmptyState>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 400px) minmax(0, 1fr)', gap: 16, flex: 1, minHeight: 0 }}>
          <div className="panel" style={{ padding: 12, overflowY: 'auto', minHeight: 0 }} data-testid="api-replay-list">
            {rows.map((s) => (
              <button
                key={s.id}
                className={`row-card${selectedId === s.id ? ' selected' : ''}`}
                style={{ width: '100%', textAlign: 'left', marginBottom: 8 }}
                onClick={() => { const n = new URLSearchParams(sp); n.set('session', s.id); setSp(n); }}
              >
                <span className={`chip ${s.kind === 'real' ? 'chip-brand' : ''}`}>{s.kind === 'real' ? '真实' : '练习'}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontWeight: 600, fontSize: 14 }}>{s.label}</span>
                  <span className="t-secondary num">{s.date} · {s.detail}</span>
                </span>
              </button>
            ))}
            {!rows.length ? <EmptyState title="无匹配会话" /> : null}
          </div>
          {selectedId ? (
            <ReplayDetail key={selectedId} sessionId={selectedId} onChanged={refresh} />
          ) : (
            <aside className="panel" style={{ display: 'grid', placeItems: 'center' }}>
              <EmptyState icon={<icons.IconHistory size={32} />} title="选择一场会话" desc="查看转录与复盘，或走三段式复盘工作流（切分 → 对齐 → 评审）。" />
            </aside>
          )}
        </div>
      )}
      {importing ? <ImportModal onClose={() => setImporting(false)} onDone={() => { setImporting(false); refresh(); }} /> : null}
    </Page>
  );
}

function ImportModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState('');
  const [appNum, setAppNum] = useState('');
  const [round, setRound] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api.post<{ session_id: string; utterances: number; reused: boolean }>('/api/transcript/import', {
        text, application_num: appNum ? Number(appNum) : null, round: round || null,
      });
      setMsg(`${r.reused ? '♻ 已导入过，复用 session（不重复计数）' : `✓ 已导入：${r.utterances} 条 utterance（角色 unknown 待确认）`}——${r.session_id.slice(0, 8)}`);
      setTimeout(onDone, 1000);
    } catch (e) {
      setMsg(`✗ ${e instanceof Error ? e.message : e}`);
      setBusy(false);
    }
  };
  return (
    <Modal title="导入真实转录（hash 去重 · 确认对齐才计入频率）" onClose={onClose} wide
      footer={<><SecondaryButton onClick={onClose}>取消</SecondaryButton>
        <PrimaryButton data-testid="import-go" disabled={busy || text.trim().length < 10} onClick={go}>导入</PrimaryButton></>}>
      <div className="warn-bar"><icons.IconWarn size={15} />转录是<b>真实面试记录</b>：导入后先切分问题、确认角色与对齐，人工确认后才计入频率分母。原文永不被改写。</div>
      <textarea data-testid="import-text" rows={12} value={text} onChange={(e) => setText(e.target.value)}
        placeholder={'支持 md/txt（带「面试官：/我：」标签的行会单独成段）、SRT、JSON 数组。\n粘贴转录全文…'}
        style={{ width: '100%', background: 'var(--d-surface-2)', border: '1px solid var(--d-border)', borderRadius: 8, padding: 12, lineHeight: 1.7, fontFamily: 'inherit', color: 'var(--d-text)', fontSize: 15 }} />
      <div style={{ display: 'flex', gap: 10 }}>
        <input data-testid="import-app" value={appNum} onChange={(e) => setAppNum(e.target.value.replace(/\D/g, ''))} placeholder="申请编号（可空）" style={{ width: 140, background: 'var(--d-surface-2)', border: '1px solid var(--d-border)', borderRadius: 8, padding: '8px 10px' }} />
        <select value={round} onChange={(e) => setRound(e.target.value)} style={{ background: 'var(--d-surface-2)', border: '1px solid var(--d-border)', borderRadius: 8, padding: '8px 10px' }}>
          <option value="">轮次（可空）</option>
          {ROUNDS.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
      </div>
      {msg ? <div className={msg.startsWith('✗') ? 'warn-bar' : 'hint-note'}>{msg}</div> : null}
    </Modal>
  );
}

// ---------------------------------------------------------------- 详情 + 复盘工作流
function ReplayDetail({ sessionId, onChanged }: { sessionId: string; onChanged: () => void }) {
  const { stats } = useStudio();
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const reload = () => api.get<SessionDetail>(`/api/sessions/${sessionId}`).then(setDetail).catch((e: Error) => setErr(e.message));
  useEffect(() => { setDetail(null); setErr(null); reload(); }, [sessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <aside className="panel" style={{ display: 'grid', placeItems: 'center' }}><EmptyState title="详情读取失败" desc={err} /></aside>;
  if (!detail) return <aside className="panel" style={{ display: 'grid', placeItems: 'center' }}><span className="t-secondary">读取中…</span></aside>;

  const finals = detail.events.filter((e) => e.type === 'asr.final');
  const s = detail.session;
  const hasQuestions = detail.questions.length > 0;
  const alignedCount = detail.questions.filter((q) => q.alignment && q.alignment.status !== 'pending').length;
  const hasReview = !!detail.review;

  return (
    <div style={{ display: 'grid', gap: 16, minHeight: 0, overflowY: 'auto' }} data-testid="api-replay-detail">
      {stats?.stale_reviews?.includes(sessionId) ? (
        <div className="warn-bar" data-testid="stale-review-banner">
          <icons.IconWarn size={15} />本场的复盘结论已失效（review 之后又发生了角色/对齐纠正）——mastery 已被统计排除；重新导出评审任务跑一次复盘即可恢复。频率不受影响（按对齐现状计）。
        </div>
      ) : null}
      <section className="stage" style={{ padding: '18px 22px' }}>
        <div className="t-caption">会话</div>
        <div className="t-block-title" style={{ margin: '3px 0 4px' }}>{s.mode}{s.round ? ` · ${s.round}` : ''}</div>
        <div className="t-secondary num">{s.created_at.replace('T', ' ').slice(0, 16)} · 来源 {s.source}{s.application_num ? ` · #${s.application_num}` : ''}{s.retrospective ? ' · 回溯导入' : ''}</div>
      </section>

      {s.retrospective || s.mode === 'historical_import' ? (
        <PipelinePanel detail={detail} hasQuestions={hasQuestions} alignedCount={alignedCount} hasReview={hasReview} onChanged={() => { reload(); onChanged(); }} />
      ) : null}

      {detail.review ? <ReviewPanel detail={detail} onChanged={() => { reload(); onChanged(); }} /> : null}

      {finals.length ? (
        <section className="stage" style={{ padding: '18px 22px' }}>
          <SectionLabel mono={`${finals.length} 句`}>转写记录（asr.final · 原话不改写）</SectionLabel>
          <div style={{ display: 'grid', gap: 6, marginTop: 10 }}>
            {finals.map((e, i) => (
              <div key={i} className="t-transcript" style={{ padding: '8px 12px', background: 'var(--d-surface-2)', borderRadius: 8 }}>{String(e.payload?.text ?? '')}</div>
            ))}
          </div>
        </section>
      ) : null}

      {detail.utterances.length ? (
        <section className="stage" style={{ padding: '18px 22px' }}>
          <SectionLabel mono={`${detail.utterances.length} 段`}>逐字稿（角色可纠正 · raw 不变）</SectionLabel>
          <div style={{ display: 'grid', gap: 6, marginTop: 10, maxHeight: 320, overflowY: 'auto' }}>
            {detail.utterances.map((u) => (
              <div key={u.id} className="t-transcript" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <select defaultValue={u.role} data-testid={`role-${u.id}`} style={{ flex: 'none', background: 'var(--d-surface-3)', border: '1px solid var(--d-border)', borderRadius: 6, padding: '3px 6px', fontSize: 13 }}
                  onChange={async (e) => {
                    await api.post(`/api/sessions/${sessionId}/correct`, { utterance_id: u.id, role: e.target.value });
                    reload(); onChanged();
                  }}>
                  <option value="interviewer">面试官</option>
                  <option value="candidate">我</option>
                  <option value="unknown">未知</option>
                </select>
                <span>{u.raw_text}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {detail.questions.length ? (
        <section className="stage" style={{ padding: '18px 22px' }}>
          <SectionLabel mono={`${alignedCount}/${detail.questions.length} 已确认`}>问题对齐</SectionLabel>
          <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
            {detail.questions.map((qu) => (
              <div key={qu.question_id} className="row-card" style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', width: '100%' }}>
                  <span className="chip">{qu.question_id}</span>
                  <span className={`chip ${qu.alignment?.status === 'matched' ? 'chip-ok' : qu.alignment?.status === 'pending' ? 'chip-warn' : ''}`}>{qu.alignment?.status ?? '未对齐'}</span>
                  <span className="mono t-2" style={{ flex: 1 }}>{(qu.alignment?.matched_block_ids || []).join(', ') || '—'}</span>
                  <SecondaryButton className="btn-sm" data-testid={`confirm-${qu.question_id}`} onClick={async () => {
                    await api.post(`/api/sessions/${sessionId}/confirm-alignment`, {
                      question_id: qu.question_id,
                      status: qu.alignment?.status || 'unmatched',
                      matched_block_ids: qu.alignment?.matched_block_ids || [],
                    });
                    reload(); onChanged();
                  }}>确认当前对齐</SecondaryButton>
                </div>
                <div className="t-content">{qu.text}</div>
              </div>
            ))}
          </div>
          <div className="t-caption" style={{ marginTop: 8 }}>pending 不进统计；确认后频率即时更新（统计读对齐现状）。</div>
        </section>
      ) : null}
    </div>
  );
}

// 三段式复盘工作流：任务包复制给 Claude Code → 结果粘贴回填（SPEC §6 混合模式）
function PipelinePanel({ detail, hasQuestions, alignedCount, hasReview, onChanged }: {
  detail: SessionDetail; hasQuestions: boolean; alignedCount: number; hasReview: boolean; onChanged: () => void;
}) {
  const sid = detail.session.session_id;
  const stages = [
    { id: 'segment', label: '① 切分问题', done: hasQuestions, desc: '识别真实问题/追问/寒暄' },
    { id: 'align', label: '② 对齐知识块', done: alignedCount > 0, desc: `已确认 ${alignedCount}/${detail.questions.length}` },
    { id: 'review', label: '③ 评审复盘', done: hasReview, desc: '五维 rubric + 冲突闸门' },
  ];
  const [taskJson, setTaskJson] = useState<string>('');
  const [resultText, setResultText] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchTask = async (stage: string) => {
    setBusy(true); setMsg(null);
    try {
      const r = await api.get<Record<string, unknown>>(`/api/sessions/${sid}/${stage}-task`);
      setTaskJson(JSON.stringify(r, null, 2));
    } catch (e) {
      setMsg(`任务导出失败：${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy(false);
    }
  };
  const applyResult = async (stage: string) => {
    setBusy(true); setMsg(null);
    try {
      const parsed = JSON.parse(resultText);
      // segment/align 的 schema 是 {results:[…]}；review 的 schema 是数组
      const payload = stage === 'review'
        ? (Array.isArray(parsed) ? parsed : (parsed.results ?? parsed))
        : (Array.isArray(parsed) ? { results: parsed } : parsed);
      await api.post(`/api/sessions/${sid}/${stage}-apply`, payload);
      setMsg(`✓ ${stage} 已应用`); setResultText('');
      onChanged();
    } catch (e) {
      setMsg(`✗ ${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="stage" style={{ padding: '18px 22px' }} data-testid="api-pipeline">
      <SectionLabel mono="任务包 → Claude Code → 结果回填">复盘工作流（三段式）</SectionLabel>
      <div style={{ display: 'flex', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
        {stages.map((st) => (
          <span key={st.id} className={`chip ${st.done ? 'chip-ok' : ''}`}>{st.label} · {st.done ? '完成' : st.desc}</span>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
        {stages.map((st) => (
          <SecondaryButton className="btn-sm" key={`x-${st.id}`} disabled={busy} onClick={() => fetchTask(st.id)}>导出{st.label}</SecondaryButton>
        ))}
      </div>
      <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
        <textarea data-testid="pipeline-result" rows={7} value={resultText} onChange={(e) => setResultText(e.target.value)}
          placeholder="把 Claude Code 的结果 JSON 粘贴到这里，然后选择应用到哪一段…"
          style={{ width: '100%', fontSize: 12.5, background: 'var(--d-surface-2)', border: '1px solid var(--d-border)', borderRadius: 8, padding: 10, fontFamily: 'var(--font-mono)', color: 'var(--d-text-2)', lineHeight: 1.7 }} />
        <div style={{ display: 'flex', gap: 10 }}>
          {stages.map((st) => (
            <PrimaryButton className="btn-sm" key={st.id} disabled={busy || !resultText.trim()} onClick={() => applyResult(st.id)}>应用到{st.label}</PrimaryButton>
          ))}
        </div>
      </div>
      {taskJson ? (
        <details style={{ marginTop: 8 }}>
          <summary className="t-caption">上次导出的任务包（复制给 Claude Code：<span className="mono">npm run interview:kb -- {stages.map((x) => x.id).join('/')} …</span>）</summary>
          <pre className="mono t-2" style={{ background: 'var(--d-surface-2)', borderRadius: 8, padding: 10, marginTop: 6, maxHeight: 200, overflow: 'auto' }}>{taskJson}</pre>
        </details>
      ) : null}
      {msg ? <div className={msg.startsWith('✓') ? 'hint-note' : 'warn-bar'} style={{ marginTop: 8 }}>{msg}</div> : null}
    </section>
  );
}

function ReviewPanel({ detail, onChanged }: { detail: SessionDetail; onChanged: () => void }) {
  const review = detail.review!;
  return (
    <section className="stage" style={{ padding: '18px 22px' }}>
      <SectionLabel mono={review.reviewed_at.slice(0, 10)}>复盘摘要（rubric 五维）</SectionLabel>
      <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
        {review.questions.map((rq) => (
          <div key={rq.question_id} className="row-card" style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', width: '100%' }}>
              <span className="chip">{rq.question_id}</span>
              <span className="mono t-2" style={{ flex: 1 }}>{rq.block_id || '未对齐'}</span>
              {rq.needs_review ? <span className="chip chip-warn">⛔ 事实冲突</span> : null}
            </div>
            <div className="t-content num">{Object.entries(rq.dimensions).map(([dim, info]) => `${dim[0].toUpperCase()}${info.score}`).join(' · ')}</div>
          </div>
        ))}
      </div>
      {review.summary.new_questions.length ? (
        <NewQuestionPanel newQuestions={review.summary.new_questions} onChanged={onChanged} />
      ) : null}
      {review.summary.top_improvements.length ? (
        <div className="hint-note" style={{ marginTop: 10 }}>优先改进：{review.summary.top_improvements.join('；')}</div>
      ) : null}
    </section>
  );
}

function NewQuestionPanel({ newQuestions, onChanged }: { newQuestions: string[]; onChanged: () => void }) {
  const { refresh } = useStudio();
  const [creating, setCreating] = useState<string | null>(null);
  const [markdown, setMarkdown] = useState('## 30 秒版\n');
  const [aliasTarget, setAliasTarget] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string[]>([]);

  const createBlock = async (q: string) => {
    try {
      await api.post('/api/knowledge/manual-block', { question: q, markdown, source_label: 'replay-new-question' });
      setMsg(`✓ 已收录为新块：${q.slice(0, 24)}…`);
      setCreating(null); setMarkdown('## 30 秒版\n');
      refresh(); onChanged();
    } catch (e) {
      setMsg(`✗ ${e instanceof Error ? e.message : e}`);
    }
  };
  const proposeAlias = async (q: string) => {
    try {
      const blocks = await api.get<{ blocks: { block_id: string; revision: number }[] }>('/api/blocks');
      const target = blocks.blocks.find((b) => b.block_id === aliasTarget.trim());
      if (!target) { setMsg(`✗ 找不到块 ${aliasTarget}`); return; }
      const r = await api.post<{ patch_id: string }>('/api/patches', {
        type: 'alias_add', target_id: target.block_id, base_revision: target.revision,
        proposed_diff: { questions_add: [q] }, reason: `复盘新问题合并为同义问法：${q.slice(0, 30)}`, source_refs: [],
      });
      setMsg(`✓ alias patch 已提案（${r.patch_id}）——去工作台「待审批 patch」面板批准并应用（合并不制造独立样本）`);
      setAliasTarget(''); refresh(); onChanged();
    } catch (e) {
      setMsg(`✗ ${e instanceof Error ? e.message : e}`);
    }
  };

  return (
    <div style={{ marginTop: 12, borderTop: '1px solid var(--d-border)', paddingTop: 12 }} data-testid="api-nq-panel">
      <SectionLabel mono={`${newQuestions.length}`}>新问题（不自动入库）</SectionLabel>
      <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
        {newQuestions.filter((q) => !dismissed.includes(q)).map((q) => (
          <div key={q} className="row-card" style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 6 }}>
            <div className="t-content">{q}</div>
            {creating === q ? (
              <>
                <textarea rows={5} value={markdown} onChange={(e) => setMarkdown(e.target.value)} placeholder="写参考回答（markdown）"
                  style={{ width: '100%', background: 'var(--d-surface-2)', border: '1px solid var(--d-border)', borderRadius: 8, padding: 8, fontFamily: 'inherit', color: 'var(--d-text)' }} />
                <div style={{ display: 'flex', gap: 8 }}>
                  <PrimaryButton className="btn-sm" onClick={() => createBlock(q)}>创建知识块</PrimaryButton>
                  <SecondaryButton className="btn-sm" onClick={() => setCreating(null)}>取消</SecondaryButton>
                </div>
              </>
            ) : (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <SecondaryButton className="btn-sm" onClick={() => setCreating(q)}>收录为新块</SecondaryButton>
                <input value={aliasTarget} onChange={(e) => setAliasTarget(e.target.value)} placeholder="合并到块 id（alias）"
                  style={{ width: 200, background: 'var(--d-surface-2)', border: '1px solid var(--d-border)', borderRadius: 6, padding: '5px 8px', fontSize: 13 }} />
                <SecondaryButton className="btn-sm" onClick={() => proposeAlias(q)}>提案 alias</SecondaryButton>
                <GhostBtn onClick={() => setDismissed((d) => [...d, q])}>暂存（留在会话记录）</GhostBtn>
              </div>
            )}
          </div>
        ))}
      </div>
      {msg ? <div className="t-caption" style={{ marginTop: 6, color: 'var(--d-brand-accent)' }}>{msg}</div> : null}
    </div>
  );
}

function GhostBtn({ children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button className="btn btn-ghost btn-sm" {...rest}>{children}</button>;
}
