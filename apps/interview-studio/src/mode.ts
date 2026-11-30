// 构建模式判定：vite dev server 固定 demo 源（隔离 fixture）；
// vite build 产物（import.meta.env.DEV 静态替换为 false）只含 api 源。
// 本文件不得 import 任何带数据的模块——两棵树都要引用它。
export const MODE: 'demo' | 'api' = import.meta.env.DEV ? 'demo' : 'api';
