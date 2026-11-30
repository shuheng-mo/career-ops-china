// Overview 工作台 — 行动导向（DESIGN.md §4）。禁 KPI 卡墙与综合准备度分（fixture anti_kpi）。
// R01：优先级 = 频率 × (1 − 掌握度)（临时公式，界面标注）；R02：CTA 直达确切实体；
// R05：倒计时由演示时钟派生；R07：冷启动区分「参考逐字稿导入（仅知识）」与真实转录（复盘页）。
import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Page } from '../shell/AppShellDemo';
import { useDemo } from '../state/store';
import { deriveBlocks, deriveNewQuestions, nextInterview, overviewPriorityRows, packRows, fmtCountdown } from '../state/derive';
import { PrimaryButton, SecondaryButton, SectionLabel, StatPair, EmptyState, Modal } from '../components/ui';
import * as icons from '../components/icons';
import { DEMO_CV, DEMO_SCRIPT, SEED_BLOCK_IDS, seedBlocks } from '../data/demo';
import { DEMO_NOW_ISO } from '../state/store';

export function OverviewPage() {
  const { o, patch } = useDemo();
  const nav = useNavigate();
  const blocks = useMemo(() => deriveBlocks(o), [o]);
  const next = nextInterview(o);
  const { ranked: rankedAll, firstAnswer } = overviewPriorityRows(o, blocks);
  const ranked = rankedAll.slice(0, 2); // SPEC §5：q01/q03 练习 + q08 待首答（R01 公式排序取前二）
  const newQs = deriveNewQuestions(o).filter((q) => q.uiStatus === 'pending' || q.uiStatus === 'deferred');
  const [modal, setModal] = useState<'cv' | 'script' | null>(null);

  const evaluated = blocks.filter((b) => b.isEvaluated);
  const pendingEval = blocks.filter((b) => !b.isEvaluated && !b.needsReview);
  const reviewBlocks = blocks.filter((b) => b.needsReview);
  const isSeedStage = o.scenario === 'seeds'
    || (blocks.length > 0 && next === null && evaluated.length === 0 && !blocks.some((b) => b.id.startsWith('q')));

  // ---- 冷启动：未建立（fresh 且尚无任何块）----
  if (o.scenario === 'fresh' && blocks.length === 0) {
    return (
      <Page title="工作台" sub="把下一小时花在最重要的事上。">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14, maxWidth: 980 }}>
          <ColdEntry
            icon={<icons.IconDoc size={22} />}
            title="从简历建立面试知识库"
            desc="本地解析简历（演示：虚构 CV），提取项目种子问题，先答题再谈统计。"
            onClick={() => setModal('cv')}
            primary
          />
          <ColdEntry
            icon={<icons.IconBook size={22} />}
            title="导入参考逐字稿 / 笔记"
            desc="把复习笔记变成知识块。仅生成知识，不计入任何面试频率（真实转录请去复盘页导入）。"
            onClick={() => setModal('script')}
          />
          <ColdEntry
            icon={<icons.IconLayers size={22} />}
            title="先逛知识库"
            desc="跳过初始化直接浏览界面结构。"
            onClick={() => nav('/knowledge')}
          />
        </div>
        <div className="hint-note" style={{ maxWidth: 720 }}>
          没有真实数据前不显示任何统计——不会出现虚构的掌握度、频率或倒计时。
        </div>
        {modal === 'cv' ? <CvSeedModal onClose={() => setModal(null)} /> : null}
        {modal === 'script' ? <ScriptImportModal onClose={() => setModal(null)} /> : null}
      </Page>
    );
  }

  // ---- 冷启动：种子阶段（seeds / journey A 建立后）----
  if (isSeedStage) {
    const seeds = blocks.filter((b) => b.origin === 'cv_seed' || o.scenario === 'seeds');
    const firstOpen = seeds.find((b) => !b.hasReference) ?? seeds[0];
    const answered = seeds.filter((b) => b.hasReference).length;
    return (
      <Page title="工作台" sub="把下一小时花在最重要的事上。">
        <div className="stage" style={{ padding: 26, display: 'flex', gap: 28, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 380px', minWidth: 0 }}>
            <div className="t-caption">第一件事</div>
            <div className="t-block-title" style={{ margin: '4px 0 10px' }}>
              {firstOpen ? <>回答第一个种子问题：{firstOpen.title}</> : '种子已全部回答，去练习建立首个独立样本'}
            </div>
            <div className="t-secondary">种子进度 <span className="num" style={{ fontWeight: 600 }}>{answered}/{seeds.length}</span> · 回答不产生掌握度，独立练习才会产生样本</div>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            {firstOpen ? (
              <PrimaryButton onClick={() => nav(`/knowledge?block=${firstOpen.id}&edit=1`)}><icons.IconPencil size={15} />答第一题</PrimaryButton>
            ) : (
              <PrimaryButton onClick={() => nav('/practice?mode=recall&scope=全部 · 9 块')}><icons.IconPlay size={14} />开始独立练习</PrimaryButton>
            )}
            <SecondaryButton onClick={() => nav('/knowledge')}>看知识库</SecondaryButton>
          </div>
        </div>
        <div className="hint-note" style={{ maxWidth: 720 }}>此阶段没有真实面试记录：频率与倒计时不会出现，直到你确认过对齐的真实转录（复盘页）。</div>
      </Page>
    );
  }

  // ---- 有块缺实战（no_assessments）----
  if (next === null) {
    return (
      <Page title="工作台" sub="把下一小时花在最重要的事上。">
        <div className="stage" style={{ padding: 26 }}>
          <div className="t-caption">当前状态</div>
          <div className="t-block-title" style={{ margin: '4px 0 10px' }}>有回答、缺实战：还没有任何真实面试样本</div>
          <div className="t-secondary" style={{ marginBottom: 14 }}>
            知识块 <span className="num">{blocks.length}</span> · 已有回答 <span className="num">{blocks.filter((b) => b.hasReference).length}</span> · 独立样本 <span className="num">0</span>（掌握度全部未知，不以 0 分显示）
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <PrimaryButton onClick={() => nav('/practice')}><icons.IconPlay size={14} />做一次独立练习</PrimaryButton>
            <SecondaryButton onClick={() => nav('/replay')}><icons.IconHistory size={15} />导入真实转录（复盘确认后计入频率）</SecondaryButton>
          </div>
        </div>
      </Page>
    );
  }

  // ---- 完整演示（experienced）----
  const { app, round, daysLeft, weekday } = next;
  const rows = packRows(o, blocks);
  const passedCount = rows.filter((r) => r.tag === '已过' || r.tag === '优先').length;
  const fb = o.scenario === 'experienced' ? fixture_fb() : null;

  return (
    <Page
      title="工作台"
      sub="把下一小时花在最重要的事上。"
      tools={
        newQs.length > 0 ? (
          <Link to="/replay?newq=1" className="pill-link" data-testid="newq-pill">
            <icons.IconSpark size={14} />
            {newQs.filter((q) => q.uiStatus === 'pending').length} 条新问题待确认
          </Link>
        ) : undefined
      }
    >
      {/* Hero：下一场面试（R02：CTA 直达；R05：倒计时派生） */}
      <section className="stage" style={{ padding: '22px 26px', display: 'flex', gap: 32, alignItems: 'center', flexWrap: 'wrap' }} data-testid="hero-next">
        <div style={{ flex: '1 1 430px', minWidth: 0 }}>
          <div className="t-caption">下一场面试</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '3px 0 6px' }}>
            <span className="t-block-title">{app.company} · {round.round}</span>
            <span className="chip chip-brand">{fmtCountdown(daysLeft)}<span style={{ fontWeight: 400 }}>（时钟派生）</span></span>
          </div>
          <div className="num" style={{ fontSize: 22, fontWeight: 600, letterSpacing: '0.01em' }}>{round.date.split(' ')[0].slice(5)}（{weekday}）14:00</div>
          <div className="t-secondary" style={{ marginTop: 2 }}>· {app.location} · #{app.num}</div>
          <div className="t-secondary num" style={{ marginTop: 8 }}>
            一面 11-12 通过 · 二面 11-20 通过（已复盘）· 转录 42 段
          </div>
        </div>
        <div style={{ flex: '0 0 auto', textAlign: 'right' }}>
          <div className="t-caption mono">INTERVIEW PACK · {app.pack!.id}</div>
          <div className="t-secondary" style={{ margin: '2px 0 8px' }}>覆盖 <span className="num">9/9</span> 块 · 已过 <span className="num">{passedCount}</span> · {o.packFrozen[app.pack!.id] ? '已冻结（快照）' : '未冻结'}</div>
          <div style={{ display: 'flex', gap: 5, justifyContent: 'flex-end', marginBottom: 10 }} aria-label="Pack 覆盖点阵">
            {rows.map((r, i) => (
              <span key={i} title={`${r.block.id} · ${r.tag}`} style={{
                width: 9, height: 9, borderRadius: 99,
                background: r.tag === '待首答' || r.tag === '硬闸门' ? 'transparent' : 'var(--d-brand)',
                border: r.tag === '待首答' ? '1.5px solid var(--d-border-strong)' : r.tag === '硬闸门' ? '1.5px dashed var(--d-warn)' : 'none',
              }} />
            ))}
          </div>
          <div className="t-secondary" style={{ color: 'var(--d-warn)', marginBottom: 12 }}>q09 事实待核验 → 硬闸门段</div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <PrimaryButton data-testid="hero-open-space" onClick={() => nav(`/interviews?application=337&round=final`)}><icons.IconArrowRight size={15} />打开面试空间</PrimaryButton>
            <SecondaryButton data-testid="hero-open-pack" onClick={() => nav(`/interviews?application=337&pack=1`)}><icons.IconBook size={15} />继续过 Pack</SecondaryButton>
          </div>
        </div>
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 360px', gap: 16, alignItems: 'start' }}>
        {/* 最值得准备（R01） */}
        <section className="stage" style={{ padding: '18px 22px' }}>
          <SectionLabel mono="临时公式：频率 × (1 − 掌握度)，未验证的推荐算法">最值得准备 · 优先级来自真实证据</SectionLabel>
          <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
            {ranked.map((b, i) => (
              <div className="row-card" key={b.id} data-testid={`prep-${b.id}`}>
                <PriorityDot rank={i} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{b.title}</div>
                  <div className="t-secondary num">高频 {b.k}/{b.n} · 掌握 {b.mastery === null ? '未知' : `${Math.round(b.mastery * 100)}%`} · 样本 {b.samples}</div>
                </div>
                <PrimaryButton className="btn-sm" onClick={() => nav(`/practice?block=${b.id}&mode=recall&scope=优先突破`)}><icons.IconPlay size={13} />开始练习</PrimaryButton>
              </div>
            ))}
            {firstAnswer ? (
              <div className="row-card" key={firstAnswer.id} style={{ borderStyle: 'dashed' }} data-testid={`prep-${firstAnswer.id}`}>
                <PriorityDot rank={2} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{firstAnswer.title}</div>
                  <div className="t-secondary num">{firstAnswer.k}/{firstAnswer.n} 场 · 未评估 · Pack 内待首答</div>
                </div>
                <SecondaryButton className="btn-sm" onClick={() => nav(`/knowledge?block=${firstAnswer.id}&edit=1`)}><icons.IconPencil size={13} />首答（编辑回答）</SecondaryButton>
              </div>
            ) : null}
          </div>
          <div className="t-caption num" style={{ marginTop: 12 }}>
            知识库快照：{blocks.length} 块 · {evaluated.length} 已评估 · {pendingEval.length} 待评估{reviewBlocks.length ? ` · ${reviewBlocks.length} 待核验` : ''} · 未知不计分 · 演示口径 n={blocks[0]?.n ?? 0} 场
          </div>
        </section>

        {/* 右栏 */}
        <div style={{ display: 'grid', gap: 16 }}>
          <section className="panel" style={{ padding: '16px 18px' }} data-testid="panel-newq">
            <SectionLabel mono={`${newQs.filter((q) => q.uiStatus === 'pending').length}`}>待确认新问题</SectionLabel>
            <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
              {newQs.filter((q) => q.uiStatus === 'pending').map((q) => (
                <div key={q.id} style={{ background: 'var(--d-surface-2)', borderRadius: 10, padding: '10px 12px', border: '1px dashed var(--d-border-strong)' }}>
                  <div className="t-content">{q.text}</div>
                  <div className="t-caption num" style={{ marginTop: 4 }}>S2 · 11-20 · 复盘发现 · 不自动入库</div>
                </div>
              ))}
              {newQs.every((q) => q.uiStatus !== 'pending') && o.scenario === 'experienced' ? (
                <div className="t-caption">暂无待确认新问题（已处理或暂存的条目在复盘页查看）。</div>
              ) : null}
            </div>
            <Link to="/replay?newq=1" className="t-secondary" style={{ display: 'inline-block', marginTop: 10 }}>→ 去复盘处理（收录 / 合并 / 暂存）</Link>
          </section>

          {fb ? (
            <section className="panel" style={{ padding: '16px 18px' }} data-testid="panel-feedback">
              <SectionLabel>最近面试反馈</SectionLabel>
              <div style={{ background: 'var(--d-surface-2)', borderRadius: 10, padding: '10px 12px', marginTop: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <span className="chip">● 已结束</span>
                  <span className="t-caption num">澜山数据 · 二面 · 11-05</span>
                </div>
                <div className="t-content">「Agent 效果论证缺少评测口径与实验边界」— 面试官原话</div>
                <div className="t-caption" style={{ marginTop: 2 }}>（q01 · 该场无转录，为反馈-only 记录）</div>
              </div>
              <Link to="/replay?session=S4" className="t-secondary" style={{ display: 'inline-block', marginTop: 10 }}>→ 去复盘 · Answer Evolution</Link>
            </section>
          ) : null}
        </div>
      </div>
    </Page>
  );
}

function fixture_fb() {
  // 澜山反馈（feedback-only 记录）
  return true;
}

function fmtTarget(date: string) {
  const d = new Date(`${date.split(' ')[0]}T14:00:00+08:00`);
  const wd = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()];
  return `${date.slice(5)}（周${wd}）14:00`;
}

function PriorityDot({ rank }: { rank: number }) {
  // 0=优先（紫环） 1=次优（实心） 2=待首答（空心灰）
  if (rank === 0) return <span style={{ width: 10, height: 10, borderRadius: 99, border: '2px solid var(--d-brand)', flex: 'none' }} />;
  if (rank === 1) return <span style={{ width: 10, height: 10, borderRadius: 99, background: 'var(--d-brand)', flex: 'none' }} />;
  return <span style={{ width: 10, height: 10, borderRadius: 99, border: '1.5px solid var(--d-border-strong)', flex: 'none' }} />;
}

function ColdEntry({ icon, title, desc, onClick, primary }: { icon: React.ReactNode; title: string; desc: string; onClick: () => void; primary?: boolean }) {
  return (
    <button
      onClick={onClick}
      className="stage"
      style={{
        padding: 24, textAlign: 'left', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 10,
        borderColor: primary ? 'var(--d-brand)' : undefined,
        transition: 'border-color var(--t-hover) var(--ease), transform var(--t-hover) var(--ease)',
      }}
    >
      <span style={{ color: 'var(--d-brand-accent)' }}>{icon}</span>
      <span className="t-panel-title" style={{ color: 'var(--d-text)' }}>{title}</span>
      <span className="t-secondary" style={{ lineHeight: 1.8 }}>{desc}</span>
      <span className="t-secondary" style={{ color: 'var(--d-brand-accent)' }}>进入 →</span>
    </button>
  );
}

// 旅程 A：从简历建立（本地虚构 CV 演示）
function CvSeedModal({ onClose }: { onClose: () => void }) {
  const { patch } = useDemo();
  const seeds = seedBlocks();
  return (
    <Modal
      title="从简历建立面试知识库（演示）"
      onClose={onClose}
      footer={
        <>
          <SecondaryButton onClick={onClose}>取消</SecondaryButton>
          <PrimaryButton data-testid="cv-seed-confirm" onClick={() => {
            patch((o) => ({
              ...o,
              addedBlocks: [
                ...o.addedBlocks,
                ...seeds.map((s) => ({
                  id: s.id, title: s.title, project: s.project,
                  question: `请准备：${s.title}（CV 种子提取）`,
                  origin: 'cv_seed' as const,
                  sourceLabel: 'CV 种子 · 演示提取（陈默 · 虚构简历）',
                  createdAt: DEMO_NOW_ISO,
                })),
              ],
            }));
            onClose();
          }}>确认建立 5 个种子</PrimaryButton>
        </>
      }
    >
      <div className="hint-note">
        原型用<b>本地虚构简历</b>演示种子提取——不上传、不解析任何真实简历。真实流程在工程阶段接入本地 CV 文件。
      </div>
      <div className="section-label">模拟简历输入</div>
      <pre className="mono t-2" style={{ background: 'var(--d-surface-2)', borderRadius: 10, padding: 14, whiteSpace: 'pre-wrap', color: 'var(--d-text-2)' }}>{DEMO_CV}</pre>
      <div className="section-label">提取结果（待答题，不产生掌握度）</div>
      <div style={{ display: 'grid', gap: 6 }}>
        {seeds.map((s) => (
          <div key={s.id} className="row-card" style={{ padding: '8px 14px' }}>
            <icons.IconDoc size={15} />
            <span style={{ flex: 1 }}>{s.title}</span>
            <span className="chip">{s.status}</span>
            <span className="t-caption">{s.project}</span>
          </div>
        ))}
      </div>
    </Modal>
  );
}

// R07：参考逐字稿导入 —— 仅生成知识，绝不计入面试频率
function ScriptImportModal({ onClose }: { onClose: () => void }) {
  const { patch } = useDemo();
  return (
    <Modal
      title="导入参考逐字稿（仅知识 · 不计频率）"
      onClose={onClose}
      footer={
        <>
          <SecondaryButton onClick={onClose}>取消</SecondaryButton>
          <PrimaryButton data-testid="script-import-confirm" onClick={() => {
            patch((o) => ({
              ...o,
              scriptImports: [{ name: 'atlas-review-notes.md', blocks: ['n01'], at: DEMO_NOW_ISO }, ...o.scriptImports],
              addedBlocks: [
                ...o.addedBlocks,
                {
                  id: 'n01', title: 'Agent 记忆压缩策略', project: 'Atlas 数据 Agent',
                  question: '长会话下 Agent 的记忆压缩策略是什么？',
                  origin: 'script_import' as const,
                  sourceLabel: '参考逐字稿导入 · 不计入面试频率',
                  createdAt: DEMO_NOW_ISO,
                },
              ],
            }));
            onClose();
          }}>导入为知识块（演示）</PrimaryButton>
        </>
      }
    >
      <div className="warn-bar"><icons.IconWarn size={15} />这是<b>参考稿</b>：只生成知识，不会产生任何「被问到」的面试频率记录。真实面试转录请到复盘页导入（需人工确认对齐后才计入）。</div>
      <pre className="mono t-2" style={{ background: 'var(--d-surface-2)', borderRadius: 10, padding: 14, whiteSpace: 'pre-wrap', color: 'var(--d-text-2)' }}>{DEMO_SCRIPT}</pre>
      <div className="t-secondary">将创建：n01「Agent 记忆压缩策略」（待答题 · 来源标注）</div>
    </Modal>
  );
}
