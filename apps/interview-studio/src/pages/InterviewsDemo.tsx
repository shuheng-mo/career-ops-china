// Interviews 面试 — 公司×岗位专项工作空间。Tracker 只读同步；不写 CV；Pack 语义对齐 MVP P2。
// R05：freshness 标注来源与时间戳（演示时钟派生）；R07：申请/轮次可在无 Pack 状态下存在。
import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Page } from '../shell/AppShellDemo';
import { useDemo } from '../state/store';
import { deriveBlocks, packAgeLabel, packRows } from '../state/derive';
import { PrimaryButton, SecondaryButton, GhostButton, SectionLabel, EmptyState } from '../components/ui';
import * as icons from '../components/icons';
import { fixture } from '../data/demo';

type StatusFilter = 'all' | 'active' | 'closed';

export function InterviewsPage() {
  const { o } = useDemo();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');

  const apps = fixture.pages.applications;
  const selectedNum = Number(sp.get('application') ?? 337);
  const openPack = sp.get('pack') === '1';

  if (o.scenario !== 'experienced') {
    return (
      <Page title="面试" sub="公司 × 岗位的面试专项工作空间（Tracker 只读同步）。">
        <div className="stage" style={{ flex: 1, display: 'grid', placeItems: 'center' }}>
          <EmptyState
            icon={<icons.IconCalendar size={40} />}
            title="暂无申请记录"
            desc={<>Tracker 数据经本地 CLI 导入后只读展示（本原型未接入真实 Tracker）。<br />导入命令（演示展示，不在原型内执行）：</>}
          >
            <code className="mono t-2" style={{ background: 'var(--d-surface-2)', padding: '6px 12px', borderRadius: 8, border: '1px solid var(--d-border)' }}>
              interview tracker sync --fixtures-tracker &lt;json&gt;
            </code>
          </EmptyState>
        </div>
      </Page>
    );
  }

  const filtered = apps
    .filter((a) => (filter === 'all' ? true : filter === 'active' ? a.status === '进行中' : a.status !== '进行中'))
    .filter((a) => !search || a.company.includes(search) || a.role.includes(search) || String(a.num).includes(search));
  const sel = apps.find((a) => a.num === selectedNum) ?? filtered[0] ?? apps[0];

  if (openPack && sel?.pack) {
    return <PackDetailView num={sel.num} onBack={() => { const n = new URLSearchParams(sp); n.delete('pack'); setSp(n, { replace: true }); }} />;
  }

  return (
    <Page
      title="面试"
      sub="公司 × 岗位的面试专项工作空间 · Tracker 只读同步"
      tools={
        <>
          <label className="search-input">
            <icons.IconSearch size={14} />
            <input placeholder="搜索公司 / 岗位 / 编号" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <div className="seg">
            {([['all', '全部'], ['active', '进行中'], ['closed', '已结束']] as const).map(([k, l]) => (
              <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>
            ))}
          </div>
        </>
      }
    >
      <div style={{ display: 'flex', gap: 16, flex: 1, minHeight: 0 }}>
        {/* 左列：InterviewRow 列表 */}
        <div className="stage" style={{ width: 330, flex: 'none', padding: 12, overflowY: 'auto', display: 'grid', gap: 8, alignContent: 'start' }}>
          {filtered.map((a) => {
            const hasTranscript = a.rounds.some((r) => r.transcript);
            return (
              <button
                key={a.num}
                className={`row-card${sel?.num === a.num ? ' selected' : ''}`}
                style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4, padding: '10px 14px', textAlign: 'left' }}
                onClick={() => { const n = new URLSearchParams(sp); n.set('application', String(a.num)); n.delete('pack'); setSp(n, { replace: true }); }}
                data-testid={`app-${a.num}`}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontWeight: 600, flex: 1 }}>{a.company}</span>
                  <span className={`chip ${a.status === '进行中' ? 'chip-brand' : ''}`}>{a.status}</span>
                </div>
                <div className="t-secondary">#{a.num} · {a.role}</div>
                <div className="t-caption num" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span>{a.rounds[a.rounds.length - 1].round}</span>
                  {hasTranscript ? <span className="chip chip-ok">有转录</span> : <span className="chip">无转录</span>}
                </div>
              </button>
            );
          })}
          {filtered.length === 0 ? <EmptyState title="无匹配申请" desc="调整筛选或搜索词。" /> : null}
        </div>

        {/* 右侧详情 */}
        <div style={{ flex: 1, minWidth: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {sel ? <ApplicationDetail num={sel.num} /> : null}
        </div>
      </div>
    </Page>
  );
}

function ApplicationDetail({ num }: { num: number }) {
  const { o } = useDemo();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const blocks = useMemo(() => deriveBlocks(o), [o]);
  const app = fixture.pages.applications.find((a) => a.num === num)!;
  const pack = app.pack ?? null;
  const rows = pack ? packRows(o, blocks).filter((r) => r.block) : [];
  const freshness = pack ? packAgeLabel(pack.built_at) : null;

  return (
    <>
      <section className="stage" style={{ padding: '18px 22px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className={`chip ${app.status === '进行中' ? 'chip-brand' : ''}`}>{app.status}</span>
          <span style={{ fontSize: 19, fontWeight: 600 }}>{app.company}</span>
          <span className="t-caption num">#{app.num} · {app.location}</span>
          <span className="t-secondary" style={{ flex: 1 }}>{app.role}</span>
        </div>
        {app.jd_highlights ? (
          <>
            <div className="t-caption" style={{ margin: '10px 0 6px' }}>JD 重点（引自评估报告 Block C）</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {app.jd_highlights.map((j) => <span key={j} className="chip">{j}</span>)}
            </div>
          </>
        ) : null}

        <div className="t-caption" style={{ margin: '14px 0 8px' }}>轮次时间线</div>
        <div style={{ display: 'grid', gap: 0 }}>
          {app.rounds.map((r) => {
            const tone = r.result === '通过' ? 'var(--d-ok)' : r.result === '待面试' ? 'var(--d-brand)' : 'var(--d-text-3)';
            return (
              <div key={r.round} style={{ display: 'flex', gap: 12 }} data-testid={`round-${app.num}-${r.round}`}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 14 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 99, background: tone, flex: 'none', marginTop: 5 }} />
                  <span style={{ width: 1.5, flex: 1, background: 'var(--d-border)' }} />
                </div>
                <div style={{ flex: 1, paddingBottom: 12 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 600 }}>{r.round}</span>
                    <span className="mono t-caption num">{r.date}</span>
                    <span className="t-secondary" style={{ color: tone, fontWeight: 500 }}>{r.result}</span>
                    {r.transcript ? <span className="chip chip-ok">{r.transcript}</span> : null}
                    {r.result === '待面试' ? <span className="chip chip-brand">下一场</span> : null}
                  </div>
                  {r.feedback ? <div className="t-secondary" style={{ marginTop: 2 }}>面试官反馈：{r.feedback}</div> : null}
                  {r.note ? <div className="t-secondary" style={{ color: 'var(--d-brand-accent)', marginTop: 2 }}>{r.note}</div> : null}
                  {typeof r.transcript === 'string' && r.transcript.startsWith('S2') ? (
                    <Link to="/replay?session=S2" className="t-secondary" style={{ display: 'inline-block', marginTop: 2 }}>→ 查看转录与复盘</Link>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.2fr) minmax(0, 1fr)', gap: 16, alignItems: 'start' }}>
        {/* Interview Pack 卡（MVP P2 契约） */}
        <section className="panel" style={{ padding: '16px 18px' }}>
          {pack ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <SectionLabel mono={pack.id}>Interview Pack</SectionLabel>
                <span style={{ flex: 1 }} />
                {o.packFrozen[pack.id] ? <span className="chip chip-ok">已冻结（快照）</span> : <span className="chip">未冻结</span>}
              </div>
              <div className="t-caption num" style={{ marginBottom: 8 }}>{freshness?.label} · 来源 {pack.source}</div>
              <div style={{ display: 'grid', gap: 6, marginBottom: 10 }}>
                {rows.map((r) => (
                  <div key={r.block.id} className="row-card" style={{ padding: '7px 12px' }}>
                    <span className="mono t-caption" style={{ width: 20 }}>{r.idx}</span>
                    <span style={{ flex: 1, fontSize: 14 }}>{r.block.title}</span>
                    <span className="num t-caption">{r.block.k}/{r.block.n}</span>
                    <span className={`chip ${r.tag === '硬闸门' ? 'chip-warn' : r.tag === '优先' ? 'chip-brand' : r.tag === '待首答' ? '' : 'chip-ok'}`}
                      style={r.tag === '待首答' ? { borderStyle: 'dashed' } : undefined}>{r.tag}</span>
                  </div>
                ))}
              </div>
              <div className="t-secondary" style={{ color: 'var(--d-warn)', marginBottom: 10 }}>{pack.hard_gate}</div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <PrimaryButton data-testid="open-pack" onClick={() => { const n = new URLSearchParams(sp); n.set('pack', '1'); setSp(n, { replace: true }); }}><icons.IconBook size={15} />打开完整 Pack</PrimaryButton>
                <SecondaryButton onClick={() => nav('/practice?mode=mock&scope=星桥 Pack', { state: { from: `/interviews?application=${num}` } })}><icons.IconPlay size={13} />按 Pack 顺序练习</SecondaryButton>
              </div>
              <div className="t-caption" style={{ marginTop: 8 }}>编译命令（真实 CLI，原型仅展示不执行）：<code className="mono">interview pack build --application 337 --round 终面 --allow-real-tracker</code></div>
            </>
          ) : (
            <>
              <SectionLabel>Interview Pack</SectionLabel>
              <div className="hint-note" style={{ marginTop: 8 }} data-testid="no-pack-state">
                该申请未编译 Pack。申请与轮次来自 Tracker，可以独立存在——没有 Pack 也能浏览轮次与反馈。
              </div>
              <div className="t-caption mono" style={{ margin: '10px 0' }}>interview pack build --application {app.num} --allow-real-tracker</div>
              <SecondaryButton disabled title="原型不执行 CLI（真实流程在工程阶段接入）">编译 Pack（CLI）</SecondaryButton>
            </>
          )}
        </section>

        <div style={{ display: 'grid', gap: 16 }}>
          {/* 投递简历快照（只读） */}
          <section className="panel" style={{ padding: '16px 18px' }}>
            <SectionLabel>投递简历快照</SectionLabel>
            {app.cv_snapshot ? (
              <>
                <div className="row-card" style={{ marginTop: 10, padding: '9px 12px' }}>
                  <icons.IconDoc size={15} />
                  <span className="mono t-2" style={{ flex: 1 }}>{app.cv_snapshot.file}</span>
                  <span className="chip">只读</span>
                </div>
                <div className="t-caption" style={{ marginTop: 8 }}>系统永不反向修改 CV——快照仅用于对照「当时说了什么」。</div>
              </>
            ) : (
              <div className="t-caption" style={{ marginTop: 8 }}>无快照记录（该申请未走 PDF 流程）。</div>
            )}
          </section>
          {/* 历史轮次反馈 */}
          <section className="panel" style={{ padding: '16px 18px' }}>
            <SectionLabel>历史轮次反馈</SectionLabel>
            {app.rounds.some((r) => r.feedback) ? (
              <div style={{ marginTop: 10, display: 'grid', gap: 8 }}>
                {app.rounds.filter((r) => r.feedback).map((r) => (
                  <Link to="/replay?session=S4" key={r.round} className="row-card" style={{ textDecoration: 'none' }}>
                    <span className="mono t-caption num" style={{ width: 88, flex: 'none' }}>{r.date}</span>
                    <span className="t-content" style={{ flex: 1 }}>{r.feedback}</span>
                    <icons.IconArrowRight size={14} />
                  </Link>
                ))}
              </div>
            ) : (
              <div className="t-caption" style={{ marginTop: 8 }}>暂无书面反馈记录。无转录的轮次只有结果，不虚构内容。</div>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Pack 完整阅读视图
function PackDetailView({ num, onBack }: { num: number; onBack: () => void }) {
  const { o, patch } = useDemo();
  const nav = useNavigate();
  const blocks = useMemo(() => deriveBlocks(o), [o]);
  const app = fixture.pages.applications.find((a) => a.num === num)!;
  const pack = app.pack!;
  const rows = packRows(o, blocks);
  const frozen = !!o.packFrozen[pack.id];
  const freshness = packAgeLabel(pack.built_at);
  const hardGates = rows.filter((r) => r.tag === '硬闸门');
  const normals = rows.filter((r) => r.tag !== '硬闸门');
  const [focusIdx, setFocusIdx] = useState(0);
  const focus = normals[Math.min(focusIdx, normals.length - 1)]?.block;

  return (
    <Page
      title={`Interview Pack · ${app.company}`}
      sub={`${pack.id} · ${freshness.label}${freshness.stale ? ' · ⚠ 超过 7 天，建议重编译核对' : ''}`}
      tools={<GhostButton onClick={onBack}>← 返回面试空间</GhostButton>}
    >
      <div style={{ display: 'flex', gap: 16, flex: 1, minHeight: 0 }}>
        <div className="stage" style={{ width: 360, flex: 'none', padding: 14, overflowY: 'auto', display: 'grid', gap: 6, alignContent: 'start' }}>
          <SectionLabel mono={`${normals.length} 块 + ${hardGates.length} 硬闸门`}>顺序阅读</SectionLabel>
          {normals.map((r, i) => (
            <button key={r.block.id}
              className={`row-card${focus?.id === r.block.id ? ' selected' : ''}`}
              style={{ padding: '8px 12px', textAlign: 'left' }}
              onClick={() => setFocusIdx(i)}
              data-testid={`packrow-${r.block.id}`}
            >
              <span className="mono t-caption" style={{ width: 20 }}>{r.idx}</span>
              <span style={{ flex: 1, fontSize: 14 }}>{r.block.title}</span>
              <span className={`chip ${r.tag === '优先' ? 'chip-brand' : ''}`}>{r.tag}</span>
            </button>
          ))}
          {hardGates.length > 0 ? (
            <>
              <div className="t-secondary" style={{ color: 'var(--d-warn)', margin: '8px 0 2px', fontWeight: 500 }}>硬闸门段（事实核验前不进入练习）</div>
              {hardGates.map((r) => (
                <div key={r.block.id} className="row-card" style={{ padding: '8px 12px', borderStyle: 'dashed', borderColor: 'var(--d-warn)' }}>
                  <span className="mono t-caption" style={{ width: 20 }}>{r.idx}</span>
                  <span className="mono t-caption" style={{ width: 30 }}>{r.block.id}</span>
                  <span style={{ flex: 1, fontSize: 14 }}>{r.block.title}</span>
                  <span className="chip chip-warn">硬闸门</span>
                </div>
              ))}
            </>
          ) : null}
        </div>

        <div style={{ flex: 1, minWidth: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {focus ? (
            <section className="stage" style={{ padding: '22px 26px' }} data-testid="pack-focus">
              <div className="t-secondary num">{focus.id} · {focus.project} · 被问 {focus.k}/{focus.n} · 当前 {focus.version}</div>
              <h2 className="t-question" style={{ margin: '6px 0 4px' }}>{focus.title}</h2>
              <p className="t-transcript" style={{ marginBottom: 12 }}>{focus.question}</p>
              {focus.anchors.length > 0 ? (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
                  {focus.anchors.map((a) => <span key={a} className="chip chip-brand">{a}</span>)}
                </div>
              ) : null}
              {focus.hasReference ? (
                <p className="t-read" style={{ whiteSpace: 'pre-wrap' }}>{focus.reference}</p>
              ) : (
                <div className="hint-note">待首答：该块尚无参考回答。</div>
              )}
              {focus.followUps.length > 0 ? (
                <div className="t-secondary" style={{ marginTop: 10 }}>可能的追问：{focus.followUps.join(' / ')}</div>
              ) : null}
              <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
                <PrimaryButton onClick={() => nav(`/practice?block=${focus.id}&mode=recall&scope=星桥 Pack`, { state: { from: `/interviews?application=337&pack=1` } })}><icons.IconPlay size={14} />练习这一块</PrimaryButton>
                <SecondaryButton onClick={() => nav(`/knowledge?block=${focus.id}`)}>去知识库详情</SecondaryButton>
              </div>
            </section>
          ) : null}

          <section className="panel" style={{ padding: '16px 18px' }}>
            <SectionLabel>快照语义（对齐 MVP）</SectionLabel>
            <div className="hint-note" style={{ marginTop: 8 }}>
              {frozen ? (
                <>已冻结：内容是编译时刻的知识库快照，后续知识库变化<b>不会</b>改写本 Pack。重编译会生成新 pack id。</>
              ) : (
                <>未冻结：当前反映最新知识库状态。冻结后成为不可变快照（<code className="mono">interview pack freeze {pack.id}</code>）。</>
              )}
            </div>
            <div style={{ marginTop: 10 }}>
              {frozen ? (
                <span className="chip chip-ok"><icons.IconLock size={12} />已冻结（快照）</span>
              ) : (
                <SecondaryButton data-testid="freeze-pack" onClick={() => patch((s) => ({ ...s, packFrozen: { ...s.packFrozen, [pack.id]: true } }))}>
                  <icons.IconLock size={14} />冻结 Pack（演示动作）
                </SecondaryButton>
              )}
            </div>
          </section>
        </div>
      </div>
    </Page>
  );
}
