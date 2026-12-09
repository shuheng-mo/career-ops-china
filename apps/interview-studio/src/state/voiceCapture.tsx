// 语音采集全局 Provider（App 级生命周期）：WS/AudioContext/麦克风流挂在 shell 层，
// SPA 路由切换不再中断转录——页面组件只是视图。刷新/关闭标签页由 beforeunload 原生拦截。
// 采集链路与已验收的 VoicePracticePanel 完全一致（getUserMedia → AudioWorklet 16k PCM
// → WS /ws/capture → 实时转写/按模式提词；real_record_only 由服务端 fastpath 不出提词）。
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

export type VoiceState = 'idle' | 'connecting' | 'recording' | 'stopping' | 'finished';

export interface VoiceBinding {
  applicationNum: number;
  round: string;
}

export interface VoiceStartArgs {
  mvpMode: string;
  binding?: VoiceBinding | null;
}

interface HintMsg {
  blind?: boolean;
  decision?: string;
  block?: { block_id: string; body?: string; frontMatter?: { anchors?: string[] } } | null;
  blockId?: string;
  candidates?: { blockId: string }[];
  questionText?: string;
}

interface VoiceCapture {
  state: VoiceState;
  binding: VoiceBinding | null;
  mvpMode: string | null;
  live: string;
  finals: string[];
  hint: HintMsg | null;
  locked: boolean;
  err: string | null;
  summary: { finals: number; discarded: boolean } | null;
  start: (args: VoiceStartArgs) => Promise<void>;
  stop: () => void;
  sendLock: () => void;
  reset: () => void;
}

const Ctx = createContext<VoiceCapture | null>(null);

export function VoiceCaptureProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<VoiceState>('idle');
  const [binding, setBinding] = useState<VoiceBinding | null>(null);
  const [mvpMode, setMvpMode] = useState<string | null>(null);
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
  const finalsRef = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;

  const teardown = useCallback(() => {
    try { nodeRef.current?.disconnect(); } catch { /* 已断 */ }
    try { streamRef.current?.getTracks().forEach((t) => t.stop()); } catch { /* 已停 */ }
    try { ctxRef.current?.close().catch(() => { /* 已关 */ }); } catch { /* 已关 */ }
    try { wsRef.current?.close(); } catch { /* 已断 */ }
    nodeRef.current = null; streamRef.current = null; ctxRef.current = null; wsRef.current = null;
  }, []);

  // 会话收尾（stop 服务端确认 / WS 断连兜底）
  const finishUp = useCallback((discarded: boolean) => {
    if (stoppingRef.current === false && stateRef.current === 'finished') return;
    stoppingRef.current = false;
    teardown();
    setState('finished');
    setSummary({ finals: finalsRef.current, discarded });
  }, [teardown]);

  useEffect(() => () => teardown(), [teardown]);

  // 刷新/关闭标签页拦截：转录进行中不静默丢失（SPA 内切页不受影响——Provider 在 shell 层）
  useEffect(() => {
    if (state !== 'recording' && state !== 'connecting') return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [state]);

  const start = useCallback(async (args: VoiceStartArgs) => {
    setErr(null); setHint(null); setFinals([]); finalsRef.current = 0; setLive(''); setLocked(false); setSummary(null);
    setBinding(args.binding ?? null);
    setMvpMode(args.mvpMode);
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
        const startMsg: Record<string, unknown> = { type: 'start', mode: args.mvpMode };
        if (args.binding) {
          startMsg.application_num = args.binding.applicationNum;
          startMsg.round = args.binding.round;
        }
        ws.send(JSON.stringify(startMsg));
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
          if (m.state === 'finished') {
            if (stopTimer) clearTimeout(stopTimer);
            finishUp(!!m.discarded);
            return;
          }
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
  }, [finishUp, teardown]);

  const stop = useCallback(() => {
    if (!wsRef.current || stateRef.current !== 'recording') return;
    setState('stopping');
    stoppingRef.current = true;
    try { streamRef.current?.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
    try { ctxRef.current?.close().catch(() => { /* ignore */ }); } catch { /* ignore */ }
    try { wsRef.current.send(JSON.stringify({ type: 'stop' })); } catch { finishUp(false); return; }
    setTimeout(() => finishUp(false), 8000);
  }, [finishUp]);

  const sendLock = useCallback(() => {
    try { wsRef.current?.send(JSON.stringify({ type: 'lock', locked: true })); } catch { /* ignore */ }
  }, []);

  const reset = useCallback(() => {
    setState('idle');
    setBinding(null);
    setMvpMode(null);
    setSummary(null);
  }, []);

  const value = useMemo(() => ({
    state, binding, mvpMode, live, finals, hint, locked, err, summary, start, stop, sendLock, reset,
  }), [state, binding, mvpMode, live, finals, hint, locked, err, summary, start, stop, sendLock, reset]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useVoiceCapture(): VoiceCapture {
  const c = useContext(Ctx);
  if (!c) throw new Error('useVoiceCapture 必须在 VoiceCaptureProvider 内使用');
  return c;
}
