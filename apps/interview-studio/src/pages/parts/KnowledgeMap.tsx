// 知识矩阵 + 列表视图（v1.1 冻结组件，demo 与 api 两棵树共用；只依赖 DerivedBlock）。
import React, { useMemo, useRef, useState } from 'react';
import { EmptyState } from '../../components/ui';
import * as icons from '../../components/icons';
import type { DerivedBlock } from '../../types';

export function KnowledgeMap({ blocks, all, selectedId, onSelect, dimFn }: {
  blocks: DerivedBlock[]; all: DerivedBlock[]; selectedId: string | null;
  onSelect: (id: string) => void; dimFn: (b: DerivedBlock) => boolean;
}) {
  void all;
  const W = 720, H = 440, INSET = 14, YL = 40, XB = 30;
  const px = INSET + YL, py = INSET, pw = W - YL - INSET * 2, ph = H - XB - INSET * 2;
  const sx = (m: number) => px + m * pw;
  const sy = (f: number) => py + (1 - f) * ph;

  const [focusIdx, setFocusIdx] = useState<number>(-1);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const byX = useMemo(() => [...blocks].sort((a, b) => (a.mastery as number) - (b.mastery as number)), [blocks]);
  const byY = useMemo(() => [...blocks].sort((a, b) => b.k / b.n - a.k / b.n), [blocks]);

  const sel = blocks.find((b) => b.id === selectedId) ?? null;
  const focus = focusIdx >= 0 ? byX[focusIdx] : null;
  const tip = hoverId ? blocks.find((b) => b.id === hoverId) : focus;

  const quads = useMemo(() => {
    const q = { TL: 0, TR: 0, BL: 0, BR: 0 };
    for (const b of blocks) {
      const hi = b.k / b.n >= 0.5, good = (b.mastery as number) >= 0.5;
      q[hi ? (good ? 'TR' : 'TL') : good ? 'BR' : 'BL']++;
    }
    return q;
  }, [blocks]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const list = e.key === 'ArrowUp' || e.key === 'ArrowDown' ? byY : byX;
      const cur = focus ? list.indexOf(focus) : -1;
      const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
      const nx = Math.min(Math.max(cur + dir, 0), list.length - 1);
      setFocusIdx(byX.indexOf(list[nx]));
    } else if (e.key === 'Enter' && focus) {
      onSelect(focus.id);
    }
  };

  return (
    <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
      <svg
        ref={svgRef} viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', maxHeight: '100%', display: 'block', outline: 'none' }}
        tabIndex={0} role="application" aria-label="知识矩阵：横轴掌握度，纵轴真实频率。方向键移动，Enter 选中。"
        onKeyDown={onKey} data-testid="knowledge-map"
      >
        {/* 象限底：唯一着色 = 优先突破（brandWash） */}
        <rect x={sx(0.5)} width={sx(1) - sx(0.5)} y={sy(1)} height={sy(0.5) - sy(1)} fill="var(--d-brand-wash)" opacity={0.5} />
        {/* 网格 */}
        {[25, 75].map((g) => <line key={`v${g}`} x1={sx(g / 100)} x2={sx(g / 100)} y1={py} y2={py + ph} stroke="var(--d-grid)" />)}
        {[25, 75].map((g) => <line key={`h${g}`} x1={px} x2={px + pw} y1={sy(g / 100)} y2={sy(g / 100)} stroke="var(--d-grid)" />)}
        <line x1={sx(0.5)} x2={sx(0.5)} y1={py} y2={py + ph} stroke="var(--d-grid-mid)" />
        <line x1={px} x2={px + pw} y1={sy(0.5)} y2={sy(0.5)} stroke="var(--d-grid-mid)" />
        <rect x={px} y={py} width={pw} height={ph} fill="none" stroke="var(--d-border)" />
        {/* 刻度（v1.1：sans + 表格数字，12px） */}
        {[0, 25, 50, 75, 100].map((t) => (
          <text key={`yt${t}`} x={px - 6} y={sy(t / 100) + 4} textAnchor="end" fontSize="12" fill="var(--d-text-2)" style={{ fontVariantNumeric: 'tabular-nums' }}>{t}</text>
        ))}
        {[0, 25, 50, 75, 100].map((t) => (
          <text key={`xt${t}`} x={sx(t / 100)} y={py + ph + 17} textAnchor="middle" fontSize="12" fill="var(--d-text-2)" style={{ fontVariantNumeric: 'tabular-nums' }}>{t}%</text>
        ))}
        <text x={px + pw / 2} y={H - 2} textAnchor="middle" fontSize="12" fill="var(--d-text-3)">独立回答掌握度 →</text>
        <text x={12} y={py + ph / 2} fontSize="12" fill="var(--d-text-3)" transform={`rotate(-90 12 ${py + ph / 2})`} textAnchor="middle">真实面试提问频率 →</text>
        {/* 象限标签（附计数） */}
        <text x={px + 10} y={py + 17} fontSize="12.5" fill="var(--d-brand-accent)" fontWeight="600">优先突破 {quads.TL}</text>
        <text x={px + pw - 10} y={py + 17} textAnchor="end" fontSize="12.5" fill="var(--d-text-3)">保持熟练 {quads.TR}</text>
        <text x={px + 10} y={py + ph - 8} fontSize="12.5" fill="var(--d-text-3)">按需补充 {quads.BL}</text>
        <text x={px + pw - 10} y={py + ph - 8} textAnchor="end" fontSize="12.5" fill="var(--d-text-3)">低频维护 {quads.BR}（≠删除）</text>

        {/* 十字准线（选中） */}
        {sel ? (
          <g data-testid="crosshair">
            <line x1={px} x2={px + pw} y1={sy(sel.k / sel.n)} y2={sy(sel.k / sel.n)} stroke="var(--d-brand-accent)" strokeDasharray="5 5" opacity={0.35} />
            <line x1={sx(sel.mastery as number)} x2={sx(sel.mastery as number)} y1={py} y2={py + ph} stroke="var(--d-brand-accent)" strokeDasharray="5 5" opacity={0.35} />
            <text x={px + 4} y={sy(sel.k / sel.n) - 6} fontSize="12.5" fill="var(--d-brand-accent)" fontWeight="600" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {Math.round((sel.k / sel.n) * 100)}% · {sel.k}/{sel.n}
            </text>
            <text x={sx(sel.mastery as number) + 6} y={py + ph - 8} fontSize="12.5" fill="var(--d-brand-accent)" fontWeight="600" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {Math.round((sel.mastery as number) * 100)}%
            </text>
          </g>
        ) : null}

        {/* 节点 */}
        {blocks.map((b) => {
          const isSel = b.id === selectedId;
          const isFocus = focus?.id === b.id;
          const dim = !dimFn(b);
          const r = isSel ? 10 : 8.5;
          const cy = sy(b.k / b.n), cx = sx(b.mastery as number);
          return (
            <g key={b.id}
              style={{ cursor: 'pointer', opacity: dim ? 0.25 : 1, transition: 'opacity var(--t-select) var(--ease)' }}
              onMouseEnter={() => setHoverId(b.id)} onMouseLeave={() => setHoverId(null)}
              onClick={() => { setFocusIdx(byX.indexOf(b)); onSelect(b.id); }}
              data-testid={`node-${b.id}`}
            >
              {isSel ? <circle cx={cx} cy={cy} r={r + 4} fill="none" stroke="var(--d-brand-accent)" strokeWidth="2.5" style={{ filter: 'drop-shadow(0 0 6px var(--d-glow-logo))' }} /> : null}
              {b.lowSample ? (
                <circle cx={cx} cy={cy} r={r} fill="var(--d-surface)" stroke={isSel || isFocus ? 'var(--d-brand-accent)' : 'var(--d-text-2)'} strokeWidth="2.5" />
              ) : (
                <circle cx={cx} cy={cy} r={r} fill={isSel || isFocus ? 'var(--d-brand)' : 'var(--d-text-2)'} />
              )}
              {/* 常显标签：选中 + q03（演示 fixture 常显锚点）+ 焦点（v1.1：含中文 → sans） */}
              {(isSel || b.id === 'q03' || isFocus) ? (
                <text x={cx + r + 6} y={cy + 4} fontSize="12.5" fill="var(--d-text-2)">{b.id} · {b.title}</text>
              ) : null}
              {/* 透明命中区（最后绘制 = 顶层，保证节点周围可点） */}
              <circle cx={cx} cy={cy} r={r + 9} fill="transparent" style={{ pointerEvents: 'all' }} data-testid={`hit-${b.id}`} />
            </g>
          );
        })}
      </svg>
      {/* 悬浮/焦点 tooltip */}
      {tip ? (
        <div style={{
          position: 'absolute', left: `${(sx(tip.mastery as number) / W) * 100}%`, top: `${(sy(tip.k / tip.n) / H) * 100}%`,
          transform: 'translate(12px, -100%)', background: 'var(--d-surface)', border: '1px solid var(--d-border-strong)',
          borderRadius: 10, padding: '8px 12px', boxShadow: '0 4px 12px var(--d-shadow-chip)', pointerEvents: 'none', maxWidth: 260, zIndex: 5,
        }} data-testid="map-tooltip">
          <div style={{ fontWeight: 600, fontSize: 14 }}>{tip.id} · {tip.title}</div>
          <div className="t-caption num" style={{ marginTop: 2 }}>
            {tip.k}/{tip.n} · 掌握 {Math.round((tip.mastery as number) * 100)}% · 样本 {tip.samples}{tip.lowSample ? '（低样本）' : ''}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function ListView({ blocks, matches, selectedId, onSelect }: { blocks: DerivedBlock[]; matches: (b: DerivedBlock) => boolean; selectedId: string | null; onSelect: (id: string) => void }) {
  const hit = blocks.filter(matches);
  const idCol = `min(${Math.max(3, ...hit.map((b) => b.id.length))}ch, 200px)`;
  return (
    <div style={{ flex: 1, overflowY: 'auto', display: 'grid', gap: 8, alignContent: 'start' }} data-testid="kb-list">
      {hit.length === 0 ? (
        <EmptyState title="无匹配知识块" desc="换个关键词，或清除筛选。" />
      ) : (
        hit.map((b) => (
          <button key={b.id} className={`row-card${selectedId === b.id ? ' selected' : ''}`} style={{ textAlign: 'left' }} onClick={() => onSelect(b.id)} data-testid={`list-${b.id}`}>
            <span className="mono t-3 muted-3" title={b.id} style={{ flex: 'none', width: idCol, minWidth: 34, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.id}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontWeight: 600 }}>{b.title}</span>
              <span className="t-secondary num">{b.k}/{b.n} · {b.mastery === null ? '未知' : `${Math.round(b.mastery * 100)}%`} · 样本 {b.samples} · {b.project}</span>
            </span>
            {b.needsReview ? <span className="chip chip-warn" style={{ borderStyle: 'dashed' }}><icons.IconWarn size={12} />待核验</span>
              : !b.isEvaluated ? <span className="chip">待评估</span>
              : b.lowSample ? <span className="chip">样本&lt;5</span> : null}
            {b.origin ? <span className="chip chip-brand">新</span> : null}
          </button>
        ))
      )}
    </div>
  );
}
