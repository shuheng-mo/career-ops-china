// demo 模式路由（vite dev server 专用；生产构建被死代码消除，fixture 不进 dist）
import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell as AppShellDemo } from './shell/AppShellDemo';
import { OverviewPage } from './pages/OverviewDemo';
import { KnowledgePage } from './pages/KnowledgeDemo';
import { InterviewsPage } from './pages/InterviewsDemo';
import { PracticePage } from './pages/PracticeDemo';
import { ReplayPage } from './pages/ReplayDemo';

export default function AppDemo() {
  return (
    <Routes>
      <Route path="/practice" element={<PracticePage />} />
      <Route
        path="*"
        element={
          <AppShellDemo>
            <Routes>
              <Route path="/overview" element={<OverviewPage />} />
              <Route path="/knowledge" element={<KnowledgePage />} />
              <Route path="/interviews" element={<InterviewsPage />} />
              <Route path="/replay" element={<ReplayPage />} />
              <Route path="*" element={<Navigate to="/overview" replace />} />
            </Routes>
          </AppShellDemo>
        }
      />
    </Routes>
  );
}
