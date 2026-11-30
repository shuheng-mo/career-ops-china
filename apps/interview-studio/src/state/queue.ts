// 练习队列编排（纯逻辑，无 demo 数据依赖——api 视图与 demo derive 共用）。
// 只是「出题顺序」，不产生任何统计口径；统计一律由后端计算。
import type { DerivedBlock, PracticeModeId } from '../types';

// 演示 Pack 顺序（fixture 口径；api 模式队列按知识块优先级/范围生成，不依赖此表）
export const PACK_337_ORDER = ['q01', 'q02', 'q03', 'q04', 'q05', 'q06', 'q07', 'q08', 'q09'];

export function buildQueue(mode: PracticeModeId, scope: string, blocks: DerivedBlock[]): { queue: DerivedBlock[]; note: string } {
  const practiced = (b: DerivedBlock) => b.hasReference || b.isEvaluated || b.origin === 'cv_seed';
  let pool: DerivedBlock[] = [];
  if (mode === 'random') {
    pool = blocks.filter((b) => b.isEvaluated && !b.needsReview);
    let seed = 42;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    pool = pool
      .map((b) => ({ b, r: rnd() }))
      .sort((x, y) => x.r - y.r)
      .map((x) => x.b)
      .slice(0, Math.min(5, pool.length));
    return { queue: pool, note: `随机抽查 · 已评估 ${blocks.filter((b) => b.isEvaluated && !b.needsReview).length} 块 → 抽 ${pool.length} 题（min(5, 可用)）` };
  }
  if (mode === 'mock') {
    pool = PACK_337_ORDER.map((id) => blocks.find((b) => b.id === id)).filter((b): b is DerivedBlock => !!b && !b.needsReview);
    if (!pool.length) {
      // api 模式没有固定 Pack 顺序时按优先级连答（仍跳过硬闸门）
      pool = blocks.filter((b) => b.isEvaluated && !b.needsReview).sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0)).slice(0, 8);
      return { queue: pool, note: `模拟面试 · 按优先级连答 ${pool.length} 题（硬闸门跳过）` };
    }
    return { queue: pool, note: `模拟面试 · 按演示 Pack 顺序 ${pool.length} 题（硬闸门跳过）` };
  }
  if (scope.includes('优先突破')) {
    pool = blocks.filter((b) => b.isEvaluated && !b.needsReview && b.n > 0 && b.k / b.n >= 0.5 && (b.mastery as number) < 0.5)
      .sort((a, b) => (b.priority as number) - (a.priority as number));
  } else if (scope.includes('Pack')) {
    pool = PACK_337_ORDER.map((id) => blocks.find((b) => b.id === id)).filter((b): b is DerivedBlock => !!b && !b.needsReview);
    if (!pool.length) pool = blocks.filter((b) => b.isEvaluated && !b.needsReview).sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0)).slice(0, 8);
  } else if (scope.includes('已评估')) {
    pool = blocks.filter((b) => b.isEvaluated && !b.needsReview).sort((a, b) => (a.priority ?? 0) > 0 ? (b.priority as number) - (a.priority as number) : 0);
  } else {
    pool = blocks.filter((b) => !b.needsReview && practiced(b));
  }
  const note = `范围「${scope}」共 ${pool.length} 块 → 本轮 ${pool.length} 问（不重复出题）`;
  return { queue: pool, note };
}

// 练习模式 → MVP mode 语义（stats.mjs 口径）
export const MODE_KIND: Record<PracticeModeId, { mvpMode: string; kind: 'independent' | 'assisted'; label: string }> = {
  read: { mvpMode: 'mock_assisted', kind: 'assisted', label: '精读 · 辅助 · 不计入独立样本' },
  recall: { mvpMode: 'mock_blind', kind: 'independent', label: '主动回忆 · 独立 · 计入独立样本' },
  random: { mvpMode: 'mock_blind', kind: 'independent', label: '随机抽查 · 独立 · 计入独立样本' },
  mock: { mvpMode: 'mock_blind', kind: 'independent', label: '模拟面试 · 独立（顺序连答）· 计入独立样本' },
};

export function fmtCountdown(days: number): string {
  return days >= 0 ? `还有 ${days} 天` : `已过 ${-days} 天`;
}
