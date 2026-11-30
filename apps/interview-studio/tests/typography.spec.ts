// Round 4.1 Typography 验收（SPEC §7）：computed 样式、对比度、125% 缩放、字体回退。
// 断言「实际渲染值」而非源码——防伪造。
import { expect, test, type Page } from '@playwright/test';

const clean = async (page: Page) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
};

async function setTheme(page: Page, theme: 'dark' | 'light') {
  await page.getByRole('button', { name: '设置' }).click();
  await page.getByTestId(`theme-${theme}`).click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
}

const LUM = (r: number, g: number, b: number) => {
  const f = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};

/** 在页面内计算元素文字与其最近不透明祖先背景的 WCAG 对比度（带诊断信息） */
async function contrastOf(page: Page, selector: string): Promise<{ ratio: number; fg: string; bg: string; node: string }> {
  return page.evaluate((sel) => {
    const parse = (c: string) => {
      const m = c.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);
      return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] } : null;
    };
    const lum = (r: number, g: number, b: number) => {
      const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const el = document.querySelector(sel);
    if (!el) return { ratio: -1, fg: 'n/a', bg: 'n/a', node: 'not-found' };
    const fgRaw = getComputedStyle(el).color;
    const fg = parse(fgRaw);
    let node: HTMLElement | null = el as HTMLElement;
    let bgRaw = 'transparent';
    let bg: { r: number; g: number; b: number; a: number } | null = null;
    while (node) {
      const raw = getComputedStyle(node).backgroundColor;
      const b = parse(raw);
      if (b && b.a > 0) { bg = b; bgRaw = raw; break; }
      node = node.parentElement;
    }
    if (!fg || !bg) return { ratio: -2, fg: fgRaw, bg: bgRaw, node: el.tagName + '.' + String(el.className) };
    const l1 = lum(fg.r, fg.g, fg.b);
    const l2 = lum(bg.r, bg.g, bg.b);
    return {
      ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05),
      fg: fgRaw, bg: bgRaw,
      node: `${el.tagName}.${String(el.className)} text="${(el.textContent ?? '').slice(0, 16)}"`,
    };
  }, selector);
}

const styleOf = (page: Page, selector: string, prop: string) =>
  page.evaluate(({ sel, p }) => { const el = document.querySelector(sel); return el ? getComputedStyle(el)[p as never] : null; }, { sel: selector, p: prop });

// ---------------------------------------------------------------- T1 全局基准
test.describe('T1 字体栈与全局基准（computed）', () => {
  test('系统 UI 字体栈 · 正文 15/1.7 · 无强制 antialiased · lang=zh-CN', async ({ page }) => {
    await clean(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
    const bodyFont = await styleOf(page, 'body', 'fontFamily');
    expect(bodyFont).toContain('system-ui');
    expect(bodyFont).toContain('PingFang SC');
    expect(await styleOf(page, 'body', 'fontSize')).toBe('15px');
    expect(await styleOf(page, 'body', 'lineHeight')).toBe('25.5px'); // 15 × 1.7
    expect(await styleOf(page, 'body', 'webkitFontSmoothing')).toBe('auto'); // 移除全局 antialiased
    expect(await styleOf(page, 'body', 'fontKerning')).not.toBe('none');
  });

  test('控件与数值：btn 14/500 · chip 12/500 · rail 12/500 · statpair 28 sans+tabular', async ({ page }) => {
    await clean(page);
    await page.goto('/knowledge?block=q01');
    await expect(page.getByTestId('detail-drawer')).toBeVisible();
    expect(await styleOf(page, '.btn', 'fontSize')).toBe('14px');
    expect(await styleOf(page, '.btn', 'fontWeight')).toBe('500');
    expect(await styleOf(page, '.chip', 'fontSize')).toBe('12px');
    expect(await styleOf(page, '.chip', 'fontWeight')).toBe('500');
    expect(await styleOf(page, '.rail-item', 'fontSize')).toBe('12px');
    const v = page.locator('.statpair .v').first();
    await expect(v).toBeVisible();
    expect(await v.evaluate((el) => getComputedStyle(el).fontSize)).toBe('28px');
    expect(await v.evaluate((el) => getComputedStyle(el).fontWeight)).toBe('600');
    const vFont = await v.evaluate((el) => getComputedStyle(el).fontFamily);
    expect(vFont, `statpair 不再 mono：${vFont}`).toContain('system-ui');
    expect(await v.evaluate((el) => getComputedStyle(el).fontVariantNumeric)).toContain('tabular-nums');
  });

  test('SVG 图表标签：刻度/节点标签 sans（含中文不用 mono）· 刻度 12px', async ({ page }) => {
    await clean(page);
    await page.goto('/knowledge');
    const tick = page.locator('svg[data-testid="knowledge-map"] text').first();
    await expect(tick).toBeVisible();
    expect(await tick.evaluate((el) => getComputedStyle(el).fontSize)).toBe('12px');
    const tickFont = await tick.evaluate((el) => getComputedStyle(el).fontFamily);
    expect(tickFont, `刻度字体：${tickFont}`).toContain('system-ui');
    // q03 常显节点标签（含中文标题）
    const label = page.locator('svg[data-testid="knowledge-map"] text', { hasText: 'q03 ·' });
    await expect(label).toHaveCount(1);
    const labelFont = await label.evaluate((el) => getComputedStyle(el).fontFamily);
    expect(labelFont, `节点标签字体：${labelFont}`).toContain('system-ui');
  });
});

// ---------------------------------------------------------------- T2 阅读文本层级
test('T2 阅读文本：read 15 · transcript 14.5 · question 24/600 · page-title 30/700', async ({ page }) => {
  await clean(page);
  // Knowledge 参考回答
  await page.goto('/knowledge?block=q01');
  await expect(page.getByTestId('detail-drawer').locator('.t-read')).toBeVisible();
  expect(await styleOf(page, '[data-testid="detail-drawer"] .t-read', 'fontSize')).toBe('15px');
  // Replay 转录正文
  await page.goto('/replay?session=S2&segment=2');
  await expect(page.locator('.t-transcript').first()).toBeVisible();
  expect(await styleOf(page, '.t-transcript', 'fontSize')).toBe('14.5px');
  // Practice 问题
  await page.goto('/practice?block=q01&mode=recall');
  await expect(page.getByTestId('q-meta')).toBeVisible();
  const q = page.locator('.t-question');
  await expect(q).toBeVisible();
  expect(await q.evaluate((el) => getComputedStyle(el).fontSize)).toBe('24px');
  expect(await q.evaluate((el) => getComputedStyle(el).fontWeight)).toBe('600');
  // 页面主标题
  await page.goto('/overview');
  expect(await styleOf(page, '.page-title', 'fontSize')).toBe('30px');
  expect(await styleOf(page, '.page-title', 'fontWeight')).toBe('700');
  // 无 11px 正文残留：页面正文级元素（排除 badge/demo-tag/seg 小控件）不出现 ≤11.5px
  const tiny = await page.evaluate(() => {
    const bad: string[] = [];
    document.querySelectorAll('.page-body *').forEach((el) => {
      if (el.children.length > 0) return;
      const cs = getComputedStyle(el);
      const px = parseFloat(cs.fontSize);
      if (px <= 11.5 && (el.textContent ?? '').trim().length > 4 && !el.closest('.rail') && !el.classList.contains('rail-badge') && !el.classList.contains('demo-tag')) {
        bad.push(`${el.tagName}.${el.className}:${px}`);
      }
    });
    return bad;
  });
  expect(tiny, `11px 级正文残留：${tiny.join(', ')}`).toEqual([]);

  // FocusBar（Practice 专注态顶栏）：上下文 chips/说明句/进度不低于 secondary 级（13px）
  await page.evaluate(() => localStorage.clear()); // 清掉上一步深链产生的 activePractice
  await page.goto('/practice');
  await expect(page.getByTestId('start-practice')).toBeVisible();
  const tinyBar = await page.evaluate(() => {
    const bad: string[] = [];
    document.querySelectorAll('.focus-bar *').forEach((el) => {
      if (el.children.length > 0) return;
      const cs = getComputedStyle(el);
      const px = parseFloat(cs.fontSize);
      if (px < 13 && (el.textContent ?? '').trim().length > 4 && !el.classList.contains('demo-tag')) {
        bad.push(`${el.tagName}.${el.className}:${px}`);
      }
    });
    return bad;
  });
  expect(tinyBar, `FocusBar <13px 信息文字残留：${tinyBar.join(', ')}`).toEqual([]);
  expect(await styleOf(page, '.focus-bar .t-secondary', 'fontSize')).toBe('13px');
  expect(await styleOf(page, '.focus-bar .chip-lg', 'fontSize')).toBe('13px');
});

// ---------------------------------------------------------------- T3 对比度
for (const theme of ['dark', 'light'] as const) {
  test(`T3 ${theme} 核心正文对比度 ≥ 4.5:1（实际计算）`, async ({ page }) => {
    await clean(page);
    if (theme === 'light') await setTheme(page, 'light');

    // 工作台正文
    await page.goto('/overview');
    const bodyC = await contrastOf(page, '.page-body .t-secondary');
    expect(bodyC.ratio, JSON.stringify(bodyC)).toBeGreaterThan(4.5);

    // 知识库：参考回答（read）+ 说明（secondary）+ 辅助标注（caption）
    await page.goto('/knowledge?block=q01');
    await expect(page.getByTestId('detail-drawer').locator('.t-read')).toBeVisible();
    for (const sel of ['[data-testid="detail-drawer"] .t-read', '[data-testid="detail-drawer"] .t-secondary', '[data-testid="detail-drawer"] .t-caption']) {
      const c = await contrastOf(page, sel);
      console.log(`[contrast:${theme}] ${sel} →`, JSON.stringify(c));
      expect(c.ratio, JSON.stringify(c)).toBeGreaterThan(4.5);
    }

    // Replay：转录正文（surface-2 行卡上）
    await page.goto('/replay?session=S2&segment=2');
    await expect(page.locator('.t-transcript').first()).toBeVisible();
    const tr = await contrastOf(page, '.t-transcript');
    console.log(`[contrast:${theme}] .t-transcript →`, JSON.stringify(tr));
    expect(tr.ratio, JSON.stringify(tr)).toBeGreaterThan(4.5);

    // Practice：问题正文（stage 面板上）
    await page.goto('/practice?block=q01&mode=recall');
    await expect(page.locator('.t-question')).toBeVisible();
    const q = await contrastOf(page, '.t-question');
    console.log(`[contrast:${theme}] .t-question →`, JSON.stringify(q));
    expect(q.ratio, JSON.stringify(q)).toBeGreaterThan(4.5);
  });
}

// ---------------------------------------------------------------- T4 125% 缩放
test('T4 125% 缩放下核心流程可操作、无横向溢出（1152×720 = 1440×900 ÷ 1.25）', async ({ page }) => {
  await page.setViewportSize({ width: 1152, height: 720 });
  await clean(page);
  const noOverflow = async (label: string) => {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${label} 横向溢出 ${overflow}px`).toBeLessThanOrEqual(0);
  };
  await page.goto('/overview');
  await noOverflow('overview@125%');
  await page.getByTestId('hero-open-space').click();
  await expect(page).toHaveURL(/application=337/);
  await noOverflow('interviews@125%');
  await page.getByTestId('open-pack').click();
  await expect(page.getByText('顺序阅读')).toBeVisible();
  await noOverflow('pack@125%');
  await page.getByRole('button', { name: /练习这一块/ }).click();
  await expect(page.getByTestId('answer-input')).toBeVisible();
  await noOverflow('practice@125%');
  await page.getByTestId('answer-input').fill('缩放状态下作答：评测集构建口径 + 实验边界。');
  await page.getByTestId('submit-answer').click();
  await expect(page.getByTestId('reveal-panel')).toBeVisible();
  await page.getByTestId('rate-2').click();
  await expect(page.getByTestId('result-panel')).toContainText('4 → 5');
  await page.goto('/replay?session=S2&segment=2');
  await noOverflow('replay@125%');
  await page.getByTestId('open-diff').click();
  await expect(page.getByText(/v2 → v3/)).toBeVisible();
  await noOverflow('diff-modal@125%');
});

// ---------------------------------------------------------------- T5 字体回退探测（记录用，不设门槛）
test('T5 字体可用性探测（SF Mono / PingFang SC 回退信息）', async ({ page }) => {
  await clean(page);
  const info = await page.evaluate(() => ({
    pingfang: document.fonts.check('12px "PingFang SC"'),
    sfmono: document.fonts.check('12px "SF Mono"'),
    menlo: document.fonts.check('12px Menlo'),
    systemUI: document.fonts.check('12px system-ui'),
  }));
  console.log('[typography] font availability:', JSON.stringify(info));
  expect(typeof info.pingfang).toBe('boolean'); // 只保证探测可执行；结果打印进 reporter
  void LUM; // luminance 公式已内联到 contrastOf
});
