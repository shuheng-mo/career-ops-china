// Overview 工作台（api 模式，M1 只读）：真实 bootstrap/stats/tracker 快照派生；无虚构 KPI。
// 禁 KPI 卡墙；未知不伪造；冷启动给 CLI 建库指引（SPEC P0）。
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Page } from '../shell/PageFrame';
import { api, useStudio } from '../state/source';
import { fmtCountdown } from '../state/queue';
import { PrimaryButton, SecondaryButton, SectionLabel, StatPair, EmptyState, Modal } from '../components/ui';
import * as icons from '../components/icons';

export function OverviewPage() {
  const { ready, error, refresh, derived, stats, bootstrap, sessions, patches, nextInterview, candidateName } = useStudio();
  const nav = useNavigate();
  const [modal, setModal] = useState<'cv' | 'manual' | null>(null);

  if (!ready) {
    return (
      <Page title="工作台" sub="把下一小时花在最重要的事上。">
        {error ? (
          <div className="stage" style={{ padding: 32 }}>
            <EmptyState icon={<icons.IconWarn size={28} />} title="数据加载失败" desc={error}>
              <PrimaryButton onClick={refresh}><icons.IconRefresh size={15} />重试</PrimaryButton>
            </EmptyState>
          </div>
        ) : (
          <div className="stage" style={{ padding: 48 }}><span className="t-secondary">加载中…</span></div>
        )}
      </Page>
    );
  }

  const blocks = derived;
  const activeBlocks = blocks.filter((b) => !b.needsReview);
  const needsReview = blocks.filter((b) => b.needsReview);
  const evaluated = blocks.filter((b) => b.isEvaluated);
  const pendingPatches = patches.filter((p) => p.status === 'pending');
  const pendingSeeds = (bootstrap?.seeds || []).filter((s) => s.status === 'queued' || s.status === 'draft_ready');
  const practiceSessions = sessions.filter((s) => s.kind === 'practice').slice(0, 5);
  const ranked = blocks
    .filter((b) => b.priority !== null && b.isEvaluated && !b.needsReview)
    .sort((a, b) => (b.priority as number) - (a.priority as number))
    .slice(0, 3);

  // ---- 冷启动：无任何知识块 ----
  if (blocks.length === 0) {
    return (
      <Page title="工作台" sub={`把下一小时花在最重要的事上。${candidateName ? ` · ${candidateName}` : ''}`}>
        {modal === 'cv' ? <CvBootstrapModal onClose={() => setModal(null)} onDone={() => { setModal(null); refresh(); }} /> : null}
        {modal === 'manual' ? <ManualBlockModal onClose={() => setModal(null)} onDone={() => { setModal(null); refresh(); }} /> : null}
        <div className="stage" style={{ padding: 28, display: 'flex', gap: 28, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ flex: '1 1 420px', minWidth: 0 }}>
            <div className="t-caption">当前状态</div>
            <div className="t-block-title" style={{ margin: '4px 0 10px' }}>还没有知识块——先从简历冷启动</div>
            <div className="t-secondary" style={{ marginBottom: 14 }}>
              bootstrap 状态：<span className="mono">{bootstrap?.state ?? 'not_started'}</span> · 没有数据前不显示任何统计（不会出现虚构的掌握度、频率或倒计时）。
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <PrimaryButton data-testid="api-coldstart-cv" onClick={() => setModal('cv')}><icons.IconDoc size={15} />从简历建立（粘贴 CV）</PrimaryButton>
              <SecondaryButton data-testid="api-coldstart-manual" onClick={() => setModal('manual')}><icons.IconPencil size={14} />直接写一个问答</SecondaryButton>
              <SecondaryButton data-testid="api-coldstart-kb" onClick={() => nav('/knowledge')}>先看知识库结构</SecondaryButton>
            </div>
          </div>
          <div className="panel" style={{ flex: '1 1 380px', padding: 18 }}>
            <SectionLabel mono="LLM 深挖走 Claude Code CLI">CLI 建库（完整流程）</SectionLabel>
            <pre className="mono t-2" style={{ background: 'var(--d-surface-2)', borderRadius: 10, padding: 14, marginTop: 10, whiteSpace: 'pre-wrap', color: 'var(--d-text-2)', lineHeight: 1.9 }}>{`npm run interview:kb -- init
npm run interview:kb -- bootstrap --from cv
npm run interview:kb -- dig prepare   # 每轮 ≤5 题深挖
# Claude Code 起草后：
npm run interview:kb -- approve --file <drafts.json>`}</pre>
            <div className="t-caption" style={{ marginTop: 8 }}>已有 CV 时 bootstrap 幂等（不重复上传）；重复导入自动去重。</div>
          </div>
        </div>
      </Page>
    );
  }

  return (
    <Page title="工作台" sub={`把下一小时花在最重要的事上。${candidateName ? ` · ${candidateName}` : ''}`}>
      {/* Hero：下一场面试（tracker 快照派生；无则诚实空态） */}
      <section className="stage" style={{ padding: '22px 26px', display: 'flex', gap: 32, alignItems: 'center', flexWrap: 'wrap' }} data-testid="api-hero">
        {nextInterview ? (
          <>
            <div style={{ flex: '1 1 430px', minWidth: 0 }}>
              <div className="t-caption">下一场面试</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '3px 0 6px' }}>
                <span className="t-block-title">{nextInterview.company} · {nextInterview.round}</span>
                <span className="chip chip-brand num">{fmtCountdown(nextInterview.daysLeft)}</span>
              </div>
              <div className="num" style={{ fontSize: 22, fontWeight: 600 }}>{nextInterview.date}</div>
              <div className="t-secondary" style={{ marginTop: 2 }}>{nextInterview.role} · #{nextInterview.num}</div>
            </div>
            <div style={{ flex: '0 0 auto', display: 'flex', gap: 10 }}>
              <PrimaryButton data-testid="api-hero-interviews" onClick={() => nav(`/interviews?application=${nextInterview.num}`)}><icons.IconArrowRight size={15} />打开面试空间</PrimaryButton>
            </div>
          </>
        ) : (
          <div style={{ flex: 1 }}>
            <div className="t-caption">下一场面试</div>
            <div className="t-block-title" style={{ margin: '4px 0 6px' }}>暂无待面试安排</div>
            <div className="t-secondary">tracker 快照中没有未来日期的待定轮次（日期/状态未知的如实为空，不猜测）。</div>
          </div>
        )}
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 360px', gap: 16, alignItems: 'start' }}>
        <section className="stage" style={{ padding: '18px 22px' }}>
          <SectionLabel mono="临时公式：频率 × (1 − 掌握度)，由后端计算">最值得准备 · 优先级来自真实证据</SectionLabel>
          <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
            {ranked.length ? ranked.map((b, i) => (
              <div className="row-card" key={b.id} data-testid={`api-prep-${b.id}`}>
                <span style={{ width: 10, height: 10, borderRadius: 99, background: i === 0 ? 'var(--d-brand)' : 'var(--d-text-2)', flex: 'none' }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{b.title}</div>
                  <div className="t-secondary num">高频 {b.k}/{b.n} · 掌握 {b.mastery === null ? '未知' : `${Math.round(b.mastery * 100)}%`} · 样本 {b.samples}</div>
                </div>
                <SecondaryButton className="btn-sm" onClick={() => nav(`/knowledge?block=${encodeURIComponent(b.id)}`)}>查看</SecondaryButton>
              </div>
            )) : (
              <div className="t-secondary">
                {stats?.real_samples ? '暂无可排序的已评估块（掌握度未知不参与排序，不伪造）。' : '还没有真实面试样本：频率与优先级为空。独立练习产生样本后掌握度才会出现。'}
              </div>
            )}
          </div>
          <div className="t-caption num" style={{ marginTop: 12 }}>
            知识库快照：{blocks.length} 块 · {evaluated.length} 已评估{needsReview.length ? ` · ${needsReview.length} 待核验` : ''}{pendingPatches.length ? ` · ${pendingPatches.length} patch 待审` : ''} · 真实样本 n={stats?.real_samples ?? 0} 场
          </div>
        </section>

        <div style={{ display: 'grid', gap: 16 }}>
          <section className="panel" style={{ padding: '16px 18px' }}>
            <SectionLabel>知识库状态</SectionLabel>
            <div style={{ display: 'flex', gap: 26, marginTop: 10, flexWrap: 'wrap' }}>
              <StatPair v={activeBlocks.length} k="知识块（active）" accent />
              <StatPair v={stats?.real_samples ?? 0} k="真实面试样本" accent />
              <StatPair v={pendingSeeds.length} k="待处理种子" accent />
            </div>
            {bootstrap?.state ? <div className="t-caption num" style={{ marginTop: 8 }}>bootstrap：{bootstrap.state}</div> : null}
            {stats?.stale_reviews?.length ? <div className="t-caption" style={{ marginTop: 4, color: 'var(--d-warn)' }}>{stats.stale_reviews.length} 场复盘待重跑（纠正后失效，mastery 已排除）</div> : null}
          </section>
          {pendingPatches.length ? (
            <section className="panel" style={{ padding: '16px 18px' }} data-testid="api-panel-patches">
              <SectionLabel mono={`${pendingPatches.length}`}>待审批 patch</SectionLabel>
              <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
                {pendingPatches.map((pt) => (
                  <PatchRow key={pt.patch_id} patch={pt} onChanged={refresh} />
                ))}
              </div>
              <div className="t-caption" style={{ marginTop: 8 }}>审批流：approve 后还需 apply 才写块；apply 时重验版本（过期自动 stale，不覆盖）。</div>
            </section>
          ) : null}
          <section className="panel" style={{ padding: '16px 18px' }} data-testid="api-panel-practice">
            <SectionLabel>最近练习</SectionLabel>
            <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
              {practiceSessions.length ? practiceSessions.map((s) => (
                <div key={s.id} className="row-card" style={{ padding: '9px 12px' }}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 14 }}>{s.label}</span>
                    <span className="t-secondary num">{s.date} · {s.detail}</span>
                  </span>
                </div>
              )) : <div className="t-caption">还没有练习记录。独立练习会计入掌握度样本（练习不计入面试频率）。</div>}
            </div>
            <Link to="/practice" className="t-secondary" style={{ display: 'inline-block', marginTop: 10 }}>→ 去练习</Link>
          </section>
        </div>
      </div>
    </Page>
  );
}

// ---------------- CV 冷启动（Web，M2）：粘贴简历 → 种子 ----------------
function CvBootstrapModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [cvText, setCvText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api.post<{ added: number; seed_ids: string[] }>('/api/bootstrap/from-cv', { cv_text: cvText });
      setMsg(`✓ 已生成 ${r.added} 个新种子（共 ${r.seed_ids.length}）。回答它们即可建立知识块；重复粘贴幂等（不重复建种子）。`);
      setTimeout(onDone, 900);
    } catch (e) {
      setMsg(`✗ ${e instanceof Error ? e.message : e}`);
      setBusy(false);
    }
  };
  return (
    <Modal title="从简历建立知识库（本地解析，不上传）" onClose={onClose}
      footer={<><SecondaryButton onClick={onClose}>取消</SecondaryButton>
        <PrimaryButton data-testid="cv-go" disabled={busy || cvText.trim().length < 20} onClick={go}>生成种子</PrimaryButton></>}>
      <div className="hint-note">简历文本只在本地 server 解析（项目经历 → 种子问题）。已有种子不会重复创建；回答种子、写出参考稿后才成为可练习块。</div>
      <textarea data-testid="cv-text" rows={12} value={cvText} onChange={(e) => setCvText(e.target.value)}
        placeholder="粘贴简历全文（markdown 或纯文本均可；需含「## 项目经历」段落效果最佳）"
        style={{ width: '100%', background: 'var(--d-surface-2)', border: '1px solid var(--d-border)', borderRadius: 8, padding: 12, lineHeight: 1.7, fontFamily: 'inherit', color: 'var(--d-text)', fontSize: 15 }} />
      {msg ? <div className={msg.startsWith('✓') ? 'hint-note' : 'warn-bar'}>{msg}</div> : null}
    </Modal>
  );
}

// ---------------- 手写问答建块（M2）：不经 LLM，直接可练习 ----------------
function ManualBlockModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [question, setQuestion] = useState('');
  const [markdown, setMarkdown] = useState('## 30 秒版\n');
  const [anchors, setAnchors] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api.post<{ block_id: string }>('/api/knowledge/manual-block', {
        question, markdown, anchors: anchors.split(/[,，、\s]+/).filter(Boolean), source_label: 'web-manual',
      });
      setMsg(`✓ 已创建 ${r.block_id}（active，立即可练习）`);
      setTimeout(onDone, 900);
    } catch (e) {
      setMsg(`✗ ${e instanceof Error ? e.message : e}`);
      setBusy(false);
    }
  };
  const ta = { width: '100%', background: 'var(--d-surface-2)', border: '1px solid var(--d-border)', borderRadius: 8, padding: 12, lineHeight: 1.7, fontFamily: 'inherit', color: 'var(--d-text)', fontSize: 15 } as React.CSSProperties;
  return (
    <Modal title="直接写一个问答（claim_kind=knowledge，不触发事实闸门）" onClose={onClose} wide
      footer={<><SecondaryButton onClick={onClose}>取消</SecondaryButton>
        <PrimaryButton data-testid="manual-go" disabled={busy || !question.trim() || markdown.trim().length < 10} onClick={go}>创建知识块</PrimaryButton></>}>
      <label className="t-secondary">问题</label>
      <input data-testid="manual-question" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="例如：你们团队的评测集是怎么构建的？" style={{ ...ta, marginBottom: 10 }} />
      <label className="t-secondary">参考回答（markdown：30 秒版 / 详细版 / 技术边界 分段）</label>
      <textarea data-testid="manual-markdown" rows={10} value={markdown} onChange={(e) => setMarkdown(e.target.value)} style={{ ...ta, marginBottom: 10 }} />
      <label className="t-secondary">锚点（顿号分隔，练习时做提示用）</label>
      <input data-testid="manual-anchors" value={anchors} onChange={(e) => setAnchors(e.target.value)} placeholder="分层抽样、金标准、回归集" style={ta} />
      {msg ? <div className={msg.startsWith('✓') ? 'hint-note' : 'warn-bar'}>{msg}</div> : null}
    </Modal>
  );
}

// ---------------- patch 审批行 ----------------
function PatchRow({ patch, onChanged }: { patch: { patch_id: string; type: string; target_id: string | null; reason: string; status: string }; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const act = async (action: 'approve' | 'reject' | 'apply') => {
    setBusy(true); setMsg(null);
    try {
      await api.post(`/api/patches/${patch.patch_id}/${action}`, {});
      setMsg(action === 'apply' ? '✓ 已应用（写块 + changelog）' : `✓ 已${action === 'approve' ? '批准（待 apply）' : '拒绝（不改正文）'}`);
      onChanged();
    } catch (e) {
      setMsg(`✗ ${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="row-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <span className="chip">{patch.type}</span>
        <span className="mono t-2" style={{ flex: 1 }}>{patch.target_id || '（无目标）'}</span>
      </div>
      <div className="t-secondary">{patch.reason}</div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <SecondaryButton className="btn-sm" disabled={busy} onClick={() => act('approve')}>批准</SecondaryButton>
        <SecondaryButton className="btn-sm" disabled={busy} onClick={() => act('reject')}>拒绝</SecondaryButton>
        <PrimaryButton className="btn-sm" data-testid={`patch-apply-${patch.patch_id}`} disabled={busy} onClick={() => act('apply')}>应用</PrimaryButton>
        {msg ? <span className="t-caption">{msg}</span> : null}
      </div>
    </div>
  );
}
