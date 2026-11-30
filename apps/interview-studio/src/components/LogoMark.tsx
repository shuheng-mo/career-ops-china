// LogoMark — 统一可替换品牌资产（DESIGN.md §10）。
// R06：本地图片缺失时回退为纯品牌标记（紫底圆角方块），绝不出现棋盘格/裂图。
import React, { useState } from 'react';

export function LogoMark({ size = 30, radius }: { size?: number; radius?: number }) {
  const [failed, setFailed] = useState(false);
  const r = radius ?? Math.round(size * 0.3);
  const glow = size >= 56 ? '0 0 18px var(--d-glow-logo)' : '0 0 10px var(--d-glow-logo)';
  const box: React.CSSProperties = {
    width: size, height: size, borderRadius: r, flex: 'none',
    boxShadow: failed ? 'none' : glow,
  };
  if (failed) {
    return (
      <div style={{ ...box, background: 'var(--d-brand)', display: 'flex', alignItems: 'center', justifyContent: 'center' }} aria-label="Interview Studio">
        <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M5 5h14v11H9l-4 3V5Z" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" />
          <circle cx="9.5" cy="10.5" r="1.1" fill="#fff" />
          <circle cx="14.5" cy="10.5" r="1.1" fill="#fff" />
        </svg>
      </div>
    );
  }
  return (
    <img
      src="/blackdog-avatar.png"
      alt="Interview Studio LogoMark"
      style={{ ...box, objectFit: 'cover', display: 'block' }}
      onError={() => setFailed(true)}
    />
  );
}
