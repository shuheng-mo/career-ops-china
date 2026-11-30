# Interview Studio 最短真实试用指南

> 面向首次用真实数据走完整闭环。全部本地运行（127.0.0.1），零云端依赖即可走通文字路径。

## 0. 启动

```bash
cd <repo>
npm install                                  # 首次
npm --prefix apps/interview-studio install   # 首次
npm run interview:studio:build               # 首次或前端更新后
npm run interview:studio
# 终端打印 http://127.0.0.1:8790/?token=… ——浏览器打开（token 每次启动随机）
```

## 1. 首次建库（CV → 种子 → 可练习块）

- 工作台（空库时）→「从简历建立（粘贴 CV）」→ 生成种子（幂等，重复粘贴不重建）；
- 或直接「写一个问答」手建成块（立即可练习）；
- 深挖与 LLM 起草走 Claude Code（Web 不自动调模型）：
  `npm run interview:kb -- dig prepare` → 在 CC 里答 → `drafts export` 起草 → `approve --file <drafts.json>`（experience 类断言须过事实闸门）。

## 2. 准备（Pack）

- 面试页选择公司 →「构建 Pack」（tracker 经统一后端读取）→ 展开看选块/硬闸门/缺口 →「阅读全文」→「冻结」（此后知识库变化不影响本包）。

## 3. 训练（文字为主，语音可选）

- 练习页选模式：主动回忆/随机抽查/模拟面试 = **独立**（计入掌握度样本）；精读 = 辅助；
- 盲测提交前看不到任何参考；「要个提示」会把该题**不可逆地**转为辅助（如实记录，不是惩罚）；
- 重复评级以最后一次为准；刷新/重启可从练习板恢复未收尾的场；
- 语音（实验）：练习页 →「语音练习」→ 确认披露（数据去向/费用/预算）后采集；provider 未配置时为本地 mock 演练，不外发音频。

## 4. 导入真实转录（仅本人已获同意的面试）

- 复盘页 →「导入转录」→ 粘贴文本（md/srt/json）→ 同 hash+申请+轮次自动去重；
- 三段工作流（每段：导出任务 JSON → 交给 Claude Code → 结果粘贴回填）：① 切分问题 ② 对齐知识块 ③ 评审复盘；
- 角色下拉可纠正（原文不改写）；对齐「确认」后频率即时更新——**确认对齐的真实场才计入频率分母**；
- 事实冲突块进硬闸门：核验前不进练习、不计掌握度。

## 5. 回答演进

- 知识库抽屉 →「编辑回答」：保存 = 新 revision（旧版自动快照可回看）；他人/别处先改过则 409，重载后再改（不覆盖）；
- 复盘发现的新问题：收录为新块 / 提案 alias 合并（去工作台 patch 面板批准并应用）/ 暂存；
- patch 应用时重验版本，过期自动 stale 不写入。

## CLI 交接点（Web 不替代）

`interview:kb`：dig / drafts / approve / review / patch / pack / transcript / doctor；`npm run interview`：飞书轮次管理；`npm run test:interview` 与 `npm run interview:studio:test`：回归。

## 隐私底线

数据全部在 `interview-prep/`（gitignored）；删除该目录即清空；演示数据只存在于 dev 构建与测试（生产 bundle 零 fixture，产物级断言防回归）。
