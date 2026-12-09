// 语音练习（M4）：移植自已验收的 legacy 采集链路——getUserMedia → AudioWorklet 16k PCM
// → WS /ws/capture（token 鉴权）→ 实时转写/按模式提词（服务端 FastPath 闸门）。
// 云连接披露前置确认；停止收尾（尾段转写 + 空场丢弃判定服务端完成）；断连释放全部资源。
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PrimaryButton, SecondaryButton, SectionLabel } from '../components/ui';
import * as icons from '../components/icons';
import type { PracticeModeId } from '../types';
import { MODE_KIND } from '../state/queue';

const MODES: { id: PracticeModeId; label: string }[] = [
  { id: 'recall', label: '盲测（独立）' },
  { id: 'read', label: '精读（辅助）' },
  { id: 'mock', label: '模拟面试（独立连答）' },
];

interface HintMsg {
  blind?: boolean;
  decision?: string;
  block?: { block_id: string; body?: string; frontMatter?: { anchors?: string[] } } | null;
  blockId?: string;
  candidates?: { blockId: string }[];
  questionText?: string;
}

export function VoicePracticePanel({ onFinished, realSession }: {
  onFinished: () => void;
  // 真实面试转录绑定（/voice 路由）：real_record_only 模式 + WS start 透传岗位轮次，
  // 不出练习模式选择（与练习上下文互不污染）。
  realSession?: { applicationNum: number; round: string };
}) {
  const [mode, setMode] = useState<PracticeModeId>('recall');
  const isReal = !!realSession;
  const [confirming, setConfirming] = useState(false);
  const [state, setState] = useState<'idle' | 'connecting' | 'recording' | 'stopping' | 'finished'>('idle');
  const [live, setLive] = useState('');
  const [finals, setFinals] = useState<string[]>([]);
  const [hint, setHint] = useState<HintMsg | null>(null);
  const [locked, setLocked] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ finals: number; discarded: boolean } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nodeRef = useRef<AudioWorkletNode | null>(null);
  const stoppingRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  const teardown = useCallback(() => {
    try { nodeRef.current?.disconnect(); } catch { /* 已断 */ }
    try { streamRef.current?.getTracks().forEach((t) => t.stop()); } catch { /* 已停 */ }
    try { ctxRef.current?.close().catch(() => { /* 已关 */ }); } catch { /* 已关 */ }
    try { wsRef.current?.close(); } catch { /* 已断 */ }
    nodeRef.current = null; streamRef.current = null; ctxRef.current = null; wsRef.current = null;
  }, []);

  useEffect(() => () => teardown(), [teardown]);

  const finishUp = useCallback((discarded: boolean) => {
    if (stoppingRef.current === false && stateRef.current === 'finished') return;
    stoppingRef.current = false;
    teardown();
    setState('finished');
    setSummary({ finals: finalsRef.current, discarded });
  }, [teardown]);
  const finalsRef = useRef(0);

  const start = async () => {
    setErr(null); setHint(null); setFinals([]); finalsRef.current = 0; setLive(''); setLocked(false); setSummary(null);
    setState('connecting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } });
      streamRef.current = stream;
      const ctx = new AudioContext();
      if (ctx.state === 'suspended') await ctx.resume();
      await ctx.audioWorklet.addModule('worklet.js');
      ctxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(ctx, 'pcm-16k');
      const mute = ctx.createGain();
      mute.gain.value = 0;
      node.connect(mute).connect(ctx.destination);
      nodeRef.current = node;

      const token = sessionStorage.getItem('studio-token') || '';
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${location.host}/ws/capture?token=${encodeURIComponent(token)}`);
      wsRef.current = ws;
      let stopTimer: ReturnType<typeof setTimeout> | null = null;
      ws.addEventListener('open', () => {
        setState('recording');
        ws.send(JSON.stringify(isReal
          ? { type: 'start', mode: 'real_record_only', application_num: realSession!.applicationNum, round: realSession!.round }
          : { type: 'start', mode: MODE_KIND[mode].mvpMode }));
        src.connect(node);
      });
      node.port.onmessage = (e) => {
        if (e.data?.type === 'pcm' && ws.readyState === WebSocket.OPEN && stateRef.current === 'recording') {
          const bytes = new Uint8Array(e.data.data);
          let binary = '';
          for (let i = 0; i < bytes.length; i += 0x8000) {
            binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000) as unknown as number[]);
          }
          ws.send(JSON.stringify({ type: 'pcm', data: btoa(binary) }));
        }
      };
      ws.addEventListener('message', (e) => {
        const m = JSON.parse(String(e.data));
        if (m.type === 'state') {
          if (m.state === 'finished') { if (stopTimer) clearTimeout(stopTimer); finishUp(!!m.discarded); return; }
          if (m.locked !== undefined) setLocked(!!m.locked);
        }
        if (m.type === 'asr' && m.event?.text) {
          if (m.event.type === 'final') { finalsRef.current += 1; setFinals((f) => [...f, m.event.text]); setLive(''); }
          else setLive(m.event.text);
        }
        if (m.type === 'hint') setHint(m);
        if (m.type === 'error') setErr(m.message);
      });
      ws.addEventListener('close', () => {
        if (stateRef.current === 'stopping') finishUp(false);
        else if (stateRef.current === 'recording') { setErr('连接已断开（资源已释放；已落盘的转写保留）'); finishUp(false); }
      });
    } catch (e) {
      setErr(`启动失败：${e instanceof Error ? e.message : e}（文本练习始终可用）`);
      teardown();
      setState('idle');
    }
  };

  const stop = () => {
    if (!wsRef.current || state !== 'recording') return;
    setState('stopping');
    stoppingRef.current = true;
    try { streamRef.current?.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
    try { ctxRef.current?.close(); } catch { /* ignore */ }
    try { wsRef.current.send(JSON.stringify({ type: 'stop' })); } catch { finishUp(false); return; }
    setTimeout(() => finishUp(false), 8000);
  };

  if (state === 'idle') {
    return (
      <div className="stage" style={{ padding: 20, display: 'grid', gap: 12 }} data-testid="voice-panel">
        <SectionLabel mono="ASR provider 以启动终端为准">{isReal ? '真实面试转录（只记录不提词）' : '语音练习（实验）'}</SectionLabel>
        {isReal ? (
          <div className="seg">
            <button className="on">真实面试 · 转录</button>
          </div>
        ) : (
          <div className="seg">
            {MODES.map((m) => (
              <button key={m.id} className={mode === m.id ? 'on' : ''} onClick={() => setMode(m.id)}>{m.label}</button>
            ))}
          </div>
        )}
        <div className="t-secondary">{isReal
          ? '麦克风采集（16k PCM）→ 实时转写 → 落盘绑定本轮次。不出任何提词或参考答案（真实面试铁律）。'
          : '麦克风采集（16k PCM）→ 实时转写 → 按所选模式提词。语音与文字共用同一练习语义（独立/辅助），事件同路落盘。'}</div>
        <div style={{ display: 'flex', gap: 10 }}>
          <PrimaryButton data-testid="voice-start" onClick={() => setConfirming(true)}><icons.IconMic size={15} />开始语音采集</PrimaryButton>
        </div>
        {confirming ? (
          <div className="warn-bar" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
            <div>
              <b>即将开始麦克风采集。</b><br />
              数据去向：音频仅发送到本机 server（127.0.0.1），再由 server 转发到你配置的 ASR 服务——未配置时为本地 mock 演练，不外发。<br />
              费用：云端 ASR 按量计费（如百炼 fun-asr 约 1.19 元/小时），本场默认预算 3 元/90 分钟，到限自动停云转写并降级文本。
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <PrimaryButton className="btn-sm" data-testid="voice-confirm" onClick={() => { setConfirming(false); start(); }}>确认开始</PrimaryButton>
              <SecondaryButton className="btn-sm" onClick={() => setConfirming(false)}>取消</SecondaryButton>
            </div>
          </div>
        ) : null}
        {err ? <div className="warn-bar">{err}</div> : null}
      </div>
    );
  }

  if (state === 'finished') {
    return (
      <div className="stage" style={{ padding: 26, display: 'grid', gap: 10, alignContent: 'center', textAlign: 'center' }} data-testid="voice-done">
        <div className="t-block-title">采集已结束</div>
        {summary?.discarded
          ? <div className="t-secondary">本场没有提问、转写或评分——已丢弃，不进 Replay。</div>
          : <div className="t-secondary num">转写 {summary?.finals ?? finals.length} 句、事件已落盘。本场已保留，可在复盘页回看完整文字记录。</div>}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
          <PrimaryButton className="btn-sm" onClick={onFinished}>完成</PrimaryButton>
        </div>
      </div>
    );
  }

  return (
    <div className="stage" style={{ padding: 20, display: 'grid', gap: 12 }} data-testid="voice-live-panel">
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <span className={`chip ${state === 'recording' ? 'chip-ok' : ''} chip-lg`}>{state === 'recording' ? '● 录制中' : state === 'stopping' ? '收尾中…' : '连接中…'}</span>
        <span className="t-secondary num">转写 {finals.length} 句</span>
        <span style={{ flex: 1 }} />
        <SecondaryButton className="btn-sm" disabled={state !== 'recording' || locked} onClick={() => wsRef.current?.send(JSON.stringify({ type: 'lock', locked: true }))}>
          <icons.IconLock size={13} />{locked ? '已锁定当前定位' : '锁定定位'}
        </SecondaryButton>
        <PrimaryButton className="btn-sm" data-testid="voice-stop" disabled={state !== 'recording'} onClick={stop}><icons.IconX size={13} />停止采集</PrimaryButton>
      </div>
      <div className="t-transcript" style={{ background: 'var(--d-surface-2)', borderRadius: 10, padding: 12, minHeight: 56 }}>
        {live ? <span className="t-secondary">⏳ {live}</span> : <span className="t-caption">（实时转写预览）</span>}
      </div>
      {finals.length ? (
        <div style={{ display: 'grid', gap: 4, maxHeight: 200, overflowY: 'auto' }}>
          {finals.map((f, i) => <div key={i} className="t-transcript">🟢 {f}</div>)}
        </div>
      ) : null}
      {hint ? (
        <div className="panel" style={{ padding: 12 }} data-testid="voice-hint">
          {hint.blind ? (
            <div className="t-secondary">🙈 盲测中——口头作答，不显示定位（本场结束后可在复盘页看轨迹）。</div>
          ) : hint.decision === 'hit' && (hint.block || hint.blockId) ? (
            <>
              <div className="chip chip-ok">命中 {hint.block?.block_id || hint.blockId}</div>
              {hint.block?.body ? <pre className="t-read" style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', marginTop: 8 }}>{hint.block.body}</pre> : null}
            </>
          ) : hint.decision === 'candidates' ? (
            <div className="t-secondary">❓ 候选：{(hint.candidates || []).map((c) => c.blockId).join('、')}</div>
          ) : (
            <div className="t-secondary">未命中（知识缺口——本场结束后可复盘补块）。</div>
          )}
        </div>
      ) : null}
      {err ? <div className="warn-bar">{err}{String(err).includes('BUDGET') ? '（已到本场预算上限）' : ''}</div> : null}
    </div>
  );
}
