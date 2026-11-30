// 极简 markdown 渲染（零依赖、零 HTML 注入：全部经 React 文本节点转义）。
// 覆盖 pack/review 产物用到的语法：标题/列表/粗体/行内代码/围栏代码块/引用/分隔线/段落。
import React from 'react';

function inline(text: string, keyBase: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let rest = text;
  let i = 0;
  while (rest.length) {
    const code = rest.match(/^`([^`]+)`/);
    const bold = rest.match(/^\*\*([^*]+)\*\*/);
    if (code) {
      out.push(<code key={`${keyBase}-c${i++}`} className="mono t-2" style={{ background: 'var(--d-surface-3)', borderRadius: 4, padding: '1px 5px' }}>{code[1]}</code>);
      rest = rest.slice(code[0].length);
    } else if (bold) {
      out.push(<b key={`${keyBase}-b${i++}`}>{bold[1]}</b>);
      rest = rest.slice(bold[0].length);
    } else {
      const next = [rest.indexOf('`'), rest.indexOf('**')].filter((x) => x >= 1).sort((a, b) => a - b)[0] ?? rest.length;
      const safeNext = Math.max(1, next);
      out.push(rest.slice(0, safeNext));
      rest = rest.slice(safeNext);
    }
  }
  return out;
}

export function Md({ src }: { src: string }) {
  const blocks: React.ReactNode[] = [];
  const lines = String(src ?? '').split('\n');
  let list: string[] | null = null;
  let fence: string[] | null = null;
  const flushList = (k: number) => {
    if (list) {
      blocks.push(<ul key={`ul${k}`} style={{ margin: '6px 0', paddingLeft: 20 }}>{list.map((li, j) => <li key={j} className="t-content" style={{ marginBottom: 4 }}>{inline(li, `ul${k}-${j}`)}</li>)}</ul>);
      list = null;
    }
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (fence !== null) {
      if (line.trim().startsWith('```')) {
        blocks.push(<pre key={`f${i}`} className="mono t-2" style={{ background: 'var(--d-surface-2)', borderRadius: 8, padding: 12, overflowX: 'auto', lineHeight: 1.7 }}>{fence.join('\n')}</pre>);
        fence = null;
      } else fence.push(line);
      continue;
    }
    if (line.trim().startsWith('```')) { flushList(i); fence = []; continue; }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      flushList(i);
      const level = h[1].length;
      const size = level <= 1 ? 20 : level === 2 ? 17 : 15;
      blocks.push(<div key={`h${i}`} style={{ fontWeight: 600, fontSize: size, margin: '14px 0 6px', lineHeight: 1.5 }}>{inline(h[2], `h${i}`)}</div>);
      continue;
    }
    const li = line.match(/^\s*[-*]\s+(.*)$/);
    if (li) { (list ||= []).push(li[1]); continue; }
    if (/^-{3,}$/.test(line.trim())) { flushList(i); blocks.push(<hr key={`hr${i}`} style={{ border: 'none', borderTop: '1px solid var(--d-border)', margin: '12px 0' }} />); continue; }
    if (line.startsWith('>')) { flushList(i); blocks.push(<blockquote key={`q${i}`} className="t-secondary" style={{ borderLeft: '3px solid var(--d-brand)', margin: '8px 0', padding: '2px 12px' }}>{inline(line.replace(/^>\s?/, ''), `q${i}`)}</blockquote>); continue; }
    if (!line.trim()) { flushList(i); continue; }
    flushList(i);
    blocks.push(<p key={`p${i}`} className="t-content" style={{ margin: '6px 0' }}>{inline(line, `p${i}`)}</p>);
  }
  flushList(lines.length);
  if (fence) blocks.push(<pre key="f-end" className="mono t-2" style={{ background: 'var(--d-surface-2)', borderRadius: 8, padding: 12 }}>{fence.join('\n')}</pre>);
  return <div>{blocks}</div>;
}
