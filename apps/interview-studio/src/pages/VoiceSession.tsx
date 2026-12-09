// 真实面试转录（/voice）：从面试空间轮次记录带参进入——application_num + round 绑定，
// real_record_only 模式（只记录不提词），WS start 透传绑定供 session 落盘关联轮次。
// 无绑定参数不渲染采集面板（保持数据完整性，不裸录）。
import React from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Page } from '../shell/PageFrame';
import { useStudio } from '../state/source';
import { PrimaryButton, SecondaryButton, SectionLabel } from '../components/ui';
import * as icons from '../components/icons';
import { VoicePracticePanel } from './VoicePractice';

const ROUND_WHITELIST = ['一面', '二面', '三面', 'HR面', '终面', '笔试'];

export function VoiceSessionPage() {
  const { applications } = useStudio();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const numRaw = sp.get('application');
  const round = sp.get('round') || '';

  const num = numRaw && /^\d+$/.test(numRaw) ? Number(numRaw) : null;
  const app = num ? (applications?.applications || []).find((a) => a.num === num) || null : null;
  const invalid: string | null =
    !num ? '缺少 application 参数——请从面试空间的轮次记录进入。'
      : !ROUND_WHITELIST.includes(round) ? `round 参数必须是 ${ROUND_WHITELIST.join(' / ')}。`
        : !app ? 'tracker 快照里没有该编号（快照滞后时先跑 npm run tracker:export）。'
          : null;

  if (invalid) {
    return (
      <Page title="真实面试转录" sub="实时转写本场面试，绑定岗位与轮次。">
        <div className="stage" style={{ padding: 48 }}>
          <SectionLabel>绑定信息不完整</SectionLabel>
          <div className="t-secondary" style={{ marginTop: 8 }}>{invalid}</div>
          <div style={{ marginTop: 14 }}>
            <SecondaryButton onClick={() => nav('/interviews')}>回面试空间选择轮次</SecondaryButton>
          </div>
        </div>
      </Page>
    );
  }

  return (
    <Page title="真实面试转录" sub="只记录不提词——转写自动绑定岗位与轮次，结束后在轮次下可见。">
      <div style={{ display: 'grid', gap: 14, overflowY: 'auto', minHeight: 0 }}>
        <section className="stage" style={{ padding: '16px 22px' }} data-testid="voice-binding">
          <SectionLabel mono="real_record_only · 绑定 session">
            {`#${num} ${app!.company} · ${round}`}
          </SectionLabel>
          <div className="t-secondary" style={{ marginTop: 4 }}>
            {app!.role} · 转写文本与轮次关联，供复盘（Replay）与对照复盘使用。
          </div>
          <div className="t-caption" style={{ marginTop: 6 }}>
            音频来自 Mac 麦克风：戴耳机时通常只录到自己（复盘自己的回答为主）；外放时对方声音也会串进麦克风。系统音频捕获需要屏幕共享能力，暂不支持。
          </div>
        </section>
        <VoicePracticePanel
          realSession={{ applicationNum: num!, round }}
          onFinished={() => nav(`/interviews?application=${num}`)}
        />
      </div>
    </Page>
  );
}
