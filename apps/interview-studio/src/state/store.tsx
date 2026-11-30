// 共享演示状态：fixture 不可变；用户演示操作写入 overlay（namespaced localStorage）。
// Reset Demo 清空 overlay；场景切换重建基线。深链/主题/导航经 URL 与 overlay 共享。
import React, { createContext, useContext, useEffect, useMemo, useReducer } from 'react';
import type { Attempt, Overlay, ScenarioId, ThemeMode } from '../types';

const LS_KEY = 'interview-studio-prototype-v1';

export function defaultOverlay(scenario: ScenarioId = 'experienced', theme: ThemeMode = 'dark'): Overlay {
  return {
    scenario,
    theme,
    qaStress: 0,
    activePractice: null,
    blockEdits: {},
    addedBlocks: [],
    seedAnswered: {},
    nq: {},
    versions: {
      q01: {
        current: 'v2',
        history: [
          { v: 'v1', date: '2026-11-05', event: '澜山二面复盘后创建' },
          { v: 'v2', date: '2026-11-21', event: '星桥二面复盘修订（当前版本）' },
        ],
        patchStatus: 'pending',
      },
    },
    attempts: [],
    practiceRecords: [],
    segmentRoleFix: {},
    segmentAlign: {},
    packFrozen: {},
    scriptImports: [],
    importedTranscripts: [],
  };
}

type Action =
  | { type: 'set-theme'; theme: ThemeMode }
  | { type: 'set-scenario'; scenario: ScenarioId }
  | { type: 'set-qa-stress'; n: 0 | 100 | 300 }
  | { type: 'reset' }
  | { type: 'patch'; fn: (o: Overlay) => Overlay };

function reducer(state: Overlay, a: Action): Overlay {
  switch (a.type) {
    case 'set-theme':
      return { ...state, theme: a.theme };
    case 'set-scenario':
      return { ...defaultOverlay(a.scenario, state.theme) };
    case 'set-qa-stress':
      return { ...state, qaStress: a.n };
    case 'reset':
      return defaultOverlay(state.scenario, state.theme);
    case 'patch':
      return a.fn(state);
  }
}

function loadInitial(): Overlay {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Overlay;
      // 结构演进兜底：合并默认值
      return { ...defaultOverlay(parsed.scenario || 'experienced', parsed.theme || 'dark'), ...parsed };
    }
  } catch {
    /* 损坏则回落默认 */
  }
  return defaultOverlay();
}

interface Ctx {
  o: Overlay;
  dispatch: React.Dispatch<Action>;
  patch: (fn: (o: Overlay) => Overlay) => void;
}

const DemoCtx = createContext<Ctx | null>(null);

export function DemoProvider({ children }: { children: React.ReactNode }) {
  const [o, dispatch] = useReducer(reducer, undefined, loadInitial);

  useEffect(() => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(o));
    } catch {
      /* 存储满等场景：内存态继续工作 */
    }
  }, [o]);

  useEffect(() => {
    document.documentElement.dataset.theme = o.theme;
  }, [o.theme]);

  const value = useMemo<Ctx>(
    () => ({ o, dispatch, patch: (fn) => dispatch({ type: 'patch', fn }) }),
    [o],
  );
  return <DemoCtx.Provider value={value}>{children}</DemoCtx.Provider>;
}

export function useDemo(): Ctx {
  const c = useContext(DemoCtx);
  if (!c) throw new Error('useDemo 必须在 DemoProvider 内使用');
  return c;
}

// ---------- 高层动作（页面调用；全部幂等或带显式守卫） ----------

export const actions = {
  setTheme(patch: Ctx['patch'], theme: ThemeMode) {
    patch((o) => ({ ...o, theme }));
  },

  submitAnswer(o: Overlay, patch: Ctx['patch'], attemptId: string, answer: string) {
    if (o.attempts.find((a) => a.id === attemptId)?.state !== 'answering') return; // 幂等
    patch((s) => ({
      ...s,
      attempts: s.attempts.map((a) =>
        a.id === attemptId ? { ...a, answer, submittedAt: DEMO_NOW_ISO, state: 'revealed' as const } : a,
      ),
    }));
  },

  useHint(o: Overlay, patch: Ctx['patch'], attemptId: string) {
    const a = o.attempts.find((x) => x.id === attemptId);
    // 评分后不可再改资格（独立性在评分时刻确定，不回溯）；未用过的提示随时可看，用了即转辅助
    if (!a || a.hintUsed || a.state === 'rated') return;
    patch((s) => ({
      ...s,
      attempts: s.attempts.map((x) => (x.id === attemptId ? { ...x, hintUsed: true, hintAt: DEMO_NOW_ISO } : x)),
    }));
  },

  rate(o: Overlay, patch: Ctx['patch'], attemptId: string, score: number, anchorsChecked?: boolean[]) {
    const a = o.attempts.find((x) => x.id === attemptId);
    if (!a || a.state !== 'revealed' || typeof a.rating === 'number') return; // 幂等：不重复计分
    patch((s) => ({
      ...s,
      attempts: s.attempts.map((x) =>
        x.id === attemptId ? { ...x, rating: score, ratedAt: DEMO_NOW_ISO, state: 'rated' as const, anchorsChecked } : x,
      ),
    }));
  },

  finishPracticeSession(o: Overlay, patch: Ctx['patch'], record: { mode: string; detail: string; ratings: number; voice?: boolean }) {
    if (o.practiceRecords.some((r) => r.detail === record.detail && r.mode === record.mode)) return; // 防双击重复归档
    patch((s) => ({
      ...s,
      practiceRecords: [
        { id: `PR-${s.practiceRecords.length + 1}`, date: '11-28 10:00', kind: 'practice' as const, at: DEMO_NOW_ISO, ...record },
        ...s.practiceRecords,
      ],
    }));
  },
};

export const DEMO_NOW_ISO = '2026-11-28T10:00:00+08:00';
