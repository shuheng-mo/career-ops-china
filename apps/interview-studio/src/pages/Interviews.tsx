// Interviews 面试空间（api 模式，M1 只读）：tracker md 快照 + 本地轮次 jsonl + 真实 Pack 列表。
// 日期/状态未知如实显示「未知」；Pack 构建/冻结写入口 M3 接入。
import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Page } from '../shell/PageFrame';
import { useStudio } from '../state/source';
import { PrimaryButton, SecondaryButton, SectionLabel, EmptyState, Modal } from '../components/ui';
import { ImportTranscriptModal } from '../components/ImportTranscriptModal';
import { Md } from '../components/Md';
import * as icons from '../components/icons';
import type { PackRow } from '../api/client';
import { api } from '../state/source';

const RESULT_TONE: Record<string, string> = { 通过: 'chip-ok', 挂: 'chip-warn', 待定: 'chip-brand' };
const MODE_LABEL: Record<string, string> = { mock_assisted: '完整提词', mock_anchor: '锚点', mock_blind: '盲测', real_record_only: '真实转录', historical_import: '导入' };

// 岗位状态分色（ Interview=进行中紫 / Offer=成功绿 / Rejected·Blocked=受阻琥珀 /
// Applied·Responded=等待中蓝 / 其余中性灰）。未知状态回退基类不崩溃。
const STATUS_TONE: Record<string, string> = {
  Interview: 'chip-brand',
  Offer: 'chip-ok',
  Rejected: 'chip-warn',
  Blocked: 'chip-warn',
  Applied: 'chip-info',
  Responded: 'chip-info',
};
const STATUS_ORDER = ['Interview', 'Offer', 'Responded', 'Applied', 'Contacted', 'Evaluated', 'Blocked', 'Rejected'];

export function InterviewsPage() {
  const { ready, error, refresh, applications, packs, sessions } = useStudio();
  const nav = useNavigate();
  const [building, setBuilding] = useState<number | null>(null);
  const [importRound, setImportRound] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState('');
  const selectedNum = sp.get('application') ? Number(sp.get('application')) : null;
  const activeStatuses = new Set((sp.get('status') || '').split(',').filter(Boolean));

  const updateParams = (mut: (p: URLSearchParams) => void) => {
    const p = new URLSearchParams(sp);
    mut(p);
    setSp(p);
  };
  const toggleStatus = (s: string) => updateParams((p) => {
    const next = new Set((p.get('status') || '').split(',').filter(Boolean));
    if (next.has(s)) next.delete(s); else next.add(s);
    if (next.size) p.set('status', [...next].join(',')); else p.delete('status');
  });

  if (!ready) {
    return (
      <Page title="面试" sub="按公司组织的面试空间与 Pack。">
        <div className="stage" style={{ padding: 48 }}>
          {error ? <EmptyState icon={<icons.IconWarn size={28} />} title="数据加载失败" desc={error}><PrimaryButton onClick={refresh}>重试</PrimaryButton></EmptyState> : <span className="t-secondary">加载中…</span>}
        </div>
      </Page>
    );
  }

  const apps = applications?.applications || [];
  const rounds = applications?.rounds || [];
  const rows = apps
    .filter((a) => !q || a.company.includes(q) || a.role.includes(q) || String(a.num).includes(q))
    .filter((a) => !a.status.startsWith('SKIP') && !a.status.startsWith('Discarded'))
    .filter((a) => !activeStatuses.size || activeStatuses.has(a.status || '未知'))
    .sort((a, b) => b.num - a.num);
  // 筛选 chip 数据驱动：只列快照里实际出现的状态（固定语义序，未知垫底）
  const presentStatuses = [...new Set(apps
    .filter((a) => !a.status.startsWith('SKIP') && !a.status.startsWith('Discarded'))
    .map((a) => a.status || '未知'))]
    .sort((x, y) => {
      const ix = STATUS_ORDER.indexOf(x), iy = STATUS_ORDER.indexOf(y);
      return (ix < 0 ? 99 : ix) - (iy < 0 ? 99 : iy) || x.localeCompare(y);
    });
  const selected = apps.find((a) => a.num === selectedNum) || null;
  const selectedRounds = selectedNum ? rounds.filter((r) => r.num === selectedNum) : [];
  const selectedPacks = selectedNum ? packs.filter((p) => p.application_num === selectedNum) : [];

  if (!apps.length) {
    return (
      <Page title="面试" sub="按公司组织的面试空间与 Pack。">
        <div className="stage" style={{ flex: 1, display: 'grid', placeItems: 'center' }}>
          <EmptyState icon={<icons.IconBuilding size={40} />} title="没有可展示的申请记录" desc={applications?.snapshot_note || 'tracker 快照未找到。投递记录经 npm run interview 等既有流程维护，本页只读。'} />
        </div>
      </Page>
    );
  }

  return (
    <Page
      title="面试"
      sub={`${apps.length} 条申请记录（${applications?.snapshot_note ?? 'tracker 快照'}）`}
      tools={
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', position: 'relative' }}>
          <label className="search-input">
            <icons.IconSearch size={14} />
            <input data-testid="api-interviews-search" placeholder="搜索公司 / 岗位 / 编号" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <div style={{ position: 'relative' }}>
            <SecondaryButton
              data-testid="api-interviews-filter-button"
              className="btn-sm"
              onClick={() => setFilterOpen((v) => !v)}
            >
              <icons.IconFilter size={14} />筛选{activeStatuses.size ? ` · ${activeStatuses.size}` : ''}
              <icons.IconChevronDown size={13} />
            </SecondaryButton>
            {filterOpen ? (
              <>
                <div style={{ position: 'fixed', inset: 0, zIndex: 50 }} onClick={() => setFilterOpen(false)} />
                <div
                  className="panel"
                  style={{ position: 'absolute', right: 0, top: 'calc(100% + 8px)', width: 268, padding: 14, zIndex: 60 }}
                  data-testid="api-interviews-filter"
                >
                  <div style={{ display: 'flex', alignItems: 'center', marginBottom: 10 }}>
                    <span className="section-label">按状态筛选</span>
                    {activeStatuses.size ? (
                      <button
                        className="t-caption"
                        style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--d-brand-accent)' }}
                        data-testid="api-status-chip-全部"
                        onClick={() => updateParams((p) => p.delete('status'))}
                      >清除全部</button>
                    ) : null}
                  </div>
                  {presentStatuses.map((s) => {
                    const on = activeStatuses.has(s);
                    const count = apps.filter((a) => !a.status.startsWith('SKIP') && !a.status.startsWith('Discarded') && (a.status || '未知') === s).length;
                    return (
                      <button
                        key={s}
                        className="row-card"
                        style={{ width: '100%', textAlign: 'left', marginBottom: 6, cursor: 'pointer' }}
                        data-testid={`api-status-chip-${s}`}
                        onClick={() => toggleStatus(s)}
                      >
                        <span
                          style={{ width: 14, height: 14, borderRadius: 4, display: 'grid', placeItems: 'center', flex: 'none', border: '1px solid var(--d-border-strong)', background: on ? 'var(--d-brand)' : 'transparent' }}
                        >{on ? <icons.IconCheck size={11} /> : null}</span>
                        <span style={{ flex: 1, minWidth: 0 }}>{s}</span>
                        <span className="t-caption num">{count}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : null}
          </div>
        </div>
      }
    >
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 380px) minmax(0, 1fr)', gap: 16, flex: 1, minHeight: 0 }}>
        <div className="panel" style={{ padding: 12, overflowY: 'auto', minHeight: 0 }} data-testid="api-interviews-list">
          {rows.map((a) => (
            <button
              key={a.num}
              className={`row-card${selectedNum === a.num ? ' selected' : ''}`}
              style={{ width: '100%', textAlign: 'left', marginBottom: 8 }}
              onClick={() => updateParams((p) => p.set('application', String(a.num)))}
              data-testid={`api-app-${a.num}`}
            >
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontWeight: 600, fontSize: 15 }}>{a.company}</span>
                <span className="t-secondary">{a.role}</span>
              </span>
              <span style={{ display: 'grid', gap: 4, justifyItems: 'end' }}>
                <span className={STATUS_TONE[a.status] ? `chip ${STATUS_TONE[a.status]}` : 'chip'}>{a.status || '未知'}</span>
                <span className="t-caption num">
                  <span className="num" style={{ color: 'var(--d-brand-accent)', fontWeight: 600 }}>#{a.num}</span>
                  {' · '}{a.date || '日期未知'}
                </span>
              </span>
            </button>
          ))}
          {!rows.length ? <EmptyState title="无匹配申请" desc="换个关键词或清空状态筛选。" /> : null}
        </div>

        {selected ? (
          <div style={{ display: 'grid', gap: 16, minHeight: 0, overflowY: 'auto' }} data-testid="api-interviews-detail">
            <section className="stage" style={{ padding: '20px 24px' }}>
              <div className="t-caption">面试空间</div>
              <div className="t-block-title" style={{ margin: '3px 0 4px' }}>{selected.company} · {selected.role}</div>
              <div className="t-secondary num">#{selected.num} · {selected.date || '日期未知'} · 状态 {selected.status || '未知'}{selected.track ? ` · track ${selected.track}` : ''}</div>
              <div className="t-caption" style={{ marginTop: 8 }}>
                JD/report 详情与 CV 快照经 CLI/reports 目录维护；本页不猜测、不编造（{selected.report ? `report：${selected.report}` : 'report 未登记'}）。
              </div>
            </section>

            <section className="stage" style={{ padding: '18px 22px' }}>
              <SectionLabel mono={`${selectedRounds.length}`}>轮次记录</SectionLabel>
              {selectedRounds.length ? (
                <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
                  {selectedRounds.map((r, i) => {
                    const roundSessions = sessions.filter((s) => s.applicationNum === selectedNum && s.round === r.round);
                    return (
                      <div key={i} style={{ display: 'grid', gap: 6 }}>
                        <div className="row-card">
                          <span className={`chip ${RESULT_TONE[r.result] || ''}`}>{r.result || '未知'}</span>
                          <span style={{ flex: 1, minWidth: 0 }}>
                            <span style={{ display: 'block', fontWeight: 600 }}>{r.round}{r.format ? ` · ${r.format}` : ''}</span>
                            <span className="t-secondary num">{r.date || '日期未知'}</span>
                            {r.feedback ? <span className="t-content" style={{ display: 'block', marginTop: 2 }}>「{r.feedback}」</span> : null}
                          </span>
                          <span style={{ display: 'grid', gap: 6, justifyItems: 'stretch' }}>
                            <SecondaryButton
                              className="btn-sm"
                              data-testid={`api-round-voice-${r.round}`}
                              onClick={() => nav(`/voice?application=${selectedNum}&round=${encodeURIComponent(r.round)}`)}
                            ><icons.IconMic size={14} />实时转录</SecondaryButton>
                            <SecondaryButton
                              className="btn-sm"
                              data-testid={`api-round-import-${r.round}`}
                              onClick={() => setImportRound(r.round)}
                            ><icons.IconDoc size={14} />导入转录</SecondaryButton>
                          </span>
                        </div>
                        {roundSessions.length ? (
                          <div style={{ display: 'grid', gap: 6, paddingLeft: 14 }}>
                            {roundSessions.map((s) => (
                              <button
                                key={s.id}
                                className="row-card"
                                style={{ width: '100%', textAlign: 'left' }}
                                data-testid={`api-round-session-${r.round}`}
                                onClick={() => nav(`/replay?session=${s.id}`)}
                              >
                                <span className={`chip ${s.kind === 'real' ? 'chip-brand' : ''}`}>{(s.mode && MODE_LABEL[s.mode]) || s.mode || '会话'}</span>
                                <span style={{ flex: 1, minWidth: 0 }} className="t-secondary">{s.detail}</span>
                                <span className="t-caption num">{s.date}</span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="t-caption" style={{ paddingLeft: 14 }}>该轮次暂无转写记录——面试中用「实时转录」，或事后「导入转录」。</div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="t-secondary" style={{ marginTop: 10 }}>
                  本地无轮次记录（bitable 后端下轮次在飞书 Interviews 表，本地 jsonl 为空属预期；live 读取 M3 接入，不猜测状态）。
                </div>
              )}
            </section>

            <section className="stage" style={{ padding: '18px 22px' }}>
              <SectionLabel mono={`${selectedPacks.length}`}>Interview Pack</SectionLabel>
              <div style={{ display: 'flex', gap: 10, marginTop: 12, alignItems: 'center' }}>
                <PrimaryButton className="btn-sm" data-testid="api-pack-build" onClick={() => setBuilding(selected.num)}><icons.IconBook size={14} />构建 Pack</PrimaryButton>
                <span className="t-caption">tracker 经统一后端读取（md 本地 / bitable 需 lark 凭证）；CLI 等价：<span className="mono">pack build --application {selected.num}</span></span>
              </div>
              {selectedPacks.length ? (
                <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
                  {selectedPacks.map((p) => <PackCard key={p.pack_id} pack={p} onChanged={refresh} />)}
                </div>
              ) : (
                <div className="t-secondary" style={{ marginTop: 8 }}>尚无 Pack。</div>
              )}
            </section>
          </div>
        ) : (
          <aside className="panel" style={{ display: 'grid', placeItems: 'center' }}>
            <EmptyState icon={<icons.IconBuilding size={32} />} title="选择一个申请" desc="左侧选择公司查看轮次与 Pack。" />
          </aside>
        )}
      </div>
      {building !== null ? <BuildPackModal num={building} onClose={() => setBuilding(null)} onDone={() => { setBuilding(null); refresh(); }} /> : null}
      {importRound !== null && selectedNum ? (
        <ImportTranscriptModal
          prefill={{ application_num: selectedNum, round: importRound }}
          onClose={() => setImportRound(null)}
          onDone={() => { setImportRound(null); refresh(); }}
        />
      ) : null}
    </Page>
  );
}

function BuildPackModal({ num, onClose, onDone }: { num: number; onClose: () => void; onDone: () => void }) {
  const [round, setRound] = useState('');
  const [minutes, setMinutes] = useState('60');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api.post<{ pack: PackRow }>('/api/packs/build', {
        application_num: num, round: round || undefined, minutes: Number(minutes) || 60,
      });
      setMsg(`✓ ${r.pack.pack_id}（draft · 选块 ${r.pack.selected_blocks.length} · 硬闸门 ${r.pack.hard_gates.length}）`);
      setTimeout(onDone, 900);
    } catch (e) {
      setMsg(`✗ ${e instanceof Error ? e.message : e}`);
      setBusy(false);
    }
  };
  return (
    <Modal title={`构建 Interview Pack · #${num}`} onClose={onClose}
      footer={<><SecondaryButton onClick={onClose}>取消</SecondaryButton>
        <PrimaryButton data-testid="pack-build-go" disabled={busy} onClick={go}>构建（draft）</PrimaryButton></>}>
      <div className="hint-note">确定性编译：track 命中优先 + 优先级降序 + 预算截断；needs_review 块进硬闸门不进选块。draft 可反复重编译；冻结后不可覆盖。</div>
      <div style={{ display: 'flex', gap: 10 }}>
        <select value={round} onChange={(e) => setRound(e.target.value)} style={{ background: 'var(--d-surface-2)', border: '1px solid var(--d-border)', borderRadius: 8, padding: '8px 10px' }}>
          <option value="">轮次（可空）</option>
          {['一面', '二面', '三面', 'HR面', '终面', '笔试'].map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <input value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ''))} placeholder="准备分钟数" style={{ width: 120, background: 'var(--d-surface-2)', border: '1px solid var(--d-border)', borderRadius: 8, padding: '8px 10px' }} />
      </div>
      {msg ? <div className={msg.startsWith('✓') ? 'hint-note' : 'warn-bar'}>{msg}</div> : null}
    </Modal>
  );
}

function PackCard({ pack, onChanged }: { pack: PackRow; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [markdown, setMarkdown] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const loadMd = async () => {
    if (markdown !== null) { setMarkdown(null); return; }
    setBusy(true);
    try {
      const r = await api.get<{ markdown: string }>(`/api/packs/${pack.pack_id}`);
      setMarkdown(r.markdown);
    } catch { setMarkdown('（渲染失败）'); } finally { setBusy(false); }
  };
  const freeze = async () => {
    setBusy(true);
    try {
      await api.post(`/api/packs/${pack.pack_id}/freeze`, {});
      onChanged();
    } finally { setBusy(false); }
  };
  return (
    <div className="row-card" style={{ alignItems: 'stretch', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <span className={`chip ${pack.status === 'frozen' ? 'chip-ok' : ''}`}>{pack.status === 'frozen' ? '已冻结（快照）' : 'draft'}</span>
        <span className="mono t-2" style={{ flex: 1 }}>{pack.pack_id}</span>
        <span className="t-caption num">{pack.round || '轮次未知'} · {pack.created_at.slice(0, 10)}</span>
        <SecondaryButton className="btn-sm" onClick={() => setOpen((v) => !v)}>{open ? '收起' : '展开'}</SecondaryButton>
        {pack.status === 'draft' ? (
          <PrimaryButton className="btn-sm" data-testid={`pack-freeze-${pack.pack_id}`} disabled={busy} onClick={freeze} title="冻结后知识库变化不影响本包（块级快照）">冻结</PrimaryButton>
        ) : null}
      </div>
      <div>
        <GhostLink onClick={loadMd} busy={busy} label={markdown !== null ? '收起全文' : '阅读全文（考前一页 / 知识块 / 计划）'} />
      </div>
      {markdown !== null ? (
        <div className="panel" style={{ padding: 16, maxHeight: 420, overflowY: 'auto' }} data-testid="pack-full">
          <Md src={markdown} />
        </div>
      ) : null}
      <div className="t-secondary num">选块 {pack.selected_blocks.length} · 硬闸门 {pack.hard_gates.length} · 覆盖缺口 {pack.coverage_gaps.length} · 预算 {pack.prep_minutes} 分钟</div>
      {open ? (
        <div style={{ display: 'grid', gap: 6 }}>
          {pack.selected_blocks.map((b) => (
            <div key={b.id} className="t-content num" style={{ padding: '6px 10px', background: 'var(--d-surface-2)', borderRadius: 8 }}>
              {b.id} · rev {b.revision} · {b.estimated_minutes} 分钟 · {b.reason}
            </div>
          ))}
          {pack.hard_gates.map((g) => (
            <div key={g.id} className="warn-bar" style={{ fontSize: 12.5 }}>⛔ {g.id}：{g.reason}</div>
          ))}
          {pack.warnings.map((w, i) => <div key={i} className="t-caption">⚠ {w}</div>)}
        </div>
      ) : null}
    </div>
  );
}

function GhostLink({ onClick, busy, label }: { onClick: () => void; busy: boolean; label: string }) {
  return <button className="btn btn-ghost btn-sm" disabled={busy} onClick={onClick}>{label}</button>;
}
