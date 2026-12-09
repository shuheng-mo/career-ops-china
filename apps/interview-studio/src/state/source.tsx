// 生产数据源：typed API client → 视图模型（DerivedBlock / SessionInView）。
// 前端只持显示状态与请求缓存；块/版本/评分/会话/pack/统计全部后端权威（SPEC §2）。
// 统计不在前端重算：DerivedBlock 的 k/n/mastery/samples/priority 全部来自 /api/stats。
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  api, captureTokenFromUrl,
  type ApplicationsPayload, type BlockRow, type BootstrapPayload, type PackRow,
  type PatchRow, type SearchPayload, type ServerInfo, type SessionRow, type StatsPayload,
} from '../api/client';
import type { DerivedBlock, ThemeMode } from '../types';
import type { SessionInView } from './derive';

const THEME_KEY = 'interview-studio-theme';

export interface NextInterviewVM {
  num: number;
  company: string;
  role: string;
  round: string;
  date: string; // YYYY-MM-DD
  daysLeft: number;
}

export interface StudioData {
  ready: boolean;
  error: string | null;
  refresh: () => void;
  blocks: BlockRow[];
  derived: DerivedBlock[];
  stats: StatsPayload | null;
  bootstrap: BootstrapPayload | null;
  sessions: SessionInView[];
  applications: ApplicationsPayload | null;
  packs: PackRow[];
  patches: PatchRow[];
  serverInfo: ServerInfo | null;
  nextInterview: NextInterviewVM | null;
  candidateName: string;
}

const Ctx = createContext<StudioData | null>(null);

function titleOf(b: BlockRow): string {
  const q = b.questions?.[0];
  if (!q) return b.block_id;
  return q.length > 30 ? `${q.slice(0, 30)}…` : q;
}

function statusLabelOf(d: Partial<DerivedBlock>): string {
  if (d.needsReview) return '事实待核验（未评估）';
  if (d.mastery === null || d.mastery === undefined) return '未评估';
  if ((d.n ?? 0) > 0 && (d.k ?? 0) / Math.max(d.n as number, 1) >= 0.5 && (d.mastery as number) < 0.5) return '优先突破 · 回答需打磨';
  if ((d.mastery as number) >= 0.5 && (d.n ?? 0) > 0 && (d.k ?? 0) / Math.max(d.n as number, 1) >= 0.5) return '高频已准备';
  return '已准备';
}

function toDerived(blocks: BlockRow[], stats: StatsPayload | null): DerivedBlock[] {
  const byId = new Map((stats?.blocks || []).map((s) => [s.block_id, s]));
  return blocks.map((b) => {
    const st = byId.get(b.block_id);
    const mastery = st?.mastery ?? null;
    const samples = st?.mastery_samples ?? 0;
    // 空心环 = 独立样本 <5（mastery 口径），与场次低样本（frequency 口径）分开
    const masteryLowSample = !!st?.mastery_low_sample;
    const d: DerivedBlock = {
      id: b.block_id,
      title: titleOf(b),
      project: b.project || '未分组',
      question: b.questions?.[0] ?? '',
      anchors: b.anchors ?? [],
      reference: b.body ?? '',
      followUps: (b.questions ?? []).slice(1),
      k: st?.hits ?? 0,
      n: stats?.real_samples ?? 0,
      mastery,
      samples,
      lowSample: masteryLowSample,
      needsReview: !!st?.needs_review,
      isEvaluated: mastery !== null,
      statusLabel: '',
      version: `rev ${b.revision}`,
      hasReference: !!(b.body && b.body.trim()),
      sampleScores: [],
      priority: st?.preparation_priority ?? null,
      aliases: (b.questions ?? []).slice(1),
    };
    d.statusLabel = statusLabelOf(d);
    return d;
  });
}

function toSessions(rows: SessionRow[]): SessionInView[] {
  return rows.map((s) => {
    const isReal = s.retrospective || s.source === 'historical_import' || s.mode === 'real_record_only';
    const kind: SessionInView['kind'] = isReal ? 'real' : 'practice';
    return {
      id: s.session_id,
      label: s.title,
      company: isReal ? '' : '练习',
      applicationNum: s.application_num,
      round: s.round || '',
      date: s.created_at.slice(0, 10),
      kind,
      transcript: s.counts.finals > 0 ? 'excerpt' : 'none',
      reviewed: false, // 列表不带 review 状态；详情页以 review 字段为准
      confirmed: isReal, // 真实场已按 core 规则入分母；练习场永不计入
      mode: s.mode,
      detail: `${s.counts.q} 问 · ${s.counts.rate} 评分${s.counts.finals ? ` · ${s.counts.finals} 句转写` : ''}${(!s.counts.finished && s.source.startsWith('studio')) ? ' · 未收尾' : ''}`,
    };
  });
}

function findNextInterview(apps: ApplicationsPayload | null): NextInterviewVM | null {
  if (!apps) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const pending = apps.rounds
    .filter((r) => r.date && r.result === '待定' && new Date(`${r.date}T23:59:59`) >= today)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!pending) return null;
  const app = apps.applications.find((a) => a.num === pending.num);
  const daysLeft = Math.round(
    (new Date(`${pending.date}T00:00:00`).getTime() - today.getTime()) / 86400_000,
  );
  return {
    num: pending.num,
    company: pending.company || app?.company || `#${pending.num}`,
    role: app?.role || '',
    round: pending.round,
    date: pending.date,
    daysLeft,
  };
}

export function StudioProvider({ children }: { children: React.ReactNode }) {
  const [tick, setTick] = useState(0);
  const [data, setData] = useState<Omit<StudioData, 'refresh' | 'nextInterview' | 'candidateName'>>({
    ready: false, error: null,
    blocks: [], derived: [], stats: null, bootstrap: null,
    sessions: [], applications: null, packs: [], patches: [], serverInfo: null,
  });
  const didCapture = useRef(false);
  if (!didCapture.current) {
    didCapture.current = true;
    captureTokenFromUrl();
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [blocks, stats, bootstrap, sessions, applications, packs, patches, serverInfo] = await Promise.all([
          api.get<{ blocks: BlockRow[] }>('/api/blocks'),
          api.get<StatsPayload>('/api/stats'),
          api.get<BootstrapPayload>('/api/bootstrap'),
          api.get<{ sessions: SessionRow[] }>('/api/sessions'),
          api.get<ApplicationsPayload>('/api/applications'),
          api.get<{ packs: PackRow[] }>('/api/packs'),
          api.get<{ patches: PatchRow[] }>('/api/patches'),
          api.get<ServerInfo>('/api/server-info'),
        ]);
        if (cancelled) return;
        setData({
          ready: true, error: null,
          blocks: blocks.blocks || [],
          derived: toDerived(blocks.blocks || [], stats),
          stats, bootstrap, sessions: toSessions(sessions.sessions || []),
          applications, packs: packs.packs || [], patches: patches.patches || [], serverInfo,
        });
      } catch (e) {
        if (cancelled) return;
        const msg = e instanceof Error ? e.message : String(e);
        setData((d) => ({ ...d, ready: false, error: `数据加载失败：${msg}${/401|token/i.test(msg) ? '（请从启动终端重新打开带 token 的地址）' : ''}` }));
      }
    })();
    return () => { cancelled = true; };
  }, [tick]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  // 热加载：数据（Interviews 轮次、pack、patch）在 server 端每请求实时读源，
  // 前端只需定期重拉。可见时 60s 轮询；页面重新可见（切回标签页）立即刷一次。
  useEffect(() => {
    if (!data.ready || data.error) return;
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(onVisible, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [data.ready, data.error, refresh]);

  const value = useMemo<StudioData>(() => ({
    ...data,
    refresh,
    nextInterview: findNextInterview(data.applications),
    candidateName: data.bootstrap?.candidateName || '我的知识库',
  }), [data, refresh]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStudio(): StudioData {
  const c = useContext(Ctx);
  if (!c) throw new Error('useStudio 必须在 StudioProvider 内使用');
  return c;
}

// ---------- 主题（api 模式独立于 demo overlay；跟随系统 + 手动覆盖） ----------

export function useApiTheme(): [ThemeMode, (t: ThemeMode) => void] {
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch { /* 忽略 */ }
    return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* 存储满 */ }
  }, [theme]);
  const setTheme = useCallback((t: ThemeMode) => setThemeState(t), []);
  return [theme, setTheme];
}

export { api };
export type { SearchPayload };
