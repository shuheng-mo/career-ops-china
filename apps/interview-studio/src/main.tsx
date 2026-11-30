import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './styles/tokens.css';
import './styles/base.css';

// demo 树需要 DemoProvider（overlay store）；api 树需要 StudioProvider（真实数据源）。
// 两个 Provider 模块都经动态 import 引入：生产构建只含 api 路径，fixture/模拟时钟不进 dist。
const root = ReactDOM.createRoot(document.getElementById('root')!);
const render = (wrap: (app: React.ReactNode) => React.ReactNode) => {
  root.render(<React.StrictMode><BrowserRouter>{wrap(<App />)}</BrowserRouter></React.StrictMode>);
};

if (import.meta.env.DEV) {
  import('./state/store').then(({ DemoProvider }) => render((app) => <DemoProvider>{app}</DemoProvider>));
} else {
  import('./state/source').then(({ StudioProvider }) => render((app) => <StudioProvider>{app}</StudioProvider>));
}
