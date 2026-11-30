// Practice 练习 — 沉浸式训练（无 NavigationRail，FocusBar 专注态）。
// R04：题数从真实范围派生 min(5, 可用)，无重复无空题；R09：保留语义定位/锚点辅助/真实录音入口，
// 均如实标注为原型/演示；辅助与揭示语义对齐 MVP hint.revealed；提交/评分幂等，刷新/回退不重复计数。
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { actions, useDemo, DEMO_NOW_ISO } from '../state/store';
import { MODE_KIND, buildQueue, deriveBlocks } from '../state/derive';
import { PrimaryButton, SecondaryButton, GhostButton, SectionLabel, Modal, EmptyState } from '../components/ui';
import { LogoMark } from '../components/LogoMark';
import * as icons from '../components/icons';
import { fixture } from '../data/demo';
import type { Attempt, DerivedBlock, PracticeModeId } from '../types';

const MODES = fixture.pages.practice.modes;
const SCOPES = fixture.pages.practice.scope_options;
const VOICE_LINES = [
  '我会先说评测数据的构建方式……',
  '把执行正确性和语义正确性分开定义……',
  '然后说失败归因的四类分桶和处置……',
  '最后明确实验结论的适用边界。',
];

export function PracticePage() {
  const { o, patch } = useDemo();
  const nav = useNavigate();
  const loc = useLocation();
  const [sp, setSp] = useSearchParams();
  const [mode, setMode] = useState<PracticeModeId>('recall');
  const [scope, setScope] = useState(SCOPES[0]);
  const [locatorOpen, setLocatorOpen] = useState(false);
  const blocks = useMemo(() => deriveBlocks(o), [o]);

  const urlMode = sp.get('mode') as PracticeModeId | null;
  const urlScope = sp.get('scope');
  const urlBlock = sp.get('block');

  // 深链 / URL 直达：单块或范围启动（幂等：已有活动会话不重建）
  useEffect(() => {
    if (o.activePractice || !urlMode) return;
    if (urlBlock) {
      const b = blocks.find((x) => x.id === urlBlock);
      if (!b) return;
      patch((s) => ({ ...s, activePractice: { mode: urlMode, scope: `单块 · ${b.title}`, queueIds: [b.id], idx: 0, startedAt: DEMO_NOW_ISO, note: `单块练习 · ${b.id}`, returnTo: (loc.state as { from?: string } | null)?.from } }));
    } else {
      const { queue, note } = buildQueue(urlMode, urlScope ?? '全部', blocks);
      if (queue.length === 0) return;
      patch((s) => ({ ...s, activePractice: { mode: urlMode, scope: urlScope ?? '全部', queueIds: queue.map((q) => q.id), idx: 0, startedAt: DEMO_NOW_ISO, note, returnTo: (loc.state as { from?: string } | null)?.from } }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlMode, urlScope, urlBlock, o.activePractice]);

  if (o.activePractice) return <ActiveSession />;

  // ---------------- 开始板（模式选择 + 范围 + R09 三个保留入口 + 最近练习） ----------------
  const preview = buildQueue(mode, scope, blocks);

  if (blocks.length === 0) {
    return (
      <FocusShell bar={null}>
        <EmptyState icon={<icons.IconMic size={38} />} title="还没有可练习的知识块" desc="先在工作台从简历建立种子并回答，再回来练习。">
          <PrimaryButton onClick={() => nav('/overview')}>去工作台</PrimaryButton>
        </EmptyState>
      </FocusShell>
    );
  }

  return (
    <FocusShell bar={
      <>
        <LogoMark size={22} />
        <span className="chip chip-brand chip-lg">练习 · 选择模式</span>
        <span className="t-secondary">独立模式提交后才计入掌握度样本 · 辅助模式如实标注「不计入」</span>
        <span style={{ flex: 1 }} />
        <span className="demo-tag">演示数据</span>
        <GhostButton data-testid="exit-practice" title="返回来源页（无历史则回工作台）" onClick={() => goBackOrOverview(nav)}>
          <icons.IconArrowLeft size={15} />返回
        </GhostButton>
      </>
    }>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 12 }}>
        {MODES.map((m) => {
          const on = mode === m.id;
          const indep = m.type === '独立';
          return (
            <button key={m.id} className="stage" onClick={() => setMode(m.id as PracticeModeId)}
              style={{ padding: 18, textAlign: 'left', cursor: 'pointer', borderColor: on ? 'var(--d-brand)' : undefined, background: on ? 'var(--d-brand-tint)' : undefined }}
              data-testid={`mode-${m.id}`}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 17, fontWeight: 600 }}>{m.name}</span>
                <span className={`chip ${indep ? 'chip-ok' : 'chip-warn'}`}>{m.type}</span>
              </div>
              <div className="t-secondary" style={{ marginTop: 6, minHeight: 44, lineHeight: 1.65 }}>{m.desc}</div>
              <div className="t-secondary" style={{ color: indep ? 'var(--d-ok)' : 'var(--d-warn)', fontWeight: 500 }}>{m.counts}</div>
              {m.id === 'mock' ? <div className="t-caption" style={{ marginTop: 4 }}>原型为脚本化顺序演练（非自适应 AI 面试官）</div> : null}
            </button>
          );
        })}
      </div>

      <div className="stage" style={{ padding: 18 }}>
        <SectionLabel mono={preview.note}>范围</SectionLabel>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '10px 0 14px' }}>
          {SCOPES.map((s) => (
            <button key={s} className={`chip${scope === s ? ' chip-brand' : ''}`} style={{ cursor: 'pointer' }} onClick={() => setScope(s)}>{s}</button>
          ))}
        </div>
        <div className="t-secondary num" style={{ marginBottom: 14 }}>
          本轮队列（按优先级 / 顺序派生，无重复出题）：{preview.queue.map((q) => q.id).join(' → ') || '（空）'}
        </div>
        <PrimaryButton data-testid="start-practice" disabled={preview.queue.length === 0}
          onClick={() => patch((s2) => ({ ...s2, activePractice: { mode, scope, queueIds: preview.queue.map((q) => q.id), idx: 0, startedAt: DEMO_NOW_ISO, note: preview.note } }))}>
          <icons.IconPlay size={14} />开始 · 共 {preview.queue.length} 问
        </PrimaryButton>
      </div>

      {/* R09 保留入口（如实标注，不加新 tab） */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
        <div className="panel" style={{ padding: 16 }}>
          <SectionLabel>按问题定位知识块（语义 · 演示）</SectionLabel>
          <div className="t-secondary" style={{ margin: '6px 0 10px' }}>输入一句面试问题，本地确定性匹配（无 LLM 调用）；未命中时手动选择。</div>
          <SecondaryButton onClick={() => setLocatorOpen(true)}><icons.IconSearch size={14} />打开定位器</SecondaryButton>
        </div>
        <div className="panel" style={{ padding: 16 }}>
          <SectionLabel>真实面试录音（入口说明）</SectionLabel>
          <div className="t-secondary" style={{ margin: '6px 0 10px' }}>
            生产语义（MVP <span className="mono">real_record_only</span>）：基于知情同意、默认只记录不提词——不当面试作弊器。原型<b>不启用麦克风与云端</b>。
          </div>
          <SecondaryButton disabled title="原型不启用麦克风/云端 ASR">开始真实录音（工程阶段接入）</SecondaryButton>
        </div>
      </div>

      <div className="panel" style={{ padding: 16 }}>
        <SectionLabel>最近练习</SectionLabel>
        <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
          {fixture.pages.practice.recent_sessions.map((r) => (
            <div key={r.date} className="row-card" style={{ padding: '8px 12px' }}>
              <span className="mono t-caption num" style={{ width: 92, flex: 'none' }}>{r.date}</span>
              <span style={{ flex: 1 }} className="t-secondary">{r.mode} · {r.detail}</span>
            </div>
          ))}
          {o.practiceRecords.map((r) => (
            <div key={r.id} className="row-card" style={{ padding: '8px 12px', borderColor: 'var(--d-brand)' }} data-testid="recent-practice-session">
              <span className="mono t-caption num" style={{ width: 92, flex: 'none', color: 'var(--d-brand-accent)' }}>{r.date}</span>
              <span style={{ flex: 1 }} className="t-secondary">{r.mode} · {r.detail}（本次演示）</span>
            </div>
          ))}
        </div>
      </div>

      {locatorOpen ? <SemanticLocator onClose={() => setLocatorOpen(false)} blocks={blocks} /> : null}
    </FocusShell>
  );
}

// ---------------------------------------------------------------- 进行中的会话
function ActiveSession() {
  const { o, patch } = useDemo();
  const nav = useNavigate();
  const ap = o.activePractice!;
  const blocks = useMemo(() => deriveBlocks(o), [o]);
  const block = blocks.find((b) => b.id === ap.queueIds[ap.idx]);
  const kind = MODE_KIND[ap.mode];
  const attempt = o.attempts[o.attempts.length - 1]?.blockId === block?.id && o.attempts[o.attempts.length - 1]?.state !== 'abandoned'
    ? o.attempts[o.attempts.length - 1]
    : null;
  const [draft, setDraft] = useState('');
  const [confirmExit, setConfirmExit] = useState(false);
  const [confirmHint, setConfirmHint] = useState(false);
  const [hintShown, setHintShown] = useState(false);
  const [voiceOn, setVoiceOn] = useState(false);
  const [voiceIdx, setVoiceIdx] = useState(0);
  const [saveAsV1, setSaveAsV1] = useState(false);
  const taRef = useRef<HTMLTextAreaElement>(null);

  // 进入新题：建 attempt（patch 回调内幂等：同会话同块只建一条，StrictMode 双挂载安全）
  useEffect(() => {
    if (!block) return;
    patch((s) => {
      if (s.attempts.some((a) => a.sessionKey === ap.startedAt && a.blockId === block.id)) return s;
      const id = `AT-${s.attempts.length + 1}`;
      return {
        ...s,
        attempts: [...s.attempts, {
          id, blockId: block.id, sessionKey: ap.startedAt, mode: ap.mode, scopeLabel: ap.scope, startedAt: DEMO_NOW_ISO,
          state: 'answering' as const, answer: '', hintUsed: false, referenceVersion: block.version === '—' ? '草稿' : block.version,
        }],
      };
    });
    setDraft(''); setHintShown(false); setVoiceOn(false); setVoiceIdx(0); setSaveAsV1(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [block?.id]);

  // 语音模拟：本地文本流（无云端调用）
  useEffect(() => {
    if (!voiceOn) return;
    const t = setInterval(() => {
      setVoiceIdx((i) => {
        if (i >= VOICE_LINES.length) { setVoiceOn(false); return i; }
        setDraft((d) => (d ? d + VOICE_LINES[i] : VOICE_LINES[i]));
        return i + 1;
      });
    }, 700);
    return () => clearInterval(t);
  }, [voiceOn]);

  if (!block) {
    // 队列走完 → 结束态
    return <SessionEnd />;
  }

  const dirty = attempt?.state === 'answering' && draft.trim().length > 0;
  const independent = kind.kind === 'independent' && !attempt?.hintUsed;

  const doExit = () => {
    patch((s) => ({ ...s, activePractice: null }));
    if (ap.returnTo) nav(ap.returnTo);
    else goBackOrOverview(nav);
  };

  return (
    <FocusShell bar={
      <>
        <LogoMark size={22} />
        <span className={`chip ${kind.kind === 'independent' ? 'chip-ok' : 'chip-warn'} chip-lg`}>
          {MODES.find((m) => m.id === ap.mode)?.name} · {kind.kind === 'independent' ? '独立' : '辅助'}
        </span>
        <span className="chip chip-lg">{ap.scope}</span>
        <span className="num" data-testid="practice-progress" style={{ color: 'var(--d-brand-accent)', fontWeight: 600, fontSize: 13 }}>第 {ap.idx + 1}/{ap.queueIds.length} 问</span>
        <div style={{ flex: 1, height: 4, borderRadius: 4, background: 'var(--d-surface-3)', maxWidth: 180, overflow: 'hidden' }}>
          <div style={{ width: `${((ap.idx) / ap.queueIds.length) * 100}%`, height: '100%', background: 'var(--d-brand)', transition: 'width var(--t-panel) var(--ease)' }} />
        </div>
        <span style={{ flex: 1 }} />
        <span className="demo-tag">演示数据</span>
        <GhostButton data-testid="exit-practice" title="退出练习，返回来源页（无历史则回工作台）" onClick={() => (dirty ? setConfirmExit(true) : doExit())}>退出</GhostButton>
      </>
    }>
      {/* 题目 meta + 问题 */}
      <div className="stage" style={{ padding: '26px 30px' }}>
        <div className="t-secondary num" data-testid="q-meta">
          Q{ap.idx + 1} · {block.id} · 被问 {block.k}/{block.n} · 样本 {block.samples} · {independent ? '独立作答中' : attempt?.hintUsed ? '已转辅助（不计入独立样本）' : '辅助模式'}
        </div>
        <h2 className="t-question" style={{ margin: '8px 0 4px' }}>{block.question}</h2>
        <div className="t-caption">{block.project}</div>
        {/* 锁定 chips：提交前不可见 */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 12 }}>
          {ap.mode === 'read' ? (
            <>
              <span className="chip chip-brand"><icons.IconBook size={12} />参考回答已展开（精读）</span>
              {block.anchors.map((a) => <span key={a} className="chip chip-brand">{a}</span>)}
            </>
          ) : (
            <>
              <span className="chip chip-locked"><icons.IconLock size={12} />锚点（提交后揭示）</span>
              <span className="chip chip-locked"><icons.IconLock size={12} />参考回答 {block.version === '—' ? '待首答' : block.version}（提交后揭示）</span>
              {!attempt?.hintUsed ? (
                attempt?.state === 'answering' || attempt?.state === 'revealed' ? (
                  <button className="chip chip-warn" style={{ cursor: 'pointer' }} onClick={() => setConfirmHint(true)} data-testid="hint-button">
                    <icons.IconSpark size={12} />看锚点提示（将转辅助）
                  </button>
                ) : null
              ) : (
                <span className="chip chip-warn">已用提示 · 本题不计独立样本</span>
              )}
            </>
          )}
        </div>
        {hintShown && attempt?.hintUsed ? (
          <div className="row-card" style={{ marginTop: 10, borderColor: 'var(--d-warn)', background: 'var(--d-warn-tint)' }}>
            <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="t-secondary" style={{ color: 'var(--d-warn)', fontWeight: 500 }}>锚点提示：</span>
              {block.anchors.length ? block.anchors.map((a) => <span key={a} className="chip">{a}</span>) : <span className="t-caption">（该块暂无锚点）</span>}
            </span>
          </div>
        ) : null}
      </div>

      {/* 精读模式：参考回答全文 */}
      {ap.mode === 'read' && block.hasReference ? (
        <div className="stage" style={{ padding: '18px 24px' }}>
          <SectionLabel mono={`参考回答 · ${block.version}`}>精读材料</SectionLabel>
          <p className="t-read" style={{ whiteSpace: 'pre-wrap', marginTop: 8 }}>{block.reference}</p>
        </div>
      ) : null}

      {/* 作答 / 揭示 / 评价 */}
      {!attempt || attempt.state === 'answering' ? (
        <div className="stage" style={{ padding: '18px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <SectionLabel mono={kind.mvpMode}>我的回答</SectionLabel>
          <textarea
            ref={taRef} rows={7} value={draft} data-testid="answer-input"
            onChange={(e) => setDraft(e.target.value)}
            placeholder={independent ? '不看材料，凭回忆作答（提交后揭示对照）…' : '作答中…'}
            style={{ background: 'var(--d-surface-2)', border: '1px solid var(--d-border)', borderRadius: 10, padding: '12px 14px', resize: 'vertical', lineHeight: 1.85 }}
          />
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <PrimaryButton data-testid="submit-answer" disabled={!draft.trim()} onClick={() => actions.submitAnswer(o, patch, attempt!.id, draft)}>
              提交作答
            </PrimaryButton>
            {voiceOn ? (
              <SecondaryButton data-testid="voice-stop" onClick={() => setVoiceOn(false)}><icons.IconPause size={14} />停止模拟流</SecondaryButton>
            ) : (
              <SecondaryButton data-testid="voice-start" onClick={() => { setVoiceOn(true); }}><icons.IconMic size={14} />语音输入（模拟）</SecondaryButton>
            )}
            <span className="t-caption">模拟文本流 · 云端 ASR 未接入 · 预算上限 3 元/场（示例配置，非成本承诺）</span>
          </div>
          <div className="t-caption">未提交离开将保留本题进度；提交后作答内容锁定，重看不算新尝试。</div>
        </div>
      ) : attempt.state === 'revealed' || attempt.state === 'rated' ? (
        <RevealPanel block={block} attempt={attempt} mode={ap.mode} />
      ) : null}

      {attempt?.state === 'rated' ? (
        <ResultPanel block={block} attempt={attempt} independent={independent}
          onNext={() => patch((s) => ({ ...s, activePractice: { ...ap, idx: ap.idx + 1 } }))}
          isLast={ap.idx + 1 >= ap.queueIds.length}
          saveAsV1={saveAsV1} onAskSaveV1={() => setSaveAsV1(true)}
        />
      ) : null}

      {confirmHint ? (
        <Modal title="看锚点提示？" onClose={() => setConfirmHint(false)}
          footer={<>
            <SecondaryButton onClick={() => setConfirmHint(false)}>不看，保持独立</SecondaryButton>
            <PrimaryButton data-testid="hint-confirm" onClick={() => { actions.useHint(o, patch, attempt?.id ?? ''); setHintShown(true); setConfirmHint(false); }}>看提示（本题转辅助）</PrimaryButton>
          </>}>
          <div className="t-secondary">练习途中点提示会失去本题独立资格（对齐 MVP <span className="mono">hint.revealed</span> 语义）：本次作答不计入独立样本。提交后揭示不影响独立性。</div>
        </Modal>
      ) : null}
      {confirmExit ? (
        <Modal title="退出练习？" onClose={() => setConfirmExit(false)}
          footer={<>
            <SecondaryButton onClick={() => setConfirmExit(false)}>继续作答</SecondaryButton>
            <PrimaryButton data-testid="exit-confirm" onClick={doExit}>放弃本题并退出</PrimaryButton>
          </>}>
          <div className="t-secondary">当前作答尚未提交，退出后不被记录；已评分的题不受影响。退出将返回来源页（深链进入时回来源，否则回工作台）。</div>
        </Modal>
      ) : null}
      {saveAsV1 && !block.hasReference ? (
        <Modal title="把本次作答保存为 v1 草稿？" onClose={() => setSaveAsV1(false)}
          footer={<>
            <SecondaryButton onClick={() => setSaveAsV1(false)}>不保存</SecondaryButton>
            <PrimaryButton onClick={() => {
              patch((s) => ({ ...s, blockEdits: { ...s.blockEdits, [block.id]: { reference: attempt?.answer ?? '', savedAt: DEMO_NOW_ISO } } }));
              setSaveAsV1(false);
            }}>保存为参考草稿 v1</PrimaryButton>
          </>}>
          <div className="t-secondary">该块尚无参考回答。保存后可在知识库继续打磨（版本历史会记录来源为首答草稿）。</div>
        </Modal>
      ) : null}
    </FocusShell>
  );
}

// ---------------------------------------------------------------- 揭示 + 自评
function RevealPanel({ block, attempt, mode }: { block: DerivedBlock; attempt: Attempt; mode: PracticeModeId }) {
  const { o, patch } = useDemo();
  const [checks, setChecks] = useState<boolean[]>(block.anchors.map(() => false));
  useEffect(() => { setChecks(block.anchors.map(() => false)); }, [block.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const rated = attempt.state === 'rated';

  return (
    <div className="stage" style={{ padding: '18px 24px', display: 'flex', flexDirection: 'column', gap: 14 }} data-testid="reveal-panel">
      <div className="hint-note">
        提交后揭示不影响独立性；练习途中点提示才失去独立资格{attempt.hintUsed ? <b>（本题已转辅助）</b> : null}。
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <div>
          <SectionLabel mono="锁定不可改">我的回答</SectionLabel>
          <p className="t-transcript" style={{ whiteSpace: 'pre-wrap', background: 'var(--d-surface-2)', borderRadius: 10, padding: 12, marginTop: 8 }}>{attempt.answer}</p>
        </div>
        <div>
          <SectionLabel mono={`参考回答 · ${attempt.referenceVersion}`}>参考对照</SectionLabel>
          {block.hasReference ? (
            <p className="t-transcript" style={{ whiteSpace: 'pre-wrap', background: 'var(--d-brand-tint)', borderRadius: 10, padding: 12, marginTop: 8, color: 'var(--d-text-2)' }}>{block.reference}</p>
          ) : (
            <div className="hint-note" style={{ marginTop: 8 }}>尚无参考回答（待首答）。对照意义有限——可在评分后把作答保存为 v1 草稿。</div>
          )}
        </div>
      </div>
      {block.anchors.length > 0 ? (
        <div>
          <SectionLabel mono={`${checks.filter(Boolean).length}/${block.anchors.length}`}>锚点核对（自评依据）</SectionLabel>
          <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>
            {block.anchors.map((a, i) => (
              <button key={a} className="row-card" style={{ padding: '7px 12px', cursor: 'pointer', borderColor: checks[i] ? 'var(--d-ok)' : undefined, background: checks[i] ? 'var(--d-ok-tint)' : undefined }}
                disabled={rated} onClick={() => setChecks((c) => c.map((v, j) => (j === i ? !v : v)))} data-testid={`anchor-${i}`}>
                <span style={{ color: checks[i] ? 'var(--d-ok)' : 'var(--d-text-3)' }}>{checks[i] ? <icons.IconCheck size={15} /> : <span style={{ display: 'inline-block', width: 15, height: 15, borderRadius: 4, border: '1.5px solid var(--d-border-strong)' }} />}</span>
                <span className="t-content" style={{ flex: 1, color: checks[i] ? 'var(--d-text)' : 'var(--d-text-3)' }}>{a}</span>
                <span className="t-caption">{checks[i] ? '已覆盖' : '未覆盖'}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div>
        <SectionLabel mono="0–4 五档（MVP 真实量表 · 无预填）">自评</SectionLabel>
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          {[0, 1, 2, 3, 4].map((s) => (
            <button key={s} className={`btn ${rated && attempt.rating === s ? 'btn-primary' : 'btn-secondary'}`} style={{ width: 46, justifyContent: 'center', fontVariantNumeric: 'tabular-nums' }}
              disabled={rated} data-testid={`rate-${s}`}
              onClick={() => actions.rate(o, patch, attempt.id, s, checks)}>{s}</button>
          ))}
          <span className="t-caption" style={{ alignSelf: 'center' }}>0 答不出 · 1 模糊 · 2 有框架 · 3 完整 · 4 出彩</span>
        </div>
        {rated ? <div className="t-secondary" style={{ color: 'var(--d-ok)', marginTop: 8 }}>已记录自评 {attempt.rating}（幂等：重复点击/刷新不会重复计数）</div> : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 结果卡 + 下一问
function ResultPanel({ block, attempt, independent, onNext, isLast, saveAsV1, onAskSaveV1 }: {
  block: DerivedBlock; attempt: Attempt; independent: boolean; onNext: () => void; isLast: boolean;
  saveAsV1: boolean; onAskSaveV1: () => void;
}) {
  const { o, patch } = useDemo();
  const nav = useNavigate();
  const counted = independent && typeof attempt.rating === 'number';
  const samplesBefore = block.samples - (counted ? 1 : 0);
  const samplesAfter = block.samples;

  const finish = () => {
    actions.finishPracticeSession(o, patch, {
      mode: MODE_KIND[attempt.mode].kind === 'independent' ? (attempt.mode === 'random' ? '随机抽查' : attempt.mode === 'mock' ? '模拟面试' : '主动回忆') : '精读',
      detail: `${attempt.scopeLabel} · ${attempt.rating !== undefined ? '含评分' : '未评分'}${attempt.hintUsed ? ' · 用提示(辅助)' : ''}`,
      ratings: 1,
    });
    patch((s) => ({ ...s, activePractice: null }));
    nav('/replay');
  };

  return (
    <div className="stage" style={{ padding: '18px 24px' }} data-testid="result-panel">
      <SectionLabel mono={counted ? '计入独立样本' : '不计入独立样本'}>本题结果</SectionLabel>
      {counted ? (
        <div style={{ display: 'flex', gap: 26, alignItems: 'center', margin: '10px 0' }}>
          <div className="statpair"><span className="v">{samplesBefore} → {samplesAfter}</span><span className="k">独立样本</span></div>
          <div className="statpair"><span className="v">{samplesBefore < 5 && samplesAfter >= 5 ? '解除' : samplesAfter >= 5 ? '—' : '维持'}</span><span className="k">低置信标记</span></div>
          <div className="t-secondary" style={{ flex: 1 }}>
            {samplesBefore < 5 && samplesAfter >= 5 ? '空心环 → 实心：样本达到 5。' : samplesAfter < 5 ? `样本 ${samplesAfter} 仍 <5，维持空心环。` : '样本充足。'}
            掌握度重算不在本页预估——回知识库由全部独立样本按 MVP 契约（最近 5 次均值）重算呈现。
          </div>
        </div>
      ) : (
        <div className="hint-note" style={{ margin: '10px 0' }}>
          {attempt.hintUsed ? '本题用了提示（辅助）：不计入独立样本，不改变掌握度。' : '精读/辅助模式：不计入独立样本。'}记录本身保留（Replay 可见），资格与记录分离。
        </div>
      )}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {!isLast ? (
          <PrimaryButton data-testid="next-question" onClick={onNext}>下一问 →</PrimaryButton>
        ) : (
          <PrimaryButton data-testid="finish-session" onClick={finish}>结束 · 生成练习记录</PrimaryButton>
        )}
        <SecondaryButton onClick={() => nav(`/knowledge?block=${block.id}`)}>回知识库看这块</SecondaryButton>
        {!block.hasReference && counted ? (
          <SecondaryButton onClick={onAskSaveV1}>把作答保存为 v1 草稿</SecondaryButton>
        ) : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 结束态（队列走完）
function SessionEnd() {
  const { o, patch } = useDemo();
  const nav = useNavigate();
  const ap = o.activePractice!;
  const rated = o.attempts.filter((a) => a.scopeLabel === ap.scope && a.state === 'rated');
  return (
    <FocusShell bar={<><LogoMark size={22} /><span className="chip chip-ok chip-lg">本轮完成</span><span style={{ flex: 1 }} /><span className="demo-tag">演示数据</span><GhostButton data-testid="exit-practice" onClick={() => goBackOrOverview(nav)}><icons.IconArrowLeft size={15} />返回</GhostButton></>}>
      <div className="stage" style={{ padding: 30 }}>
        <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>本轮练习完成</h2>
        <div className="t-secondary" style={{ marginBottom: 16 }}>
          {ap.note} · 评分 {rated.length} 题{rated.some((a) => a.hintUsed) ? `（其中 ${rated.filter((a) => a.hintUsed).length} 题转辅助不计入）` : ''}
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <PrimaryButton onClick={() => { actions.finishPracticeSession(o, patch, { mode: ap.mode === 'random' ? '随机抽查' : ap.mode === 'mock' ? '模拟面试' : '主动回忆', detail: `${ap.scope} · ${ap.queueIds.length} 问 · ${rated.length} 评分`, ratings: rated.length }); patch((s) => ({ ...s, activePractice: null })); nav('/replay'); }}>
            归档到复盘记录
          </PrimaryButton>
          <SecondaryButton onClick={() => { patch((s) => ({ ...s, activePractice: null })); nav('/knowledge'); }}>回知识库看变化</SecondaryButton>
        </div>
      </div>
    </FocusShell>
  );
}

// ---------------------------------------------------------------- 语义定位器（R09）
function SemanticLocator({ blocks, onClose }: { blocks: DerivedBlock[]; onClose: () => void }) {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const tokens = q.split(/[\s，。？?！!、]+/).filter((t) => t.length >= 2);
  const scored = blocks
    .map((b) => {
      const hay = `${b.title}${b.question}${b.anchors.join('')}${b.id}`;
      const score = tokens.reduce((s, t) => s + (hay.includes(t) ? 1 : 0), 0);
      return { b, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
  return (
    <Modal title="按问题定位知识块（本地确定性匹配 · 无 LLM）" onClose={onClose}>
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="粘贴一句面试问题，如：你们的评测集怎么建的？"
        style={{ background: 'var(--d-surface-2)', border: '1px solid var(--d-border)', borderRadius: 8, padding: '9px 12px', width: '100%' }} data-testid="locator-input" />
      {q && tokens.length > 0 ? (
        scored.length > 0 ? (
          <div>
            <div className="t-secondary" style={{ color: 'var(--d-ok)', marginBottom: 8 }}>命中 {scored.length} 个候选（关键词重合度排序）：</div>
            <div style={{ display: 'grid', gap: 6 }}>
              {scored.map(({ b, score }) => (
                <button key={b.id} className="row-card" style={{ cursor: 'pointer', textAlign: 'left' }} data-testid={`locator-hit-${b.id}`}
                  onClick={() => { onClose(); nav(`/practice?block=${b.id}&mode=recall`); }}>
                  <span className="mono t-caption" style={{ width: 36 }}>{b.id}</span>
                  <span style={{ flex: 1 }}>{b.title}</span>
                  <span className="chip chip-ok">重合 {score}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="warn-bar"><icons.IconWarn size={14} />无命中。语义判断留在人工/工程阶段——请手动选择：</div>
        )
      ) : null}
      <details style={{ marginTop: 4 }}>
        <summary className="t-secondary" style={{ cursor: 'pointer' }}>手动选择知识块（兜底路径）</summary>
        <div style={{ display: 'grid', gap: 6, marginTop: 8, maxHeight: 220, overflowY: 'auto' }}>
          {blocks.map((b) => (
            <button key={b.id} className="row-card" style={{ padding: '7px 12px', cursor: 'pointer', textAlign: 'left' }} onClick={() => { onClose(); nav(`/practice?block=${b.id}&mode=recall`); }}>
              <span className="mono t-caption" style={{ width: 36 }}>{b.id}</span>
              <span style={{ flex: 1, fontSize: 14 }}>{b.title}</span>
            </button>
          ))}
        </div>
      </details>
    </Modal>
  );
}

// ---------------------------------------------------------------- FocusShell
/** 退出练习的返回策略：应用内有历史 → 返回来源页；直接深链打开 → 工作台 */
function goBackOrOverview(nav: ReturnType<typeof useNavigate>) {
  if (((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0) nav(-1);
  else nav('/overview');
}

function FocusShell({ bar, children }: { bar: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="focus-shell">
      <div className="focus-bar">{bar}</div>
      <div className="focus-col">{children}</div>
    </div>
  );
}
