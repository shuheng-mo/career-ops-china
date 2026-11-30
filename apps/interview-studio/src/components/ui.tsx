// UI 基础组件（对应 pen 组件清单：PrimaryButton/SecondaryButton/StatusTag/StatPair/SectionLabel/EmptyState…）
import React, { useEffect, useRef } from 'react';
import { IconX } from './icons';

export function PrimaryButton({ as, className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { as?: 'button' }) {
  return <button className={`btn btn-primary ${className}`.trim()} {...props} />;
}
export function SecondaryButton({ className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button className={`btn btn-secondary ${className}`.trim()} {...props} />;
}
export function GhostButton({ className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button className={`btn btn-ghost ${className}`.trim()} {...props} />;
}

export function StatusTag({ tone = 'neutral', children }: { tone?: 'neutral' | 'warn' | 'ok' | 'brand'; children: React.ReactNode }) {
  return <span className={`chip chip-${tone === 'neutral' ? '' : tone}`}>{children}</span>;
}

export function StatPair({ v, k, accent }: { v: React.ReactNode; k: string; accent?: boolean }) {
  return (
    <div className="statpair">
      <span className="v" style={accent ? { color: 'var(--d-brand-accent)' } : undefined}>{v}</span>
      <span className="k">{k}</span>
    </div>
  );
}

export function SectionLabel({ children, mono }: { children: React.ReactNode; mono?: string }) {
  return (
    <div className="section-label">
      {children}
      {mono ? <span className="t-caption">{mono}</span> : null}
    </div>
  );
}

export function EmptyState({ icon, title, desc, children }: { icon?: React.ReactNode; title: string; desc?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '56px 20px', textAlign: 'center', color: 'var(--d-text-3)' }}>
      {icon ? <div style={{ opacity: 0.6 }}>{icon}</div> : null}
      <div className="t-panel-title" style={{ color: 'var(--d-text-2)' }}>{title}</div>
      {desc ? <div className="t-secondary" style={{ maxWidth: 420, lineHeight: 1.75 }}>{desc}</div> : null}
      {children}
    </div>
  );
}

export function Modal({ title, onClose, children, footer, wide }: {
  title: React.ReactNode; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus(); };
  }, [onClose]);
  return (
    <div className="modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" style={wide ? { maxWidth: 860 } : undefined} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : '对话框'} ref={ref} tabIndex={-1}>
        <div className="modal-head">
          <div className="modal-title">{title}</div>
          <GhostButton aria-label="关闭" onClick={onClose}><IconX size={16} /></GhostButton>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>
  );
}

export function DemoTag() {
  return <span className="demo-tag">演示数据</span>;
}
