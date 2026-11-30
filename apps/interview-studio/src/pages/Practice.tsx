// Practice 练习（api 模式，M2 全流程）：服务端状态机（started → question_open → submitted →
// revealed → rated）；提交前提示不可逆转辅助；盲测在提交前不见任何参考。专注态无 rail（FocusShell）。
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, useApiTheme, useStudio } from '../state/source';
import { buildQueue, MODE_KIND } from '../state/queue';
import { PrimaryButton, SecondaryButton, GhostButton, SectionLabel, StatPair, EmptyState, Modal } from '../components/ui';
import * as icons from '../components/icons';
import type { PracticeModeId } from '../types';
import { VoicePracticePanel } from './VoicePractice';

const MODES: { id: PracticeModeId; name: string; desc: string }[] = [
  { id: 'read', name: '精读', desc: '先读参考答案再复述——辅助，不计独立样本' },
  { id: 'recall', name: '主动回忆', desc: '先答再揭示对照——独立，计入样本' },
  { id: 'random', name: '随机抽查', desc: '已评估块随机 ≤5 题——独立' },
  { id: 'mock', name: '模拟面试', desc: '按优先级连答——独立' },
];
const SCOPES = [
  { id: 'all', label: '全部可练习' },
  { id: 'evaluated', label: '已评估' },
  { id: 'priority', label: '优先突破' },
];

const MODE_LABEL: Record<string, string> = {
  mock_assisted: '精读 · 辅助', mock_anchor: '锚点 · 辅助', mock_blind: '盲测 · 独立', real_record_only: '仅记录',
};

interface AttemptVM {
  attempt_id: string;
  question_text: string | null;
  queue_idx: number | null;
  blind: boolean;
  submitted: boolean;
  hinted: boolean;
  rated: boolean;
  score: number | null;
  assisted: boolean;
}
interface PracticeState {
  mode: string;
  queue: string[];
  attempts: AttemptVM[];
  finished: boolean;
}

export function PracticePage() {
  useApiTheme(); // 练习在 AppShellApi 外，主题须自行应用，否则深链/刷新恒为默认主题
  const [sp, setSp] = useSearchParams();
  const sid = sp.get('session');
  if (sid) return <PracticeSession sid={sid} onExit={() => setSp({})} />;
  return <PracticeBoard />;
}

// ---------------------------------------------------------------- 练习板
function PracticeBoard() {
  const { ready, error, refresh, derived, stats, sessions } = useStudio();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [mode, setMode] = useState<PracticeModeId>('recall');
  const [scope, setScope] = useState('all');
  const [starting, setStarting] = useState(false);
  const [startErr, setStartErr] = useState<string | null>(null);
  const [voice, setVoice] = useState(false);

  const blocks = derived;
  const { queue, note } = useMemo(() => buildQueue(mode, scopeLabel(scope), blocks), [mode, scope, blocks]);
  const resumable = sessions.filter((s) => s.kind === 'practice' && (s.mode || '').startsWith('mock') && !(s.detail || '').includes('未收尾'));

  const start = async () => {
    setStarting(true); setStartErr(null);
    try {
      const mvpMode = MODE_KIND[mode].mvpMode;
      const scopeParam = mode === 'random' ? 'random' : scope;
      const r = await api.post<{ session_id: string; queue_total: number }>('/api/practice/start', { mode: mvpMode, scope: scopeParam });
      refresh();
      const n = new URLSearchParams({ session: r.session_id });
      setSp(n);
    } catch (e) {
      setStartErr(e instanceof Error ? e.message : String(e));
    } finally {
      setStarting(false);
    }
  };

  if (!ready) {
    return <BootOrError error={error} onRetry={refresh} title="练习" sub="读 → 回忆 → 盲测的专注训练。" />;
  }
  if (!blocks.length) {
    return (
      <FullPage title="练习" sub="读 → 回忆 → 盲测的专注训练。">
        <div className="stage" style={{ flex: 1, display: 'grid', placeItems: 'center' }}>
          <EmptyState icon={<icons.IconMic size={40} />} title="还没有可练习的块" desc="先从简历建立知识块（工作台冷启动入口）。练习产生独立样本，样本汇聚成掌握度。">
            <SecondaryButton onClick={() => nav('/overview')}>去工作台</SecondaryButton>
          </EmptyState>
        </div>
      </FullPage>
    );
  }

  const needsReview = blocks.filter((b) => b.needsReview);

  return (
    <FullPage
      title="练习"
      sub="独立练习计入掌握度样本 · 辅助如实标注 · 真实面试频率只来自复盘确认"
      tools={<span className="chip num">真实样本 n={stats?.real_samples ?? 0}</span>}
    >
      {resumable.length ? (
        <div className="warn-bar" data-testid="api-resume-banner" style={{ flexWrap: 'wrap' }}>
          <icons.IconHistory size={15} />
          <span style={{ whiteSpace: 'nowrap' }}>有 {resumable.length} 场未收尾的练习：</span>
          {resumable.slice(0, 3).map((s) => (
            <button key={s.id} className="btn btn-sm btn-ghost" onClick={() => setSp(new URLSearchParams({ session: s.id }))}>
              {s.date} · {s.label} →
            </button>
          ))}
          <span className="t-caption" style={{ flexBasis: '100%' }}>服务端状态持久化，可从中断处继续；直接开新场也行，旧场不会重复计样本。</span>
        </div>
      ) : null}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
        {MODES.map((m) => (
          <button
            key={m.id}
            className="stage"
            style={{ padding: 18, textAlign: 'left', cursor: 'pointer', borderColor: mode === m.id ? 'var(--d-brand)' : undefined }}
            onClick={() => setMode(m.id)}
            data-testid={`api-mode-${m.id}`}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="t-panel-title">{m.name}</span>
              <span className={`chip ${MODE_KIND[m.id].kind === 'independent' ? 'chip-ok' : ''}`}>{MODE_KIND[m.id].kind === 'independent' ? '独立' : '辅助'}</span>
            </div>
            <div className="t-secondary" style={{ marginTop: 6, lineHeight: 1.7 }}>{m.desc}</div>
          </button>
        ))}
      </div>

      <div className="stage" style={{ padding: '18px 22px' }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <SectionLabel>范围</SectionLabel>
          <div className="seg">
            {SCOPES.map((sc) => (
              <button key={sc.id} className={scope === sc.id ? 'on' : ''} onClick={() => setScope(sc.id)}>{sc.label}</button>
            ))}
          </div>
          <span className="t-secondary num" style={{ marginLeft: 'auto' }}>{note}</span>
        </div>
        <div style={{ display: 'flex', gap: 26, marginTop: 14 }}>
          <StatPair v={queue.length} k="本轮题数" accent />
          <StatPair v={blocks.filter((b) => b.hasReference || b.isEvaluated).length} k="可练习块" accent />
          <StatPair v={needsReview.length} k="硬闸门（跳过）" accent />
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 16, alignItems: 'center' }}>
          <PrimaryButton data-testid="api-start-practice" disabled={starting || !queue.length} onClick={start}>
            <icons.IconPlay size={14} />{starting ? '开跑中…' : `开始练习（${queue.length} 问）`}
          </PrimaryButton>
          <SecondaryButton data-testid="voice-toggle" onClick={() => setVoice((v) => !v)}><icons.IconMic size={14} />{voice ? '收起语音练习' : '语音练习（实验）'}</SecondaryButton>
          {startErr ? <span className="warn-bar" style={{ padding: '6px 10px' }}>{startErr}</span> : null}
        </div>
      </div>
      {voice ? <VoicePracticePanel onFinished={() => { setVoice(false); refresh(); }} /> : null}
    </FullPage>
  );
}

function scopeLabel(scope: string): string {
  const sc = SCOPES.find((s) => s.id === scope);
  if (scope === 'priority') return '优先突破';
  if (scope === 'evaluated') return '已评估';
  return `全部 · ${sc ? '' : ''}可练习`;
}

// ---------------------------------------------------------------- 专注态（FocusShell）
interface QEventBlock { block_id?: string; body?: string; frontMatter?: { anchors?: string[]; questions?: string[]; revision?: number } }

function PracticeSession({ sid, onExit }: { sid: string; onExit: () => void }) {
  const { refresh } = useStudio();
  const nav = useNavigate();
  const [state, setState] = useState<PracticeState | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [question, setQuestion] = useState<{ attempt_id: string; question_text: string; index?: number; total?: number; block?: QEventBlock | null } | null>(null);
  const [answer, setAnswer] = useState('');
  const [submittedBlock, setSubmittedBlock] = useState<QEventBlock | null>(null);
  const [hintAnchors, setHintAnchors] = useState<{ anchors: string[]; block_id?: string } | null>(null);
  const [rated, setRated] = useState<{ score: number; assisted: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmHint, setConfirmHint] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [summary, setSummary] = useState<null | { total: number; rated: number; independent: number }>(null);
  const nextQuestionRef = React.useRef<(() => void) | null>(null);

  const reload = useCallback(async () => {
    try {
      const st = await api.get<PracticeState>(`/api/practice/${sid}/state`);
      setState(st);
      return st;
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      return null;
    }
  }, [sid]);

  useEffect(() => { reload(); }, [reload]);

  // 恢复：找到最后一个未评分的 attempt 继续展示；都已评分则停在完成视图
  useEffect(() => {
    if (!state || question) return;
    const open = state.attempts.filter((a) => !a.rated).at(-1);
    if (open && open.submitted) {
      // 恢复已提交未评分：重新拉参考（reveal 幂等）
      api.post<{ block: QEventBlock | null }>(`/api/practice/${sid}/reveal`, { attempt_id: open.attempt_id })
        .then((r) => { setQuestion({ attempt_id: open.attempt_id, question_text: open.question_text || '', block: null }); setSubmittedBlock(r.block); })
        .catch(() => {});
    } else if (!open && state.attempts.length === 0) {
      // 开跑自动出第一题（与已验收 demo 一致：开始即见第一题）
      nextQuestionRef.current?.();
    }
  }, [state, question, sid]);

  const nextQuestion = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api.post<{ attempt_id?: string; question_text?: string; index?: number; total?: number; block?: QEventBlock; queue_finished?: boolean }>(`/api/practice/${sid}/next`, {});
      if (r.queue_finished) {
        const st = await reload();
        const attempts = st?.attempts || [];
        setSummary({
          total: attempts.length,
          rated: attempts.filter((a) => a.rated).length,
          independent: attempts.filter((a) => a.rated && !a.assisted).length,
        });
        return;
      }
      setQuestion({ attempt_id: r.attempt_id!, question_text: r.question_text || '', index: r.index, total: r.total, block: r.block });
      setAnswer(''); setSubmittedBlock(null); setHintAnchors(null); setRated(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!question || busy) return;
    setBusy(true); setErr(null);
    try {
      const r = await api.post<{ block: QEventBlock | null }>(`/api/practice/${sid}/submit`, { attempt_id: question.attempt_id, answer });
      setSubmittedBlock(r.block);
      if (!r.block) {
        // unknown/candidates：再取一次 reveal 幂等返回候选
        const rv = await api.post<{ block: QEventBlock | null; candidates: string[] | null }>(`/api/practice/${sid}/reveal`, { attempt_id: question.attempt_id });
        setSubmittedBlock(rv.block);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const takeHint = async () => {
    if (!question) return;
    setBusy(true);
    try {
      const r = await api.post<{ anchors: string[]; block_id?: string }>(`/api/practice/${sid}/hint`, { attempt_id: question.attempt_id });
      setHintAnchors(r);
      setConfirmHint(false);
      await reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const rate = async (score: number) => {
    if (!question || busy) return;
    setBusy(true); setErr(null);
    try {
      const r = await api.post<{ assisted: boolean }>(`/api/practice/${sid}/rate`, { attempt_id: question.attempt_id, score });
      setRated({ score, assisted: r.assisted });
      await reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  nextQuestionRef.current = nextQuestion;

  const finish = async (to: 'board' | 'overview' = 'board') => {
    setBusy(true);
    try {
      await api.post(`/api/practice/${sid}/finish`, {});
      refresh();
      if (to === 'overview') { nav('/overview'); return; }
      setSummary((s) => s ?? { total: state?.attempts.length || 0, rated: (state?.attempts || []).filter((a) => a.rated).length, independent: (state?.attempts || []).filter((a) => a.rated && !a.assisted).length });
      onExit();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  if (err && !state) {
    return <FullPage title="练习" sub=""><div className="stage" style={{ padding: 40 }}><EmptyState icon={<icons.IconWarn size={28} />} title="练习场读取失败" desc={err}><SecondaryButton onClick={onExit}>返回练习板</SecondaryButton></EmptyState></div></FullPage>;
  }
  if (!state) {
    return <FullPage title="练习" sub=""><div className="stage" style={{ padding: 48 }}><span className="t-secondary">恢复练习场…</span></div></FullPage>;
  }

  const modeLabel = MODE_LABEL[state.mode] || state.mode;
  const idx = question?.index ?? (state.attempts.filter((a) => a.queue_idx != null).length || state.attempts.length);
  const total = question?.total ?? state.queue.length;
  const kind = state.mode === 'mock_blind' ? 'independent' : 'assisted';
  const currentAttempt = state.attempts.find((a) => a.attempt_id === question?.attempt_id);
  const currentHinted = currentAttempt?.hinted || !!hintAnchors;
  const draftUnsubmitted = !!question && !currentAttempt?.submitted && !submittedBlock && answer.trim().length > 0;
  const leaveToOverview = () => (draftUnsubmitted ? setConfirmLeave(true) : finish('overview'));

  if (summary) {
    return (
      <div className="focus-shell">
        <div className="focus-bar">
          <span className="chip chip-ok chip-lg">本轮完成</span>
          <span className="t-secondary num">{summary.rated}/{summary.total} 已评分 · 独立样本 +{summary.independent}</span>
          <span className="chip chip-lg">{modeLabel}</span>
        </div>
        <div className="focus-col" style={{ alignItems: 'center', justifyContent: 'center', gap: 18 }}>
          <div className="t-block-title">练习已完成</div>
          <div className="t-secondary num" style={{ textAlign: 'center', lineHeight: 2 }}>
            本轮 {summary.total} 问 · 已评分 {summary.rated} · 计入独立样本 {summary.independent}
            <br />事件已落盘：掌握度在下次统计时更新（最近 5 次独立样本均值）。
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <PrimaryButton onClick={onExit}><icons.IconRefresh size={15} />回练习板</PrimaryButton>
            <SecondaryButton onClick={() => nav('/overview')}><icons.IconArrowLeft size={14} />回工作台</SecondaryButton>
            <SecondaryButton onClick={() => nav('/replay')}>去复盘看轨迹</SecondaryButton>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="focus-shell">
      <div className="focus-bar">
        <span className={`chip ${kind === 'independent' ? 'chip-ok' : 'chip-warn'} chip-lg`}>{modeLabel}{currentHinted ? '（已转辅助）' : ''}</span>
        <span className="chip chip-lg">范围 {state.queue.length} 块</span>
        <span className="num" data-testid="practice-progress" style={{ color: 'var(--d-brand-accent)', fontWeight: 600, fontSize: 13 }}>
          第 {Math.min(idx + (question ? 0 : 1), Math.max(total, 1))}/{Math.max(total, 1)} 问
        </span>
        <span className="t-secondary">独立提交才计入掌握度样本 · 提示则如实转辅助</span>
        <span style={{ flex: 1 }} />
        <GhostButton data-testid="session-back-overview" disabled={busy} onClick={leaveToOverview}><icons.IconArrowLeft size={14} />回工作台</GhostButton>
        <GhostButton disabled={busy} onClick={() => finish()}><icons.IconX size={14} />结束并退出</GhostButton>
      </div>
      <div className="focus-col">
        {err ? <div className="warn-bar">{err}</div> : null}

        {!question ? (
          <div className="stage" style={{ padding: 40, display: 'grid', placeItems: 'center' }}>
            <EmptyState icon={<icons.IconPlay size={30} />} title="准备好就开始" desc={`共 ${state.queue.length} 问。盲测在提交前不会显示任何参考。`}>
              <PrimaryButton data-testid="practice-next" disabled={busy} onClick={nextQuestion}><icons.IconPlay size={14} />出第一题</PrimaryButton>
            </EmptyState>
          </div>
        ) : (
          <>
            <div className="stage" style={{ padding: '26px 30px' }} data-testid="question-stage">
              <div className="t-caption num">{question.index ? `第 ${question.index}/${question.total} 问` : '自由提问'}{currentHinted ? ' · 已用提示（辅助）' : ''}</div>
              <h2 className="t-question" style={{ margin: '8px 0 4px' }} data-testid="question-text">{question.question_text}</h2>
              {kind === 'assisted' && question.block ? (
                <div className="chip num" style={{ marginBottom: 10 }}>{question.block.block_id} · 精读模式（参考在下方面板）</div>
              ) : null}
              {hintAnchors ? (
                <div className="hint-note" data-testid="hint-panel">
                  锚点提示（本题已标记为辅助）：{hintAnchors.anchors.map((a) => `#${a}`).join(' ')}
                  {hintAnchors.block_id ? <span className="t-caption"> · {hintAnchors.block_id}</span> : null}
                </div>
              ) : null}
              {!submittedBlock ? (
                <>
                  <textarea
                    data-testid="answer-input"
                    value={answer}
                    onChange={(e) => setAnswer(e.target.value)}
                    placeholder="写下你的回答（先自己组织，再提交对照）"
                    style={{
                      width: '100%', minHeight: 180, marginTop: 12, background: 'var(--d-surface-2)',
                      border: '1px solid var(--d-border)', borderRadius: 10, padding: '12px 14px',
                      fontSize: 16, lineHeight: 1.7, resize: 'vertical', color: 'var(--d-text)', fontFamily: 'inherit',
                    }}
                  />
                  <div style={{ display: 'flex', gap: 10, marginTop: 12, alignItems: 'center' }}>
                    <PrimaryButton data-testid="submit-answer" disabled={busy || !answer.trim()} onClick={submit}>
                      <icons.IconCheck size={15} />提交并揭示参考
                    </PrimaryButton>
                    {kind === 'independent' && !currentHinted ? (
                      <SecondaryButton data-testid="hint-button" disabled={busy} onClick={() => setConfirmHint(true)}>
                        <icons.IconSpark size={14} />要个提示（转辅助）
                      </SecondaryButton>
                    ) : null}
                    <span className="t-caption">提交前可以自由修改；提交后参考解锁</span>
                  </div>
                </>
              ) : (
                <div data-testid="reveal-panel" style={{ marginTop: 14 }}>
                  <SectionLabel mono={submittedBlock.block_id || '无命中'}>参考回答（提交后解锁）</SectionLabel>
                  {submittedBlock.body ? (
                    <pre className="t-read" style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', background: 'var(--d-surface-2)', borderRadius: 10, padding: 14, marginTop: 8 }}>{submittedBlock.body}</pre>
                  ) : (
                    <div className="hint-note" style={{ marginTop: 8 }}>本题无命中块（知识缺口——复盘时可建块或补 alias）。</div>
                  )}
                  {(submittedBlock.frontMatter?.anchors || []).length ? (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                      {submittedBlock.frontMatter!.anchors!.map((a) => <span key={a} className="chip chip-brand">{a}</span>)}
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            {submittedBlock ? (
              rated ? (
                <div className="stage" style={{ padding: '18px 24px', display: 'flex', gap: 16, alignItems: 'center' }} data-testid="result-panel">
                  <span className={`chip ${rated.assisted ? 'chip-warn' : 'chip-ok'} chip-lg`}>已记录 · {rated.assisted ? '辅助' : '独立'}</span>
                  <span className="t-secondary num">自评 {rated.score}/4{rated.assisted ? '（计入辅助掌握度，不计独立样本）' : '（计入独立样本）'}</span>
                  <span style={{ flex: 1 }} />
                  <PrimaryButton data-testid="next-question" disabled={busy} onClick={nextQuestion}><icons.IconArrowRight size={15} />下一题</PrimaryButton>
                </div>
              ) : (
                <div className="stage" style={{ padding: '18px 24px' }} data-testid="rate-panel">
                  <SectionLabel>自评（0 = 完全没答上 · 4 = 达到参考水平）</SectionLabel>
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    {[0, 1, 2, 3, 4].map((s) => (
                      <button key={s} data-testid={`rate-${s}`} className="btn btn-secondary" style={{ width: 52, fontVariantNumeric: 'tabular-nums' }} disabled={busy} onClick={() => rate(s)}>{s}</button>
                    ))}
                  </div>
                  <div className="t-caption" style={{ marginTop: 8 }}>{currentHinted ? '本题已用提示：评分将计入辅助掌握度。' : '盲测独立作答：评分计入独立样本（重复评级以最后一次为准）。'}</div>
                </div>
              )
            ) : null}
          </>
        )}
      </div>
      {confirmHint ? (
        <Modal
          title="要看提示吗？"
          onClose={() => setConfirmHint(false)}
          footer={<>
            <SecondaryButton onClick={() => setConfirmHint(false)}>取消</SecondaryButton>
            <PrimaryButton data-testid="hint-confirm" onClick={takeHint}>看锚点提示（本题转辅助）</PrimaryButton>
          </>}
        >
          <div className="warn-bar"><icons.IconWarn size={15} />提示会<b>不可逆地</b>把本题标记为辅助——即便只看锚点也不计入独立样本。这是「如实的练习记录」，不是惩罚。</div>
          <div className="t-secondary">想保持独立：合上提示，先按记忆作答再提交对照。</div>
        </Modal>
      ) : null}
      {confirmLeave ? (
        <Modal
          title="回工作台？"
          onClose={() => setConfirmLeave(false)}
          footer={<>
            <SecondaryButton onClick={() => setConfirmLeave(false)}>继续作答</SecondaryButton>
            <PrimaryButton data-testid="leave-confirm" onClick={() => { setConfirmLeave(false); finish('overview'); }}>放弃本题并回工作台</PrimaryButton>
          </>}
        >
          <div className="t-secondary">当前作答尚未提交，离开后不被记录；已评分的题不受影响，本场随即收尾。</div>
        </Modal>
      ) : null}
    </div>
  );
}

function BootOrError({ error, onRetry, title, sub }: { error: string | null; onRetry: () => void; title: string; sub: string }) {
  return (
    <FullPage title={title} sub={sub}>
      <div className="stage" style={{ padding: 48 }}>
        {error ? <EmptyState icon={<icons.IconWarn size={28} />} title="数据加载失败" desc={error}><PrimaryButton onClick={onRetry}>重试</PrimaryButton></EmptyState> : <span className="t-secondary">加载中…</span>}
      </div>
    </FullPage>
  );
}

// 练习整页无 rail（专注态；与已验收 demo 一致）
function FullPage({ title, sub, tools, children }: { title: string; sub: string; tools?: React.ReactNode; children: React.ReactNode }) {
  const nav = useNavigate();
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <header className="page-header" style={{ maxWidth: 1080, width: '100%', margin: '0 auto' }}>
        <div>
          <h1 className="page-title">{title}</h1>
          <div className="page-sub">{sub}</div>
        </div>
        <div className="page-tools">
          {tools}
          <GhostButton data-testid="back-overview" onClick={() => nav('/overview')}><icons.IconArrowLeft size={15} />回工作台</GhostButton>
        </div>
      </header>
      <div style={{ flex: 1, maxWidth: 1080, width: '100%', margin: '0 auto', padding: '0 28px 40px', display: 'flex', flexDirection: 'column', gap: 16 }}>{children}</div>
    </div>
  );
}
