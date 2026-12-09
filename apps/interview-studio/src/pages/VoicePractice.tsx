// 语音面板（纯 UI 视图）：采集生命周期在 VoiceCaptureProvider（App 级，切页不断流）。
// 练习上下文（Practice 页内嵌）与真实面试上下文（/voice）共用本面板，按 binding 区分。
import React, { useState } from 'react';
import { PrimaryButton, SecondaryButton, SectionLabel } from '../components/ui';
import * as icons from '../components/icons';
import type { PracticeModeId } from '../types';
import { MODE_KIND } from '../state/queue';
import { useVoiceCapture } from '../state/voiceCapture';

const MODES: { id: PracticeModeId; label: string }[] = [
  { id: 'recall', label: '盲测（独立）' },
  { id: 'read', label: '精读（辅助）' },
  { id: 'mock', label: '模拟面试（独立连答）' },
];

export function VoicePracticePanel({ onFinished, realSession }: {
  onFinished: () => void;
  // 真实面试转录绑定（/voice 路由）：real_record_only 模式 + WS start 透传岗位轮次，
  // 不出练习模式选择（与练习上下文互不污染）。
  realSession?: { applicationNum: number; round: string };
}) {
  const voice = useVoiceCapture();
  const { state, binding, live, finals, hint, locked, err, summary } = voice;
  const isReal = !!realSession;
  const [mode, setMode] = useState<PracticeModeId>('recall');
  const [confirming, setConfirming] = useState(false);

  const activeBinding = binding ?? (isReal && state !== 'idle' ? { applicationNum: realSession!.applicationNum, round: realSession!.round } : null);
  const liveState = state !== 'idle' ? state : null; // 有进行中/刚结束的会话 → 显示对应态

  if (!liveState || liveState === 'finished') {
    const justFinished = liveState === 'finished';
    return (
      <div className="stage" style={{ padding: 20, display: 'grid', gap: 12 }} data-testid={justFinished ? 'voice-done' : 'voice-panel'}>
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
          ? '麦克风采集（16k PCM）→ 实时转写 → 落盘绑定本轮次。不出任何提词或参考答案（真实面试铁律）。切到其他页面转录不会中断，完成后回到本页收尾。'
          : '麦克风采集（16k PCM）→ 实时转写 → 按所选模式提词。语音与文字共用同一练习语义（独立/辅助），事件同路落盘。'}</div>
        {justFinished ? (
          <>
            <div className="t-secondary" data-testid="voice-summary">
              {summary?.discarded
                ? '本场没有提问、转写或评分——已丢弃，不进 Replay。'
                : `转写 ${summary?.finals ?? 0} 句、事件已落盘。本场已保留，可在复盘页回看完整文字记录。`}
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <PrimaryButton className="btn-sm" data-testid="voice-done-ok" onClick={() => { voice.reset(); onFinished(); }}>完成</PrimaryButton>
            </div>
          </>
        ) : (
          <div style={{ display: 'flex', gap: 10 }}>
            <PrimaryButton data-testid="voice-start" onClick={() => setConfirming(true)}><icons.IconMic size={15} />开始语音采集</PrimaryButton>
          </div>
        )}
        {confirming ? (
          <div className="warn-bar" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
            <div>
              <b>即将开始麦克风采集。</b><br />
              数据去向：音频仅发送到本机 server（127.0.0.1），再由 server 转发到你配置的 ASR 服务——未配置时为本地 mock 演练，不外发。<br />
              费用：云端 ASR 按量计费（如百炼 fun-asr 约 1.19 元/小时），本场默认预算 3 元/90 分钟，到限自动停云转写并降级文本。<br />
              {isReal ? '转录期间可以切换到其他页面做别的事——转录继续；刷新或关闭标签页会中断（有确认提示）。' : ''}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <PrimaryButton className="btn-sm" data-testid="voice-confirm" onClick={() => {
                setConfirming(false);
                void voice.start(isReal
                  ? { mvpMode: 'real_record_only', binding: { applicationNum: realSession!.applicationNum, round: realSession!.round } }
                  : { mvpMode: MODE_KIND[mode].mvpMode, binding: null });
              }}>确认开始</PrimaryButton>
              <SecondaryButton className="btn-sm" onClick={() => setConfirming(false)}>取消</SecondaryButton>
            </div>
          </div>
        ) : null}
        {err ? <div className="warn-bar">{err}</div> : null}
      </div>
    );
  }

  return (
    <div className="stage" style={{ padding: 20, display: 'grid', gap: 12 }} data-testid="voice-live-panel">
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <span className={`chip ${state === 'recording' ? 'chip-ok' : ''} chip-lg`}>{state === 'recording' ? '● 录制中' : state === 'stopping' ? '收尾中…' : '连接中…'}</span>
        {activeBinding ? (
          <span className="t-secondary num">#{activeBinding.applicationNum} · {activeBinding.round}</span>
        ) : null}
        <span className="t-secondary num">转写 {finals.length} 句</span>
        <span style={{ flex: 1 }} />
        {!isReal ? (
          <SecondaryButton className="btn-sm" disabled={state !== 'recording' || locked} onClick={voice.sendLock}>
            <icons.IconLock size={13} />{locked ? '已锁定当前定位' : '锁定定位'}
          </SecondaryButton>
        ) : null}
        <PrimaryButton className="btn-sm" data-testid="voice-stop" disabled={state !== 'recording'} onClick={voice.stop}><icons.IconX size={13} />停止采集</PrimaryButton>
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
