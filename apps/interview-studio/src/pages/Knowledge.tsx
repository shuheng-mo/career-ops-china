// Knowledge 知识库（api 模式，M1 只读）：真实 blocks/stats → 同一矩阵组件；
// 检索三态（hit/candidates/unknown）；抽屉读正文/锚点/版本（manifest）；编辑 M2 接入。
import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Page } from '../shell/PageFrame';
import { api, useStudio } from '../state/source';
import type { SearchPayload, VersionsPayload } from '../api/client';
import { KnowledgeMap, ListView } from './parts/KnowledgeMap';
import { PrimaryButton, SecondaryButton, SectionLabel, StatPair, EmptyState } from '../components/ui';
import * as icons from '../components/icons';
import { Md } from '../components/Md';
import type { DerivedBlock } from '../types';

const RANGES = [
  { label: '近 180 天', days: 180 },
  { label: '近 90 天', days: 90 },
  { label: '近 30 天', days: 30 },
];

export function KnowledgePage() {
  const { ready, error, refresh, derived, stats, bootstrap } = useStudio();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [search, setSearch] = useState('');
  const [retrieval, setRetrieval] = useState<{ q: string; state: 'loading' | 'done'; payload: SearchPayload | null } | null>(null);
  const view = sp.get('view') === 'list' ? 'list' : 'matrix';
  const selectedId = sp.get('block');

  const setParam = (k: string, v: string | null) => {
    const next = new URLSearchParams(sp);
    if (v === null) next.delete(k); else next.set(k, v);
    setSp(next, { replace: true });
  };

  const runSearch = async (q: string) => {
    setRetrieval({ q, state: 'loading', payload: null });
    try {
      const payload = await api.get<SearchPayload>(`/api/search?q=${encodeURIComponent(q)}`);
      setRetrieval({ q, state: 'done', payload });
    } catch (e) {
      setRetrieval({ q, state: 'done', payload: { decision: 'unknown', results: [], block: null } });
      void e;
    }
  };

  if (!ready) {
    return (
      <Page title="知识库" sub="按真实证据组织的面试问题块。">
        <div className="stage" style={{ padding: 48 }}>
          {error ? (
            <EmptyState icon={<icons.IconWarn size={28} />} title="数据加载失败" desc={error}>
              <PrimaryButton onClick={refresh}>重试</PrimaryButton>
            </EmptyState>
          ) : <span className="t-secondary">加载中…</span>}
        </div>
      </Page>
    );
  }

  const blocks = derived;
  const nDenom = stats?.real_samples ?? 0;
  const plotted = blocks.filter((b) => b.isEvaluated && b.mastery !== null && b.n > 0);
  const pendingEval = blocks.filter((b) => !b.isEvaluated && !b.needsReview);
  const pendingReview = blocks.filter((b) => b.needsReview);
  const queuedSeeds = (bootstrap?.seeds || []).filter((s) => s.status === 'queued');

  if (blocks.length === 0 && queuedSeeds.length === 0) {
    return (
      <Page title="知识库" sub="按真实证据组织的面试问题块。">
        <div className="stage" style={{ flex: 1, display: 'grid', placeItems: 'center' }}>
          <EmptyState icon={<icons.IconLayers size={40} />} title="还没有知识块" desc="从工作台的 CLI 指引开始：bootstrap --from cv 建立种子，或导入参考逐字稿。没有数据时不显示矩阵或任何统计。">
            <PrimaryButton onClick={() => nav('/overview')}>去工作台</PrimaryButton>
          </EmptyState>
        </div>
      </Page>
    );
  }

  // 无轴阶段：无矩阵可画（掌握度/频率轴不成立），但块列表/编辑照常可用
  const hasAxes = nDenom > 0 && plotted.length > 0;
  if (!hasAxes) {
    const firstOpen = blocks.find((b) => !b.hasReference);
    return (
      <Page title="知识库" sub={`${blocks.length} 块 · 尚无可入图数据（未知 ≠ 0 分，不画原点）`}>
        <div style={{ display: 'flex', gap: 16, flex: 1, minHeight: 0 }}>
          <div className="stage" style={{ flex: 1, minWidth: 0, padding: 24, display: 'flex', flexDirection: 'column', gap: 14, minHeight: 0 }}>
            <SectionLabel mono={`${blocks.filter((b) => b.hasReference).length}/${blocks.length} 已答`}>知识块</SectionLabel>
            {firstOpen ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }} data-testid="first-open">
                <span className="chip">待首答</span>
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{firstOpen.title}</span>
                <button className="pill-link" onClick={() => setParam('block', firstOpen.id)}>打开</button>
              </div>
            ) : null}
            <div className="hint-note">
              为什么没有矩阵：掌握度需要独立样本，频率需要确认过的真实面试。二者缺一，对应轴不成立（未知 ≠ 0 分，不画原点）。
              {stats?.note ? <br /> : null}
              {stats?.note ? stats.note : null}
              {stats?.stale_reviews?.length ? (
                <><br /><b>{stats.stale_reviews.length} 场复盘已失效</b>（review 之后又发生过角色/对齐纠正）——其 mastery 已按规则排除，需重新跑一次复盘（复盘页该场有标注）；频率不受影响（读对齐现状）。</>
              ) : null}
            </div>
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'grid', gap: 8, alignContent: 'start' }}>
              <ListView blocks={blocks} matches={() => true} selectedId={selectedId} onSelect={(id) => setParam('block', id)} />
            </div>
          </div>
          {selectedId ? <ApiDetailDrawer blockId={selectedId} blocks={blocks} onClose={() => setParam('block', null)} /> : (
          <div className="panel" style={{ width: 'var(--drawer-w)', flex: 'none', padding: 18, overflowY: 'auto' }}>
            <SectionLabel mono={`${queuedSeeds.length}`}>待答题种子</SectionLabel>
            <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
              {queuedSeeds.map((s) => (
                <div key={s.seed_id} className="row-card" style={{ padding: '9px 12px' }}>
                  <span style={{ flex: 1, fontSize: 14 }}>{s.question}</span>
                  <span className="chip">queued</span>
                </div>
              ))}
              {!queuedSeeds.length ? <div className="t-caption">无 queued 种子。深挖走 CLI dig prepare / 复盘确认后自动产生。</div> : null}
            </div>
          </div>
          )}
        </div>
      </Page>
    );
  }

  const matches = (b: DerivedBlock) =>
    !search || b.title.includes(search) || b.project.includes(search) || b.id.includes(search.toLowerCase()) || b.question.includes(search);

  return (
    <Page
      title="知识库"
      sub={`${blocks.length} 块 · ${plotted.length} 已评估入图 · 频率分母 n=${nDenom}（真实面试样本）`}
      tools={
        <>
          <form className="search-input" onSubmit={(e) => { e.preventDefault(); if (search.trim()) runSearch(search.trim()); }}>
            <icons.IconSearch size={14} />
            <input data-testid="kb-search" placeholder="输入面试问题，回车语义定位" value={search} onChange={(e) => setSearch(e.target.value)} />
          </form>
          <div className="seg" role="tablist" aria-label="视图">
            <button className={view === 'matrix' ? 'on' : ''} onClick={() => setParam('view', 'matrix')} data-testid="view-matrix">矩阵</button>
            <button className={view === 'list' ? 'on' : ''} onClick={() => setParam('view', 'list')} data-testid="view-list">列表</button>
          </div>
        </>
      }
    >
      {retrieval ? (
        <div className="stage" style={{ padding: '12px 18px' }} data-testid="api-search-result">
          {retrieval.state === 'loading' ? <span className="t-secondary">检索中…</span> : retrieval.payload?.decision === 'hit' && retrieval.payload.block ? (
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <span className="chip chip-ok">命中</span>
              <button className="pill-link" onClick={() => setParam('block', retrieval.payload!.block!.block_id)}>{retrieval.payload.block.block_id} · 打开</button>
            </div>
          ) : retrieval.payload?.decision === 'candidates' ? (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="chip">候选（人工确认）</span>
              {retrieval.payload.results.map((r) => (
                <button key={r.blockId} className="chip" style={{ cursor: 'pointer' }} onClick={() => setParam('block', r.blockId)}>{r.blockId} · {Math.round(r.score * 100) / 100}</button>
              ))}
            </div>
          ) : (
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <span className="chip">未知问题</span>
              <span className="t-secondary">知识库未覆盖——复盘后可补 alias（patch）或建新块。不强行对齐。</span>
            </div>
          )}
        </div>
      ) : null}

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
          {(pendingEval.length > 0 || pendingReview.length > 0) && view === 'matrix' ? (
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', borderTop: '1px solid var(--d-border)', paddingTop: 12 }}>
              {pendingEval.length > 0 ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="t-caption">待评估（未入图）：</span>
                  {pendingEval.map((b) => (
                    <button key={b.id} className="chip" style={{ cursor: 'pointer' }} onClick={() => setParam('block', b.id)}>{b.id} · {b.title}</button>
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
        </div>
        {selectedId ? (
          <ApiDetailDrawer blockId={selectedId} blocks={blocks} onClose={() => setParam('block', null)} />
        ) : (
          <aside style={{ width: 'var(--drawer-w)', flex: 'none' }} className="panel">
            <EmptyState icon={<icons.IconSearch size={28} />} title="选中一个知识块" desc="点击散点或列表行，查看锚点、参考回答与版本。" />
          </aside>
        )}
      </div>
    </Page>
  );
}

function ApiDetailDrawer({ blockId, blocks, onClose }: { blockId: string; blocks: DerivedBlock[]; onClose: () => void }) {
  const b = blocks.find((x) => x.id === blockId);
  const { refresh } = useStudio();
  const [versions, setVersions] = useState<VersionsPayload | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [verError, setVerError] = useState<string | null>(null);
  const [full, setFull] = useState<{ frontMatter: Record<string, unknown>; body: string; revision: number } | null>(null);
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState<{ question: string; reference: string; anchors: string } | null>(null);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [snapContent, setSnapContent] = useState<{ revision: number; content: string } | null>(null);

  const loadFull = React.useCallback(() => {
    api.get<{ frontMatter: Record<string, unknown>; body: string }>(`/api/blocks/${encodeURIComponent(blockId)}`)
      .then((r) => setFull({ frontMatter: r.frontMatter, body: r.body, revision: Number(r.frontMatter.revision) }))
      .catch((e: Error) => setSaveMsg(`读取失败：${e.message}`));
  }, [blockId]);

  const loadVersions = React.useCallback(() => {
    api.get<VersionsPayload>(`/api/blocks/${encodeURIComponent(blockId)}/versions`)
      .then(setVersions)
      .catch((e: Error) => setVerError(e.message));
  }, [blockId]);

  React.useEffect(() => {
    setVersions(null); setVerError(null); setFull(null); setEdit(false); setSaveMsg(null); setSnapContent(null);
    loadVersions();
    loadFull();
  }, [blockId, loadFull, loadVersions]);

  if (!b) return null;

  const startEdit = () => {
    if (!full) return;
    const fm = full.frontMatter as { questions?: string[]; anchors?: string[] };
    setDraft({
      question: (fm.questions || [])[0] || b.question,
      reference: full.body,
      anchors: (fm.anchors || []).join('、'),
    });
    setEdit(true);
  };

  const save = async () => {
    if (!full || !draft) return;
    setBusy(true); setSaveMsg(null);
    try {
      const fm = { ...full.frontMatter } as { questions?: string[]; anchors?: string[] };
      fm.questions = [draft.question, ...(fm.questions || []).slice(1)];
      fm.anchors = draft.anchors.split(/[,，、\s]+/).filter(Boolean);
      await api.post(`/api/blocks/${encodeURIComponent(blockId)}`, {
        frontMatter: fm, body: draft.reference, expected_revision: full.revision,
      });
      setEdit(false); setSaveMsg(null);
      loadFull();
      loadVersions();
      refresh();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setSaveMsg(msg.includes('REVISION_CONFLICT') || msg.includes('已被修改') ? '冲突：块已被别处修改，正在重新加载最新版…' : `保存失败：${msg}`);
      loadFull();
    } finally {
      setBusy(false);
    }
  };

  const viewSnapshot = async (revision: number) => {
    try {
      const r = await api.get<{ content: string }>(`/api/blocks/${encodeURIComponent(blockId)}/versions/${revision}`);
      setSnapContent({ revision, content: r.content });
    } catch (e) {
      setSnapContent({ revision, content: `（读取失败：${e instanceof Error ? e.message : e}）` });
    }
  };
  return (
    <aside className="panel" style={{ width: 'var(--drawer-w)', flex: 'none', display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="detail-drawer" aria-label={`知识块 ${b.id} 详情`}>
      <div style={{ padding: '16px 20px 0', display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="mono t-caption" style={{ overflowWrap: 'anywhere' }}>{b.id}</span>
          <span className="t-panel-title">{b.title}</span>
        </div>
        <button className="btn btn-ghost" aria-label="关闭详情" onClick={onClose}><icons.IconX size={15} /></button>
      </div>
      <div style={{ padding: '0 20px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14, minHeight: 0 }}>
        {b.needsReview ? (
          <div className="warn-bar" style={{ marginTop: 12 }} data-testid="fact-gate">
            <icons.IconWarn size={15} />事实待核验：核验前不进入练习、不计掌握度（不作低分处理）。
          </div>
        ) : null}
        {b.lowSample ? <div className="hint-note" style={{ marginTop: 12 }}>独立样本 {b.samples} &lt; 5：掌握度为低置信读数（空心环）。</div> : null}
        <div style={{ display: 'flex', gap: 26, alignItems: 'flex-end', marginTop: 12 }}>
          <StatPair v={b.n > 0 ? `${b.k}/${b.n}` : '—'} k="被问（确认场次）" accent />
          <StatPair v={b.mastery === null ? '未知' : `${Math.round(b.mastery * 100)}%`} k="独立掌握度" accent />
          <StatPair v={b.samples} k="独立样本" accent />
          <span className="chip">{b.version}</span>
        </div>
        <section>
          <SectionLabel>问题</SectionLabel>
          <p style={{ marginTop: 6 }}>{b.question || '（无登记问句）'}</p>
          {b.aliases && b.aliases.length > 0 ? (
            <div className="t-caption" style={{ marginTop: 4 }}>同义问法 {b.aliases.length} 条（alias 检索可用）</div>
          ) : null}
        </section>
        {b.anchors.length > 0 ? (
          <section>
            <SectionLabel mono={`${b.anchors.length}`}>锚点</SectionLabel>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
              {b.anchors.map((a) => <span key={a} className="chip chip-brand">{a}</span>)}
            </div>
          </section>
        ) : null}
        {edit && draft ? (
          <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label className="t-secondary">问题</label>
            <textarea rows={2} value={draft.question} onChange={(e) => setDraft({ ...draft, question: e.target.value })} style={taStyle} />
            <label className="t-secondary">参考回答（保存 = 新 revision，旧版自动快照）</label>
            <textarea rows={10} value={draft.reference} onChange={(e) => setDraft({ ...draft, reference: e.target.value })} style={taStyle} />
            <label className="t-secondary">锚点（顿号分隔）</label>
            <input value={draft.anchors} onChange={(e) => setDraft({ ...draft, anchors: e.target.value })} style={{ ...taStyle, height: 34 }} />
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <PrimaryButton data-testid="edit-save" disabled={busy} onClick={save}>保存（基于 rev {full?.revision}）</PrimaryButton>
              <SecondaryButton onClick={() => setEdit(false)}>取消</SecondaryButton>
              {saveMsg ? <span className="t-caption" style={{ color: 'var(--d-warn)' }}>{saveMsg}</span> : null}
            </div>
          </section>
        ) : (
          <section>
            <SectionLabel mono={b.version}>参考回答</SectionLabel>
            {b.hasReference ? (
              <div className="t-read" style={{ marginTop: 6 }} data-testid="reference-body"><Md src={b.reference} /></div>
            ) : (
              <div className="hint-note">尚无参考回答（待首答）。</div>
            )}
            <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
              <SecondaryButton data-testid="detail-edit" onClick={startEdit}><icons.IconPencil size={14} />{b.hasReference ? '编辑回答' : '写回答'}</SecondaryButton>
            </div>
          </section>
        )}
        <section>
          <button className="btn btn-ghost btn-sm" onClick={() => setShowHistory((v) => !v)}>
            <icons.IconHistory size={14} />版本历史 {showHistory ? '▾' : '▸'}
          </button>
          {showHistory ? (
            <div className="t-caption" style={{ marginTop: 6, display: 'grid', gap: 4 }}>
              {verError ? <span style={{ color: 'var(--d-warn)' }}>版本读取失败：{verError}</span> : null}
              {versions ? versions.versions.slice().reverse().map((v) => (
                <div key={v.revision} className="num" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span>
                    rev {v.revision} · {v.updated_at.slice(0, 10)} · {v.status ?? '—'}{v.revision === versions.current_revision ? <span style={{ color: 'var(--d-brand-accent)' }}>（当前）</span> : null}
                    {!v.has_snapshot ? <span className="t-caption"> · 历史正文不可用（快照自 M2 起保存，不补造）</span> : null}
                  </span>
                  {v.has_snapshot && v.revision !== versions.current_revision ? (
                    <button className="btn btn-ghost btn-sm" onClick={() => viewSnapshot(v.revision)}>查看快照</button>
                  ) : null}
                </div>
              )) : !verError ? <span>读取中…</span> : null}
              {snapContent ? (
                <div style={{ marginTop: 8 }}>
                  <SectionLabel mono={`rev ${snapContent.revision} 快照（只读）`}>历史正文</SectionLabel>
                  <pre className="t-read" style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', background: 'var(--d-surface-2)', borderRadius: 10, padding: 12, marginTop: 6 }}>{snapContent.content}</pre>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>
        <section>
          <div className="t-caption">实战记录（只读）</div>
          {b.k > 0 ? (
            <div className="t-secondary num" style={{ marginTop: 6 }}>{b.k}/{b.n} 场确认问到（练习不计入频率）。</div>
          ) : (
            <div className="t-caption" style={{ marginTop: 6 }}>尚无被问记录。</div>
          )}
        </section>
      </div>
    </aside>
  );
}

const taStyle: React.CSSProperties = {
  background: 'var(--d-surface-2)', border: '1px solid var(--d-border)', borderRadius: 8,
  padding: '8px 10px', resize: 'vertical', width: '100%', lineHeight: 1.7, color: 'var(--d-text)', fontFamily: 'inherit',
};
