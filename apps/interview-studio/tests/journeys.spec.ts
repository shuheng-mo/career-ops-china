// SPEC §7 验收旅程 A–G（断言状态，不只截图）。每个测试独立 context（localStorage 隔离）。
import { expect, test } from '@playwright/test';

const clean = async (page: import('@playwright/test').Page) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
};

async function setScenario(page: import('@playwright/test').Page, id: string) {
  await page.getByRole('button', { name: '设置' }).click();
  await page.getByTestId(`scenario-${id}`).click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
}

// ---------------------------------------------------------------- A 冷启动
test.describe('A 冷启动', () => {
  test('A1 CV 种子建立 → 第一答 → 知识库列表（不出现假面试统计）', async ({ page }) => {
    await clean(page);
    await setScenario(page, 'fresh');
    await page.goto('/overview');
    await expect(page.getByText('从简历建立面试知识库')).toBeVisible();
    // 没有任何虚构统计
    await expect(page.getByText(/被问|掌握度读数|还有 \d+ 天/)).toHaveCount(0);

    await page.getByText('从简历建立面试知识库').click();
    await page.getByTestId('cv-seed-confirm').click();
    await expect(page.getByText('回答第一个种子问题')).toBeVisible();

    // 第一答
    await page.getByRole('button', { name: /答第一题/ }).click();
    await expect(page).toHaveURL(/knowledge/);
    await page.getByTestId('edit-reference').fill('先讲数据怎么构建，再分执行/语义正确性，最后说实验边界。');
    await page.getByTestId('edit-save').click();
    await expect(page.getByText('已答').first()).toBeVisible();

    // 知识库种子列表可见，且无频率数字（冷启动不出现假面试统计）
    await page.goto('/knowledge');
    await expect(page.getByText('种子进度抽屉')).toBeVisible();
    await expect(page.getByText('项目架构取舍').first()).toBeVisible();
    await expect(page.getByText(/\/\d+ 场|\/7/)).toHaveCount(0);
  });

  test('A2 参考逐字稿导入只生成知识，不产生面试频率', async ({ page }) => {
    await clean(page);
    await setScenario(page, 'fresh');
    await page.goto('/overview');
    await page.getByText('导入参考逐字稿 / 笔记').click();
    await expect(page.getByText(/只生成知识/)).toBeVisible();
    await page.getByTestId('script-import-confirm').click();
    await page.goto('/knowledge');
    await expect(page.getByText('Agent 记忆压缩策略').first()).toBeVisible();
    await page.getByRole('button', { name: /Agent 记忆压缩策略/ }).click();
    await expect(page.getByTestId('detail-drawer')).toContainText('不计入面试频率'); // 来源标注（R07）
    await expect(page.getByText(/被问 \d+\/\d+/)).toHaveCount(0);
  });
});

// ---------------------------------------------------------------- B 备考路径（录屏）
test.describe('B 备考（Pack 阅读 + 硬闸门 + 冻结快照）', () => {
  test('B1 Overview → #337 终面 → Pack → q01 → 练习；返回保留上下文', async ({ page }) => {
    await clean(page);
    await page.goto('/overview');
    await expect(page.getByTestId('hero-next')).toContainText('星桥智能 · 终面');
    await expect(page.getByTestId('hero-next')).toContainText('还有 4 天'); // R05：时钟派生（11-28 → 12-02）

    await page.getByTestId('hero-open-space').click();
    await expect(page).toHaveURL(/application=337/);
    await expect(page.getByText('轮次时间线')).toBeVisible();

    await page.getByTestId('open-pack').click();
    await expect(page.getByText('顺序阅读')).toBeVisible();
    await page.getByTestId('packrow-q01').click();
    await expect(page.getByTestId('pack-focus')).toContainText('Agent 评测体系');

    await page.getByRole('button', { name: /练习这一块/ }).click();
    await expect(page).toHaveURL(/practice\?block=q01/);
    await expect(page.getByTestId('practice-progress')).toContainText('第 1/1 问');

    await page.goBack(); // 返回保留上下文
    await expect(page.getByTestId('pack-focus')).toBeVisible();

    // q09 硬闸门
    await expect(page.getByText('硬闸门段')).toBeVisible();
    await expect(page.getByText('q09')).toBeVisible();

    // 冻结快照
    await page.getByTestId('freeze-pack').click();
    await expect(page.getByText('已冻结（快照）')).toBeVisible();
    await expect(page.getByText('不会', { exact: true })).toBeVisible();
  });
});

// ---------------------------------------------------------------- C 独立练习闭环（录屏）
test.describe('C 独立练习', () => {
  test('C1 q01 提交→揭示→自评→样本 4→5 恰好一次；频率不变；刷新不重复', async ({ page }) => {
    await clean(page);
    await page.goto('/practice?block=q01&mode=recall');
    await expect(page.getByTestId('q-meta')).toContainText('样本 4');
    // 锚点锁定（提交前不可见）
    await expect(page.getByText('锚点（提交后揭示）')).toBeVisible();

    await page.getByTestId('answer-input').fill('评测集构建口径 + 失败归因四类 + 实验边界。');
    await page.getByTestId('submit-answer').click();
    await expect(page.getByTestId('reveal-panel')).toBeVisible();
    await expect(page.getByTestId('reveal-panel')).toContainText('参考对照');

    await page.getByTestId('anchor-0').click();
    await page.getByTestId('rate-2').click();
    await expect(page.getByTestId('result-panel')).toContainText('4 → 5');
    await expect(page.getByTestId('result-panel')).toContainText('掌握度重算不在本页预估');

    await page.getByTestId('finish-session').click();
    await expect(page).toHaveURL(/replay/);
    await expect(page.getByText('主动回忆').first()).toBeVisible();

    // 知识库：样本 5、掌握度按 MVP 契约重算（最近 5 次均值 = 36%）、频率仍 6/7
    await page.goto('/knowledge?block=q01');
    await expect(page.getByTestId('detail-drawer')).toContainText('独立样本');
    await expect(page.getByTestId('detail-drawer').getByText('36%')).toBeVisible();
    await expect(page.getByTestId('detail-drawer')).toContainText('6/7');

    // 刷新/重复点击回归
    await page.reload();
    await expect(page.getByTestId('detail-drawer')).toContainText('6/7');
    await expect(page.getByText('已记录自评 2')).toHaveCount(0); // 不在练习页，同时确认无重复态
    await page.goto('/practice?block=q01&mode=recall');
    await expect(page.getByTestId('q-meta')).toContainText('样本 5'); // 只加了一次
  });

  test('C3 练习专注态有返回入口（无 rail 不迷路）', async ({ page }) => {
    await clean(page);
    // 开始板：直接深链打开（无应用内历史）→ 返回按钮回工作台
    await page.goto('/practice');
    await expect(page.getByTestId('exit-practice')).toBeVisible();
    await page.getByTestId('exit-practice').click();
    await expect(page).toHaveURL(/overview/);
    // 从工作台走进练习（有历史）→ 返回回到来源页
    await page.getByTestId('prep-q01').getByRole('button', { name: /开始练习/ }).click();
    await expect(page).toHaveURL(/practice/);
    await page.getByTestId('exit-practice').click();
    await expect(page).toHaveURL(/overview/);
    // 作答中退出：脏确认 → 返回
    await page.getByTestId('prep-q01').getByRole('button', { name: /开始练习/ }).click();
    await page.getByTestId('answer-input').fill('写了一半');
    await page.getByTestId('exit-practice').click();
    await expect(page.getByText('退出练习？')).toBeVisible();
    await page.getByTestId('exit-confirm').click();
    await expect(page).toHaveURL(/overview/);
  });

  test('C2 辅助路径（途中看提示）不改独立样本', async ({ page }) => {
    await clean(page);
    await page.goto('/practice?block=q01&mode=recall');
    await page.getByTestId('hint-button').click();
    await page.getByTestId('hint-confirm').click();
    await expect(page.getByText('已用提示 · 本题不计独立样本')).toBeVisible();
    await page.getByTestId('answer-input').fill('含糊作答……');
    await page.getByTestId('submit-answer').click();
    await page.getByTestId('rate-1').click();
    await expect(page.getByTestId('result-panel')).toContainText('不计入独立样本');
    await page.goto('/knowledge?block=q01');
    const samplesStat = page.getByTestId('detail-drawer').locator('.statpair', { hasText: '独立样本' });
    await expect(samplesStat.locator('.v')).toHaveText('4'); // 仍 4，辅助不计入
  });
});

// ---------------------------------------------------------------- D Answer Evolution（录屏）
test.describe('D 回答演进', () => {
  test('D1 选中 14:11 → 来源证据 → 完整 diff → 拒绝（v2 不变）', async ({ page }) => {
    await clean(page);
    await page.goto('/replay?session=S2&segment=2');
    await expect(page.getByTestId('analysis-panel')).toContainText('① 问题定位');
    await expect(page.getByTestId('analysis-panel')).toContainText('q01');
    await expect(page.getByTestId('analysis-panel')).toContainText('来源证据：S2 · 14:11');
    // R05：会话时点参考 v1 快照未存档
    await expect(page.getByTestId('analysis-panel')).toContainText('v1 · 快照未存档');

    await page.getByTestId('open-diff').click();
    await expect(page.getByText(/v2 → v3/)).toBeVisible();
    await page.getByTestId('diff-line-0').fill('新增段（编辑后）：指标口径 —— 判定标准与采样比例');
    await page.getByTestId('diff-reject').click();
    await expect(page.getByTestId('analysis-panel')).toContainText('已拒绝');
    await page.goto('/knowledge?block=q01');
    await expect(page.getByTestId('detail-drawer')).toContainText('当前 v2');
  });

  test('D2 确认生成 v3 一次；历史参考不被改写', async ({ page }) => {
    await clean(page);
    await page.goto('/replay?session=S2&segment=2');
    await page.getByTestId('open-diff').click();
    await page.getByTestId('diff-accept').click();
    await expect(page.getByTestId('analysis-panel')).toContainText('v3 已生效');
    await page.goto('/knowledge?block=q01');
    await expect(page.getByTestId('detail-drawer')).toContainText('当前 v3');
    // 历史会话仍按生效时间解析（v1 未知，不回溯）
    await page.goto('/replay?session=S2&segment=2');
    await expect(page.getByTestId('analysis-panel')).toContainText('v1 · 快照未存档');
    await expect(page.getByTestId('analysis-panel')).toContainText('当前参考 · v3');
  });
});

// ---------------------------------------------------------------- E 新问题发现（录屏）
test.describe('E 新问题', () => {
  test('E1 NQ-1 收录新块（9→10，徽章 2→1）；NQ-2 合并 q08（0/7→1/7，徽章→0）', async ({ page }) => {
    await clean(page);
    await expect(page.getByTestId('rail-badge')).toHaveText('2');
    await page.goto('/replay?newq=1');
    await page.getByTestId('nq-create').click();
    await expect(page.getByTestId('rail-badge')).toHaveText('1');
    await page.goto('/knowledge');
    await expect(page.locator('.page-sub')).toContainText('10 块');
    await expect(page.getByText('q10 · 评测集构建与防泄漏').first()).toBeVisible();

    // NQ-2 合并
    await page.goto('/replay');
    await page.getByTestId('nq-open-NQ-2').click();
    await page.getByTestId('nq-merge-start').click();
    await page.getByTestId('nq-merge-target').selectOption('q08');
    await expect(page.getByText(/→ 1\/7/)).toBeVisible();
    await page.getByTestId('nq-merge-confirm').click();
    await expect(page.getByTestId('rail-badge')).toHaveCount(0); // 徽章清零
    await page.goto('/knowledge?block=q08');
    await expect(page.getByTestId('detail-drawer')).toContainText('1/7');
    await expect(page.getByTestId('detail-drawer')).toContainText('未知'); // 掌握度未知≠0，不入散点
    await expect(page.getByTestId('node-q08')).toHaveCount(0); // 不在矩阵
    await expect(page.getByText('10 块')).toBeVisible(); // 合并不增块
  });

  test('E2 暂存与重开；不入库选项保留会话记录', async ({ page }) => {
    await clean(page);
    await page.goto('/replay?newq=1');
    await page.getByTestId('nq-defer').click();
    await expect(page.getByText('已暂存')).toBeVisible();
    await expect(page.getByTestId('rail-badge')).toHaveText('1'); // 暂存不计待确认
    await page.getByTestId('nq-reopen-NQ-1').click();
    await expect(page.getByTestId('rail-badge')).toHaveText('2');
    // 不入库
    await page.getByTestId('nq-open-NQ-1').click();
    await page.getByRole('button', { name: /不进知识库/ }).click();
    await expect(page.getByTestId('rail-badge')).toHaveText('1');
    await page.goto('/knowledge');
    await expect(page.locator('.page-sub')).toContainText('9 块'); // 不产生通用块
  });
});

// ---------------------------------------------------------------- F 矩阵
test.describe('F 矩阵交互', () => {
  test('F1 选中/准线、搜索无匹配、时间范围换算分母、列表切换、键盘、密度、缺轴与硬闸门', async ({ page }) => {
    await clean(page);
    await page.goto('/knowledge');
    await page.getByTestId('hit-q01').click();
    await expect(page.getByTestId('crosshair')).toBeVisible();
    await expect(page.getByTestId('detail-drawer')).toContainText('Agent 评测体系');

    // 搜索无匹配（矩阵暗淡 + 列表空态）
    await page.getByTestId('kb-search').fill('不存在的话题');
    await expect(page.getByTestId('node-q01')).toHaveCSS('opacity', '0.25');
    await page.getByTestId('view-list').click();
    await expect(page.getByText('无匹配知识块')).toBeVisible();
    await page.getByTestId('kb-search').fill('');

    // 时间范围：近 30 天（cutoff 10-29）→ 分母 3（S1/S2/S4），q03 = 3/3
    await page.getByTestId('view-matrix').click();
    await page.getByTestId('range-2').click();
    await expect(page.locator('.page-sub')).toContainText('n=3');
    await page.getByTestId('hit-q03').click(); // q01 已选中，再点会取消——用另一节点验证
    await expect(page.getByTestId('detail-drawer')).toContainText('3/3');
    await expect(page.getByTestId('detail-drawer')).toContainText('项目架构取舍');

    // 键盘：svg 聚焦 → 方向键 → Enter
    await page.getByTestId('knowledge-map').focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('detail-drawer')).toBeVisible();

    // 缺轴：q08/q09 不入图；q09 事实闸门
    await expect(page.getByTestId('node-q08')).toHaveCount(0);
    await expect(page.getByTestId('node-q09')).toHaveCount(0);
    await page.getByRole('button', { name: /q09/ }).click();
    await expect(page.getByTestId('fact-gate')).toBeVisible();
    await expect(page.getByTestId('detail-practice')).toBeDisabled();

    // 密度：QA 300 块（独立标注，不进演示叙事）
    await setScenario(page, 'experienced');
    await page.getByRole('button', { name: '设置' }).click();
    await page.getByRole('button', { name: '300 块' }).click();
    await page.keyboard.press('Escape');
    await page.goto('/knowledge');
    await expect(page.locator('[data-testid^="node-qa-"]')).toHaveCount(300);
  });
});

// ---------------------------------------------------------------- G 视觉与稳健性
test.describe('G 视觉 / 主题 / 尺寸 / 溢出', () => {
  const PAGES = ['/overview', '/knowledge', '/interviews', '/practice', '/replay'];
  for (const theme of ['dark', 'light'] as const) {
    test(`G1 ${theme} 全页无横向溢出、无控制台错误（1440×900）`, async ({ page }) => {
      const errors: string[] = [];
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      page.on('pageerror', (e) => errors.push(String(e)));
      await clean(page);
      if (theme === 'light') {
        await page.getByRole('button', { name: '设置' }).click();
        await page.getByTestId('theme-light').click();
        await page.keyboard.press('Escape');
      }
      for (const p of PAGES) {
        await page.goto(p);
        await page.waitForTimeout(250);
        expect(errors, `${p}: ${errors.join('; ')}`).toEqual([]);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${p} 横向溢出 ${overflow}px`).toBeLessThanOrEqual(0);
        await expect(page.locator('.demo-tag').first()).toBeVisible();
      }
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    });
  }

  test('G2 1280×800 无溢出（深色全页）', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await clean(page);
    for (const p of PAGES) {
      await page.goto(p);
      await page.waitForTimeout(250);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${p} 横向溢出 ${overflow}px`).toBeLessThanOrEqual(0);
    }
  });

  test('G3 主题持久化 + Reset Demo + 深链选中态', async ({ page }) => {
    await clean(page);
    await page.getByRole('button', { name: '设置' }).click();
    await page.getByTestId('theme-light').click();
    await page.keyboard.press('Escape');
    await page.goto('/knowledge?block=q03');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.getByTestId('detail-drawer')).toContainText('项目架构取舍'); // 深链保留选中
    await page.reload();
    await expect(page.getByTestId('detail-drawer')).toContainText('项目架构取舍'); // 刷新保留
    await page.getByRole('button', { name: '设置' }).click();
    await page.getByRole('button', { name: /Reset Demo/ }).click();
    await page.getByRole('button', { name: /确认重置演示操作/ }).click();
    await page.goto('/overview');
    await expect(page.getByTestId('rail-badge')).toHaveText('2'); // 回到默认
  });
});
