// api 模式路由（生产构建）：真实后端数据
import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShellApi } from './shell/AppShellApi';
import { VoiceCaptureProvider } from './state/voiceCapture';
import { OverviewPage } from './pages/Overview';
import { KnowledgePage } from './pages/Knowledge';
import { InterviewsPage } from './pages/Interviews';
import { VoiceSessionPage } from './pages/VoiceSession';
import { PracticePage } from './pages/Practice';
import { ReplayPage } from './pages/Replay';

export default function AppApi() {
  return (
    // 采集 Provider 挂路由外层：shell 页与整页练习共享同一采集会话，切页不断流
    <VoiceCaptureProvider>
      <Routes>
        {/* 练习整页无 rail：专注态（与已验收 demo 一致）；板 + 会话都在 /practice 下 */}
        <Route path="/practice" element={<PracticePage />} />
        <Route
          path="*"
          element={
            <AppShellApi>
              <Routes>
                <Route path="/overview" element={<OverviewPage />} />
                <Route path="/knowledge" element={<KnowledgePage />} />
                <Route path="/interviews" element={<InterviewsPage />} />
                <Route path="/voice" element={<VoiceSessionPage />} />
                <Route path="/replay" element={<ReplayPage />} />
                <Route path="*" element={<Navigate to="/overview" replace />} />
              </Routes>
            </AppShellApi>
          }
        />
      </Routes>
    </VoiceCaptureProvider>
  );
}
