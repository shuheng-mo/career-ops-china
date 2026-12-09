// App Shell（api 模式）：与 demo 同布局（NavigationRail + Page），无演示控件。
import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { LogoMark } from '../components/LogoMark';
import { GhostButton, Modal, SecondaryButton } from '../components/ui';
import * as icons from '../components/icons';
import { useApiTheme, useStudio } from '../state/source';
import { useVoiceCapture } from '../state/voiceCapture';

export { Page } from './PageFrame';

const NAV = [
  { to: '/overview', label: '工作台', icon: icons.IconGrid },
  { to: '/knowledge', label: '知识库', icon: icons.IconLayers },
  { to: '/interviews', label: '面试', icon: icons.IconBuilding },
  { to: '/practice', label: '练习', icon: icons.IconMic },
  { to: '/replay', label: '复盘', icon: icons.IconHistory, badge: true },
];

// 全局转录指示条：录制中且不在 /voice 页时显示——切页转录继续，一眼可回。
function VoiceActiveBar() {
  const { state, binding } = useVoiceCapture();
  const loc = useLocation();
  if ((state !== 'recording' && state !== 'connecting' && state !== 'stopping') || loc.pathname === '/voice') return null;
  const backTo = binding ? `/voice?application=${binding.applicationNum}&round=${encodeURIComponent(binding.round)}` : '/voice';
  return (
    <NavLink
      to={backTo}
      data-testid="voice-active-bar"
      className="warn-bar"
      style={{ position: 'fixed', bottom: 18, left: '50%', transform: 'translateX(-50%)', zIndex: 60, display: 'flex', alignItems: 'center', gap: 10, color: 'inherit' }}
    >
      <span className="chip chip-ok chip-lg" style={{ color: 'var(--d-ok)' }}>● {state === 'recording' ? '实时转录进行中' : state === 'stopping' ? '转录收尾中…' : '转录连接中…'}</span>
      <span className="t-secondary">
        {binding ? `#${binding.applicationNum} · ${binding.round} · ` : ''}切页不中断——点击返回转录页
      </span>
    </NavLink>
  );
}

export function AppShellApi({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState(false);
  const [theme, setTheme] = useApiTheme(); // 常驻：主题应用与持久化不随 modal 卸载丢失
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
          </NavLink>
        ))}
        <div className="rail-spacer" />
        <button className="rail-item" onClick={() => setSettings(true)}>
          <icons.IconGear />
          <span>设置</span>
        </button>
      </nav>
      <main className="page">{children}</main>
      {settings ? <SettingsModalApi theme={theme} setTheme={setTheme} onClose={() => setSettings(false)} /> : null}
      <VoiceActiveBar />
    </div>
  );
}

function SettingsModalApi({ theme, setTheme, onClose }: { theme: 'dark' | 'light'; setTheme: (t: 'dark' | 'light') => void; onClose: () => void }) {
  const { serverInfo } = useStudio();
  return (
    <Modal title="设置" onClose={onClose} footer={<SecondaryButton onClick={onClose}>关闭</SecondaryButton>}>
      <section>
        <div className="section-label" style={{ marginBottom: 8 }}>主题</div>
        <div className="seg">
          <button data-testid="theme-dark" className={theme === 'dark' ? 'on' : ''} onClick={() => setTheme('dark')}>深色</button>
          <button data-testid="theme-light" className={theme === 'light' ? 'on' : ''} onClick={() => setTheme('light')}>浅色</button>
        </div>
      </section>
      <section>
        <div className="section-label" style={{ marginBottom: 8 }}>服务状态（如实披露）</div>
        <div className="hint-note" style={{ lineHeight: 1.9 }}>
          数据：本地 <span className="mono">interview-prep/</span> 工作区，经本机 server（127.0.0.1）读写，不上传。<br />
          检索：<span className="mono">{serverInfo?.retrieval.detail || '读取中'}</span>{serverInfo?.retrieval.last_error ? <span style={{ color: 'var(--d-warn)' }}>（上次降级：{serverInfo.retrieval.last_error}）</span> : null}<br />
          ASR provider：以启动终端打印为准（profile.yml <span className="mono">interview.asr</span>；未配置时语音为 mock 演练，不外发）。<br />
          LLM 任务（CV 深挖 / 复盘 / patch 建议）：不在本页面自动调用——经 Claude Code CLI 人工触发，产出回填后此处刷新读取。
        </div>
      </section>
      <section>
        <div className="section-label" style={{ marginBottom: 8 }}>数据位置</div>
        <div className="t-secondary">全部数据在本地 interview-prep/ 目录（gitignored）。删除即清空；派生 cache 可重建。</div>
      </section>
    </Modal>
  );
}

export { GhostButton };
