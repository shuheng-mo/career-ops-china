import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 绑定 127.0.0.1：本地应用，不对外暴露。
// dev server 固定走 demo 源（fixture）；生产构建（vite build）里 import.meta.env.DEV
// 被静态替换为 false，demo 数据源与模拟时钟死代码消除，不进 dist。
export default defineConfig({
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5183, strictPort: true },
  preview: { host: '127.0.0.1', port: 5184, strictPort: true },
  build: { outDir: 'dist', sourcemap: false },
});
