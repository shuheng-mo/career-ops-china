// 模式分流：dev server（import.meta.env.DEV=true）→ demo 树（fixture）；
// 构建产物 → api 树（真实后端）。demo 模块经动态 import 引入，生产构建死代码消除。
import React, { Suspense, lazy } from 'react';
import { MODE } from './mode';

const DemoRoutes = MODE === 'demo' ? lazy(() => import('./AppDemo')) : null;
const ApiRoutes = MODE === 'api' ? lazy(() => import('./AppApi')) : null;

function BootSplash() {
  return (
    <div style={{ height: '100vh', display: 'grid', placeItems: 'center', background: '#141019', color: '#8b8494' }}>
      Interview Studio 启动中…
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<BootSplash />}>
      {DemoRoutes ? <DemoRoutes /> : ApiRoutes ? <ApiRoutes /> : null}
    </Suspense>
  );
}
