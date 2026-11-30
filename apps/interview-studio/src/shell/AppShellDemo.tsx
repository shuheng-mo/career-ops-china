// App Shell：72px NavigationRail + PageHeader 容器（Practice 用 FocusShell，见 Practice.tsx）
// 徽章挂「复盘」入口（Round 3 冻结决策），不挂 LogoMark。
import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { LogoMark } from '../components/LogoMark';
import { DemoTag, GhostButton, Modal, PrimaryButton, SecondaryButton } from '../components/ui';
import * as icons from '../components/icons';
import { actions, useDemo } from '../state/store';
import { pendingNewQuestionCount } from '../state/derive';
import { SCENARIOS } from '../data/demo';

export { Page } from './PageFrame';
import { Page } from './PageFrame';
void Page;

const NAV = [
  { to: '/overview', label: '工作台', icon: icons.IconGrid },
  { to: '/knowledge', label: '知识库', icon: icons.IconLayers },
  { to: '/interviews', label: '面试', icon: icons.IconBuilding },
  { to: '/practice', label: '练习', icon: icons.IconMic },
  { to: '/replay', label: '复盘', icon: icons.IconHistory, badge: true },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { o, patch, dispatch } = useDemo();
  const [settings, setSettings] = useState(false);
  const badge = pendingNewQuestionCount(o);
  const hasData = o.scenario === 'experienced';

  return (
    <div className="app">
      <nav className="rail" aria-label="主导航">
        <div style={{ marginBottom: 14 }} title="Interview Studio">
          <LogoMark size={30} />
        </div>
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} className={({ isActive }) => `rail-item${isActive ? ' active' : ''}`}>
            <n.icon />
            <span>{n.label}</span>
            {n.badge && hasData && badge > 0 ? <span className="rail-badge" data-testid="rail-badge">{badge}</span> : null}
          </NavLink>
        ))}
        <div className="rail-spacer" />
        <button className="rail-item" onClick={() => setSettings(true)}>
          <icons.IconGear />
          <span>设置</span>
        </button>
      </nav>
      <main className="page">{children}</main>
      {settings ? <SettingsModal onClose={() => setSettings(false)} /> : null}
    </div>
  );
}

// Page/PageHeaderUI 已提取到 PageFrame.tsx（api 树共用）；本文件顶部 re-export

function SettingsModal({ onClose }: { onClose: () => void }) {
  const { o, patch, dispatch } = useDemo();
  const [confirmReset, setConfirmReset] = useState(false);
  const loc = useLocation();

  return (
    <Modal
      title="设置（演示）"
      onClose={onClose}
      footer={<SecondaryButton onClick={onClose}>关闭</SecondaryButton>}
    >
      <section>
        <div className="section-label" style={{ marginBottom: 8 }}>主题</div>
        <div className="seg">
          <button data-testid="theme-dark" className={o.theme === 'dark' ? 'on' : ''} onClick={() => actions.setTheme(patch, 'dark')}>深色</button>
          <button data-testid="theme-light" className={o.theme === 'light' ? 'on' : ''} onClick={() => actions.setTheme(patch, 'light')}>浅色</button>
        </div>
      </section>
      <section>
        <div className="section-label" style={{ marginBottom: 8 }}>演示场景 <span className="t-caption">切换将重置演示操作</span></div>
        <div style={{ display: 'grid', gap: 6 }}>
          {SCENARIOS.map((s) => (
            <button
              key={s.id}
              data-testid={`scenario-${s.id}`}
              className="row-card"
              style={{ cursor: 'pointer', textAlign: 'left', borderColor: o.scenario === s.id ? 'var(--d-brand)' : undefined }}
              onClick={() => dispatch({ type: 'set-scenario', scenario: s.id })}
            >
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--d-text)' }}>{s.label}</div>
                <div className="t-secondary">{s.desc}</div>
              </div>
              {o.scenario === s.id ? <icons.IconCheck size={16} /> : null}
            </button>
          ))}
        </div>
      </section>
      <section>
        <div className="section-label" style={{ marginBottom: 8 }}>QA 压力数据 <span className="t-caption">仅验证矩阵密度，非演示叙事</span></div>
        <div className="seg">
          {([0, 100, 300] as const).map((n) => (
            <button key={n} className={o.qaStress === n ? 'on' : ''} onClick={() => dispatch({ type: 'set-qa-stress', n })}>
              {n === 0 ? '关闭' : `${n} 块`}
            </button>
          ))}
        </div>
      </section>
      <section>
        <div className="section-label" style={{ marginBottom: 8 }}>服务状态（如实披露）</div>
        <div className="hint-note">
          演示时钟：<span className="mono">2026-11-28 10:00（Asia/Shanghai，固定）</span><br />
          云端 ASR：<b>原型未接入</b>（语音按钮为本地文本流模拟 · 预算上限 3 元/场为示例配置，非成本承诺）<br />
          语义检索：<b>本地确定性匹配</b>（演示关键词匹配，无 LLM 调用）<br />
          LLM / 真实后端：<b>未接入</b>。数据全部来自本地虚构 fixture，不读取真实求职数据。
        </div>
      </section>
      <section>
        <div className="section-label" style={{ marginBottom: 8 }}>重置</div>
        {confirmReset ? (
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <PrimaryButton className="" onClick={() => { dispatch({ type: 'reset' }); onClose(); }}>确认重置演示操作</PrimaryButton>
            <GhostButton onClick={() => setConfirmReset(false)}>取消</GhostButton>
          </div>
        ) : (
          <SecondaryButton onClick={() => setConfirmReset(true)}><icons.IconRefresh size={15} />Reset Demo（清空演示改动）</SecondaryButton>
        )}
      </section>
    </Modal>
  );
}
