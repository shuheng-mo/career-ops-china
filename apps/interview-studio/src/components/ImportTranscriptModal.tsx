// 转录导入弹窗（从 Replay 页抽出复用）：md/txt/SRT/JSON → /api/transcript/import，
// sha256+num+round 三元组去重。prefill 非空时绑定字段锁死（面试空间轮次入口）。
import React, { useState } from 'react';
import { PrimaryButton, SecondaryButton, Modal } from './ui';
import * as icons from '../components/icons';
import { api } from '../state/source';

export const ROUNDS = ['一面', '二面', '三面', 'HR面', '终面', '笔试'];

export function ImportTranscriptModal({ onClose, onDone, prefill }: {
  onClose: () => void;
  onDone: () => void;
  prefill?: { application_num: number; round: string } | null;
}) {
  const [text, setText] = useState('');
  const [appNum, setAppNum] = useState(prefill ? String(prefill.application_num) : '');
  const [round, setRound] = useState(prefill?.round || '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api.post<{ session_id: string; utterances: number; reused: boolean }>('/api/transcript/import', {
        text, application_num: appNum ? Number(appNum) : null, round: round || null,
      });
      setMsg(`${r.reused ? '♻ 已导入过，复用 session（不重复计数）' : `✓ 已导入：${r.utterances} 条 utterance（角色 unknown 待确认）`}——${r.session_id.slice(0, 8)}`);
      setTimeout(onDone, 1000);
    } catch (e) {
      setMsg(`✗ ${e instanceof Error ? e.message : e}`);
      setBusy(false);
    }
  };
  return (
    <Modal title="导入真实转录（hash 去重 · 确认对齐才计入频率）" onClose={onClose} wide
      footer={<><SecondaryButton onClick={onClose}>取消</SecondaryButton>
        <PrimaryButton data-testid="import-go" disabled={busy || text.trim().length < 10} onClick={go}>导入</PrimaryButton></>}>
      <div className="warn-bar"><icons.IconWarn size={15} />转录是<b>真实面试记录</b>：导入后先切分问题、确认角色与对齐，人工确认后才计入频率分母。原文永不被改写。</div>
      <textarea data-testid="import-text" rows={12} value={text} onChange={(e) => setText(e.target.value)}
        placeholder={'支持 md/txt（带「面试官：/我：」标签的行会单独成段）、SRT、JSON 数组。\n粘贴转录全文…'}
        style={{ width: '100%', background: 'var(--d-surface-2)', border: '1px solid var(--d-border)', borderRadius: 8, padding: 12, lineHeight: 1.7, fontFamily: 'inherit', color: 'var(--d-text)', fontSize: 15 }} />
      <div style={{ display: 'flex', gap: 10 }}>
        <input data-testid="import-app" value={appNum} onChange={(e) => setAppNum(e.target.value.replace(/\D/g, ''))} placeholder="申请编号（可空）" readOnly={!!prefill}
          style={{ width: 140, background: 'var(--d-surface-2)', border: '1px solid var(--d-border)', borderRadius: 8, padding: '8px 10px', ...(prefill ? { opacity: 0.7 } : {}) }} />
        <select value={round} onChange={(e) => setRound(e.target.value)} disabled={!!prefill}
          style={{ background: 'var(--d-surface-2)', border: '1px solid var(--d-border)', borderRadius: 8, padding: '8px 10px', ...(prefill ? { opacity: 0.7 } : {}) }}>
          <option value="">轮次（可空）</option>
          {ROUNDS.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        {prefill ? <span className="t-caption" style={{ alignSelf: 'center' }} data-testid="import-prefill">已绑定 #{prefill.application_num} · {prefill.round}</span> : null}
      </div>
      {msg ? <div className={msg.startsWith('✗') ? 'warn-bar' : 'hint-note'}>{msg}</div> : null}
    </Modal>
  );
}
