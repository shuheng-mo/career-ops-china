// Knowledge 知识库（D-dark 冻结布局）：严格二维散点（X 掌握度 / Y 真实频率 k/n）。
// 纪律：mastery=null / 待核验不入图（未知≠0）；空心环=独立样本<5；频率分母=筛选范围内确认场次；
// 时间范围同时换算分子分母（无样本→未知，不以 0 分呈现）。
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Page } from '../shell/AppShellDemo';
import { useDemo } from '../state/store';
import { deriveBlocks, eligibleRealSessions } from '../state/derive';
import { PrimaryButton, SecondaryButton, GhostButton, SectionLabel, StatPair, EmptyState } from '../components/ui';
import * as icons from '../components/icons';
import { fixture } from '../data/demo';
import type { DerivedBlock } from '../types';

const RANGES = [
  { label: '近 180 天', days: 180 },
  { label: '近 90 天', days: 90 },
  { label: '近 30 天', days: 30 },
];

export function KnowledgePage() {
  const { o } = useDemo();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [search, setSearch] = useState('');
  const view = sp.get('view') === 'list' ? 'list' : 'matrix';
  const rangeIdx = Number(sp.get('range') ?? 0);
  const days = RANGES[rangeIdx]?.days ?? 180;
  const selectedId = sp.get('block');
  const editParam = sp.get('edit') === '1';

  const blocks = useMemo(() => deriveBlocks(o, { days }), [o, days]);
  const nDenom = eligibleRealSessions(o, days).length;
  const plotted = blocks.filter((b) => b.isEvaluated && b.mastery !== null && b.n > 0);
  const pendingEval = blocks.filter((b) => !b.isEvaluated && !b.needsReview && !b.origin);
  const pendingReview = blocks.filter((b) => b.needsReview);
  const newBlocks = blocks.filter((b) => b.origin && !b.isEvaluated);

  const setParam = (k: string, v: string | null) => {
    const next = new URLSearchParams(sp);
    if (v === null) next.delete(k); else next.set(k, v);
    setSp(next, { replace: true });
  };

  // ---- 冷启动 1：未建立 ----
  if (blocks.length === 0) {
    return (
      <Page title="知识库" sub="按真实证据组织的面试问题块。" tools={undefined}>
        <div className="stage" style={{ flex: 1, display: 'grid', placeItems: 'center' }}>
          <EmptyState
            icon={<icons.IconLayers size={40} />}
            title="还没有知识块"
            desc="从工作台开始：用简历建立种子，或导入参考逐字稿。没有数据时不显示矩阵或任何统计。"
          >
            <PrimaryButton onClick={() => nav('/overview')}>去工作台开始</PrimaryButton>
          </EmptyState>
        </div>
      </Page>
    );
  }

  // ---- 冷启动 2：种子已提取（无矩阵可画） ----
  const isSeedStage = o.scenario === 'seeds' || (o.addedBlocks.length > 0 && o.scenario === 'fresh');
  const hasAxes = nDenom > 0 && plotted.length > 0;
  if (isSeedStage || (!hasAxes && o.scenario !== 'experienced')) {
    const seeds = blocks;
    const firstOpen = seeds.find((b) => !b.hasReference) ?? seeds[0];
    const answered = seeds.filter((b) => b.hasReference).length;
    return (
      <Page title="知识库" sub="按真实证据组织的面试问题块。">
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 340px', gap: 16, flex: 1, minHeight: 0 }}>
          <div className="stage" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <SectionLabel mono={`${answered}/${seeds.length} 已答`}>第一题任务卡</SectionLabel>
            {firstOpen ? (
              <>
                <div className="t-block-title">{firstOpen.title}</div>
                <div className="t-secondary">{firstOpen.question}</div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <PrimaryButton onClick={() => { const n = new URLSearchParams(sp); n.set('block', firstOpen.id); n.set('edit', '1'); setSp(n, { replace: true }); }}><icons.IconPencil size={15} />回答这一题</PrimaryButton>
                </div>
              </>
            ) : (
              <div className="t-secondary">种子全部已有回答。建立首个独立样本后，掌握度才会出现。</div>
            )}
            <div className="hint-note">为什么没有矩阵：掌握度需要独立样本，频率需要确认过的真实面试。二者缺一，对应轴不成立（未知 ≠ 0 分，不画原点）。</div>
          </div>
          <div className="panel" style={{ padding: 18, overflowY: 'auto' }}>
            <SectionLabel>种子进度抽屉</SectionLabel>
            <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
              {seeds.map((s) => (
                <button key={s.id} className="row-card" style={{ padding: '9px 12px' }} onClick={() => setParam('block', s.id)}>
                  <span style={{ flex: 1, fontSize: 14 }}>{s.title}</span>
                  <span className={`chip ${s.hasReference ? 'chip-ok' : ''}`}>{s.hasReference ? '已答' : '待答题'}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
        {selectedId ? <DetailDrawer blocks={blocks} selectedId={selectedId} edit={editParam} onEdit={(v) => setParam('edit', v ? '1' : null)} onClose={() => setParam('block', null)} days={days} /> : null}
      </Page>
    );
  }

  const matches = (b: DerivedBlock) =>
    !search || b.title.includes(search) || b.project.includes(search) || b.id.includes(search.toLowerCase()) || b.question.includes(search);

  return (
    <Page
      title="知识库"
      sub={`${blocks.length} 块 · ${plotted.length} 已评估入图 · 频率分母 n=${nDenom}（${RANGES[rangeIdx].label} · 确认场次）`}
      tools={
        <>
          <label className="search-input">
            <icons.IconSearch size={14} />
            <input data-testid="kb-search" placeholder="搜索问题、项目或关键词" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <div className="seg">
            {RANGES.map((r, i) => (
              <button key={r.label} className={i === rangeIdx ? 'on' : ''} onClick={() => setParam('range', String(i))} data-testid={`range-${i}`}>{r.label}</button>
            ))}
          </div>
          <div className="seg" role="tablist" aria-label="视图">
            <button className={view === 'matrix' ? 'on' : ''} onClick={() => setParam('view', 'matrix')} data-testid="view-matrix">矩阵</button>
            <button className={view === 'list' ? 'on' : ''} onClick={() => setParam('view', 'list')} data-testid="view-list">列表</button>
          </div>
          <div className="seg" title="JD 需求（预测）需要 JD 信号接入后才可用">
            <button className="on">真实面试</button>
            <button disabled title="待接入：尚无 JD 预测信号（演示）">JD 需求（预测）</button>
          </div>
        </>
      }
    >
      <div style={{ display: 'flex', gap: 16, flex: 1, minHeight: 0 }}>
        <div className="stage" style={{ flex: 1, minWidth: 0, padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {view === 'matrix' ? (
            <KnowledgeMap
              blocks={plotted}
              all={blocks}
              selectedId={selectedId}
              onSelect={(id) => setParam('block', id === selectedId ? null : id)}
              dimFn={matches}
            />
          ) : (
            <ListView blocks={blocks} matches={matches} selectedId={selectedId} onSelect={(id) => setParam('block', id)} />
          )}
          {/* 队列条带：未评估 / 待核验不入图（未知≠0 · 低频≠删除） */}
          {(pendingEval.length > 0 || pendingReview.length > 0 || newBlocks.length > 0) && view === 'matrix' ? (
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', borderTop: '1px solid var(--d-border)', paddingTop: 12 }}>
              {newBlocks.length > 0 ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="t-caption">新收录（来源标注 · 未评估）：</span>
                  {newBlocks.map((b) => (
                    <button key={b.id} className="chip chip-brand" style={{ cursor: 'pointer' }} onClick={() => setParam('block', b.id)}>{b.id} · {b.title}</button>
                  ))}
                </div>
              ) : null}
              {pendingEval.length > 0 ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="t-caption">待评估（未入图）：</span>
                  {pendingEval.map((b) => (
                    <button key={b.id} className="chip" style={{ cursor: 'pointer' }} onClick={() => setParam('block', b.id)}>{b.id} · {b.title} · 待首答</button>
                  ))}
                </div>
              ) : null}
              {pendingReview.length > 0 ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="t-caption" style={{ color: 'var(--d-warn)' }}>待核验（未入图）：</span>
                  {pendingReview.map((b) => (
                    <button key={b.id} className="chip chip-warn" style={{ cursor: 'pointer', borderStyle: 'dashed' }} onClick={() => setParam('block', b.id)}><icons.IconWarn size={12} />{b.id} · {b.title}</button>
                  ))}
                  <span className="t-caption">未知 ≠ 0 分 · 低频不等于删除</span>
                </div>
              ) : null}
            </div>
          ) : null}
          {view === 'matrix' ? (
            <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }} className="t-caption">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 9, height: 9, borderRadius: 99, background: 'var(--d-text-2)', display: 'inline-block' }} />已评估</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 9, height: 9, borderRadius: 99, border: '2px solid var(--d-text-2)', display: 'inline-block' }} />独立样本 &lt;5</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 11, height: 11, borderRadius: 99, border: '2.5px solid var(--d-brand-accent)', display: 'inline-block' }} />选中</span>
              <span>50% 分隔为示意阈值 · 键盘：方向键移动 / Enter 选中</span>
            </div>
          ) : null}
        </div>
        {selectedId ? (
          <DetailDrawer blocks={blocks} selectedId={selectedId} edit={editParam} onEdit={(v) => setParam('edit', v ? '1' : null)} onClose={() => setParam('block', null)} days={days} />
        ) : (
          <aside style={{ width: 'var(--drawer-w)', flex: 'none' }} className="panel">
            <EmptyState icon={<icons.IconSearch size={28} />} title="选中一个知识块" desc="点击散点或列表行，查看证据、锚点与参考回答。" />
          </aside>
        )}
      </div>
    </Page>
  );
}

// ---------------------------------------------------------------- 矩阵/列表（提取至 parts/KnowledgeMap，两棵树共用）
import { KnowledgeMap, ListView } from './parts/KnowledgeMap';

// ---------------------------------------------------------------- 详情抽屉
function DetailDrawer({ blocks, selectedId, edit: editInit, onEdit, onClose, days }: {
  blocks: DerivedBlock[]; selectedId: string; edit: boolean; onEdit: (v: boolean) => void; onClose: () => void; days: number;
}) {
  const { o, patch } = useDemo();
  const nav = useNavigate();
  const b = blocks.find((x) => x.id === selectedId);
  const [edit, setEdit] = useState(editInit);
  const [draft, setDraft] = useState<{ question: string; reference: string; anchors: string } | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => { setEdit(editInit); }, [editInit, selectedId]);
  useEffect(() => {
    if (edit && !draft && b) setDraft({ question: b.question, reference: b.reference, anchors: b.anchors.join('、') });
    if (!edit) setDraft(null);
  }, [edit, b, draft]);

  if (!b) return null;

  const dirty = draft && (draft.question !== b.question || draft.reference !== b.reference || draft.anchors !== b.anchors.join('、'));

  const save = () => {
    if (!draft) return;
    patch((s) => ({
      ...s,
      blockEdits: {
        ...s.blockEdits,
        [b.id]: {
          question: draft.question,
          reference: draft.reference,
          anchors: draft.anchors.split(/[,，、\s]+/).filter(Boolean),
          savedAt: new Date().toISOString(),
        },
      },
      seedAnswered: b.origin === 'cv_seed' || o.scenario === 'seeds' ? { ...s.seedAnswered, [b.id]: true } : s.seedAnswered,
    }));
    setEdit(false);
  };

  const versions = o.versions[b.id] ?? (b.version !== '—' ? { current: b.version, history: [{ v: b.version, date: '—', event: '初始版本（演示）' }], patchStatus: 'pending' as const } : null);

  return (
    <aside className="panel" style={{ width: 'var(--drawer-w)', flex: 'none', display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="detail-drawer" aria-label={`知识块 ${b.id} 详情`}>
      <div style={{ padding: '16px 20px 0', display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className="mono t-caption">{b.id}</span>
        <span className="t-panel-title" style={{ flex: 1 }}>{b.title}</span>
        {b.origin ? <span className="chip chip-brand">{b.sourceLabel}</span> : null}
        <GhostButton aria-label="关闭详情" onClick={onClose}><icons.IconX size={15} /></GhostButton>
      </div>

      <div style={{ padding: '0 20px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14, minHeight: 0 }}>
        {b.needsReview ? (
          <div className="warn-bar" style={{ marginTop: 12 }} data-testid="fact-gate">
            <icons.IconWarn size={15} />事实待核验：两处口径冲突，核验前不进入练习、不计掌握度（不作低分处理）。
          </div>
        ) : null}
        {b.lowSample ? (
          <div className="hint-note" style={{ marginTop: 12 }}>独立样本 {b.samples} &lt; 5：掌握度为低置信读数（空心环）。</div>
        ) : null}

        {/* 统计三联 + CTA 上半屏（Round 2 冻结层级） */}
        <div style={{ display: 'flex', gap: 26, alignItems: 'flex-end', marginTop: 12 }}>
          <StatPair v={b.n > 0 ? `${b.k}/${b.n}` : '—'} k="被问（确认场次）" accent />
          <StatPair v={b.mastery === null ? '未知' : `${Math.round(b.mastery * 100)}%`} k="独立掌握度" accent />
          <StatPair v={b.samples} k="独立样本" accent />
          <span className="chip">{b.version !== '—' ? `当前 ${b.version}` : '无版本'}</span>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <PrimaryButton
            disabled={b.needsReview}
            title={b.needsReview ? '事实待核验块已锁定练习（硬闸门）' : undefined}
            data-testid="detail-practice"
            onClick={() => nav(`/practice?block=${b.id}&mode=recall`, { state: { from: `/knowledge?block=${b.id}` } })}
          ><icons.IconPlay size={14} />{b.hasReference ? '开始练习' : '首答（练习中写）'}</PrimaryButton>
          <SecondaryButton data-testid="detail-edit" onClick={() => setEdit(true)}><icons.IconPencil size={14} />{b.hasReference ? '编辑回答' : '写回答'}</SecondaryButton>
        </div>

        {edit && draft ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label className="t-secondary">问题</label>
            <textarea rows={2} value={draft.question} onChange={(e) => setDraft({ ...draft, question: e.target.value })} style={taStyle} data-testid="edit-question" />
            <label className="t-secondary">参考回答（保存后成为当前版本草稿）</label>
            <textarea rows={7} value={draft.reference} onChange={(e) => setDraft({ ...draft, reference: e.target.value })} style={taStyle} data-testid="edit-reference" />
            <label className="t-secondary">锚点（顿号分隔）</label>
            <input value={draft.anchors} onChange={(e) => setDraft({ ...draft, anchors: e.target.value })} style={{ ...taStyle, height: 34 }} data-testid="edit-anchors" />
            <div style={{ display: 'flex', gap: 10 }}>
              <PrimaryButton disabled={!dirty} onClick={save} data-testid="edit-save">保存</PrimaryButton>
              <SecondaryButton onClick={() => { if (dirty) setConfirmDiscard(true); else setEdit(false); }}>取消</SecondaryButton>
            </div>
            {confirmDiscard ? (
              <div className="warn-bar">
                有未保存修改，放弃？
                <button className="btn btn-sm btn-danger-ghost" onClick={() => { setDraft({ question: b.question, reference: b.reference, anchors: b.anchors.join('、') }); setConfirmDiscard(false); setEdit(false); }}>放弃修改</button>
                <button className="btn btn-sm btn-ghost" onClick={() => setConfirmDiscard(false)}>继续编辑</button>
              </div>
            ) : null}
          </div>
        ) : (
          <>
            <section>
              <SectionLabel>问题</SectionLabel>
              <p style={{ marginTop: 6 }}>{b.question}</p>
            </section>
            {b.anchors.length > 0 ? (
              <section>
                <SectionLabel mono={`${b.anchors.length}`}>锚点</SectionLabel>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                  {b.anchors.map((a) => <span key={a} className="chip chip-brand">{a}</span>)}
                </div>
              </section>
            ) : null}
            <section>
              <SectionLabel mono={b.version !== '—' ? `参考回答 · ${b.version}` : '参考回答'}>{b.hasReference ? '' : ''}</SectionLabel>
              {b.hasReference ? (
                <p className="t-read" style={{ marginTop: 6, whiteSpace: 'pre-wrap' }}>{b.reference}</p>
              ) : (
                <div className="hint-note">尚无参考回答（待首答）。第一次作答将成为 v1 草稿。</div>
              )}
            </section>
            {b.followUps.length > 0 ? (
              <section>
                <SectionLabel>可能的追问</SectionLabel>
                <ul className="t-secondary" style={{ marginTop: 6, paddingLeft: 18, lineHeight: 1.8 }}>
                  {b.followUps.map((f) => <li key={f}>{f}</li>)}
                </ul>
              </section>
            ) : null}
            <section>
              <SectionLabel>实战记录（只读）</SectionLabel>
              {b.k > 0 ? (
                <div className="t-secondary num" style={{ marginTop: 6 }}>
                  {b.k}/{b.n} 场确认问到 · 最近反馈：遗漏评测集口径及实验边界（澜山二面）·{' '}
                  <Link to="/replay?session=S2">查看转录</Link>
                </div>
              ) : (
                <div className="t-caption" style={{ marginTop: 6 }}>尚无被问记录（练习不计入频率）。</div>
              )}
            </section>
            <section>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowHistory((v) => !v)}>
                <icons.IconHistory size={14} />版本历史 {showHistory ? '▾' : '▸'}
              </button>
              {showHistory ? (
                <div className="t-caption" style={{ marginTop: 6, display: 'grid', gap: 4 }}>
                  {versions ? versions.history.map((h) => (
                    <div key={h.v} className="num">
                      {h.v} · {h.date} · {h.event}
                      {h.v === versions.current ? <span style={{ color: 'var(--d-brand-accent)' }}>（当前）</span> : null}
                    </div>
                  )) : <span>无版本记录。</span>}
                  {b.id === 'q01' && o.versions.q01?.patchStatus === 'pending' ? (
                    <div style={{ color: 'var(--d-warn)' }}>v3 patch 待确认（<Link to="/replay?session=S2">去复盘确认</Link>）</div>
                  ) : null}
                </div>
              ) : null}
            </section>
          </>
        )}
      </div>
    </aside>
  );
}

const taStyle: React.CSSProperties = {
  background: 'var(--d-surface-2)', border: '1px solid var(--d-border)', borderRadius: 8,
  padding: '8px 10px', resize: 'vertical', width: '100%', lineHeight: 1.7,
};
