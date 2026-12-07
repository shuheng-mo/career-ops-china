#!/usr/bin/env node
// Phase-0 evidence audit for overseas JD capture support.
//
// 单次侦察工具（不是爬虫，不是雷达）：登出态访问每个平台的列表页 + 1 个详情页，
// 记录 final URL / HTTP 状态 / JD 正文体量 / JobPosting JSON-LD / CSP 头 /
// 外跳 ATS 链接，输出 markdown 表格（docs/jd-capture-matrix.md 的证据来源）。
//
// Usage:
//   node tools/audit/remote-platforms.mjs [--only aidevboard,ashby] [--json <out.json>]
//
// 分类必须证据支撑：本脚本只产出 headless 证据；登录墙/反爬站点以用户真实浏览器
// 验收为准（见 docs/jd-capture-matrix.md 的 Brave 验收清单）。

import fs from 'node:fs';
import { chromium } from 'playwright';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// 每个条目：列表页 + 详情链接模式（在列表页里筛选）。ATS 条目给候选岗位板，
// 取第一个能打开的板再从中找 1 个详情页。
const TARGETS = [
  { key: 'aidevboard', list: 'https://aidevboard.com/', detailRe: /\/job\// },
  { key: 'moaijobs', list: 'https://www.moaijobs.com/remote-ai-jobs', detailRe: /\/(ai-jobs|jobs|job)s?\/(?!$)/ },
  { key: 'eleduck', list: 'https://eleduck.com/', detailRe: /\/posts\// },
  { key: 'rwfa', list: 'https://www.realworkfromanywhere.com/', detailRe: /\/jobs\/.+-/ },
  { key: 'wellfound', list: 'https://wellfound.com/jobs', detailRe: /\/role\/|\/jobs\/\d+-/ },
  { key: 'hnhiring', list: 'https://hnhiring.me/', detailRe: /news\.ycombinator\.com\/item/ },
  { key: 'remotive', list: 'https://remotive.com/remote-jobs/software-dev', detailRe: /\/remote-jobs\/.+-\d|\d{4,}/ },
  { key: 'remoteok', list: 'https://remoteok.com/', detailRe: /\/remote-jobs\/.+-/ },
  { key: 'weworkremotely', list: 'https://weworkremotely.com/categories/remote-programming-jobs', detailRe: /\/remote-jobs\/.+-/ },
  { key: 'remotepython', list: 'https://www.remotepython.com/jobs/', detailRe: /\/jobs\/[0-9a-f]{8,}\// },
  { key: 'jobsbyculture', list: 'https://jobsbyculture.com/jobs', detailRe: /\/jobs\/[^/?#]+$/ },
  { key: 'jobscollider', list: 'https://jobscollider.com/remote-jobs', detailRe: /\/jobs?\// },
  { key: 'slasify', list: 'https://slasify.com/en', detailRe: /\/jobs?\// },
  { key: 'gridnaut', list: 'https://gridnaut.site/jobs/', detailRe: /\/jobs\/.+/ },
  { key: 'upwork', list: 'https://www.upwork.com/nx/search/talent/?q=ai', detailRe: /./ },
  { key: 'toptal', list: 'https://www.toptal.com/talent/apply', detailRe: /./ },
  { key: 'greenhouse', boards: ['https://job-boards.greenhouse.io/intercom', 'https://job-boards.greenhouse.io/dbt', 'https://boards.greenhouse.io/dbt'], detailRe: /\/jobs\/\d+/, settleMs: 6000 },
  { key: 'lever',
    resolveViaApi: async () => {
      const data = await fetch('https://api.lever.co/v0/postings/binance?mode=json').then((r) => r.json());
      const p = Array.isArray(data) ? data.find((x) => x.id) : null;
      return p ? `https://jobs.lever.co/binance/${p.id}` : null;
    } },
  { key: 'smartrecruiters',
    resolveViaApi: async () => {
      const data = await fetch('https://api.smartrecruiters.com/v1/companies/DeliveryHero/postings?limit=5').then((r) => r.json());
      const p = data.content?.[0];
      return p ? `https://careers.smartrecruiters.com/DeliveryHero/${p.id}` : null;
    } },
  { key: 'ashby', boards: ['https://jobs.ashbyhq.com/ashby', 'https://jobs.ashbyhq.com/withclutch'], detailRe: /\/[0-9a-f-]{20,}/ },
  { key: 'workday', boards: ['https://nvidia.wd1.myworkdayjobs.com/NVIDIAExternalCareerSite', 'https://stripe.wd1.myworkdayjobs.com/External'], detailRe: /\/job\// },
];

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const only = arg('only') ? arg('only').split(',') : null;
const jsonOut = arg('json');
const targets = only ? TARGETS.filter((t) => only.includes(t.key)) : TARGETS;

const browser = await chromium.launch({ headless: true, userAgent: UA });
const ctx = await browser.newContext({ userAgent: UA, viewport: { width: 1440, height: 900 }, locale: 'en-US' });

async function probe(page, url, { wantLinks = null, settleMs = 2500 } = {}) {
  const out = { requested: url, ok: false };
  try {
    const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25_000 });
    await page.waitForTimeout(settleMs);
    out.status = resp?.status() ?? null;
    out.finalUrl = page.url();
    out.csp = resp?.headers()?.['content-security-policy'] || '';
    out.bodyChars = (await page.evaluate(() => document.body?.innerText || '')).length;
    out.ldTypes = await page.evaluate(() => {
      const types = [];
      for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
        try {
          const parsed = JSON.parse(s.textContent);
          for (const node of Array.isArray(parsed) ? parsed : [parsed]) {
            const g = node['@graph'] || [node];
            for (const n of g) if (n['@type']) types.push(String(n['@type']));
          }
        } catch { types.push('<unparseable>'); }
      }
      return types;
    });
    out.hasJobPosting = out.ldTypes.some((t) => /jobposting/i.test(t));
    if (wantLinks) out.links = await page.evaluate((re) => {
      const hrefs = new Set();
      for (const a of document.querySelectorAll('a[href]')) {
        try {
          const u = new URL(a.href, location.href);
          if (re.test(u.pathname + u.search) && !hrefs.has(u.href)) hrefs.add(u.href);
        } catch {}
      }
      return [...hrefs];
    }, wantLinks);
    out.ok = true;
  } catch (e) {
    out.error = String(e).slice(0, 200);
  }
  return out;
}

const results = {};
for (const t of targets) {
  const page = await ctx.newPage();
  const r = { list: null, detail: null, board: null, externalApply: [] };
  const settle = t.settleMs || 2500;
  if (t.resolveViaApi) {
    // 板块页 JS 壳（Lever/SmartRecruiters）：从公开 API 解析一个真实 posting id 再访问详情
    try {
      const detailUrl = await t.resolveViaApi();
      if (detailUrl) {
        r.board = 'via public API';
        r.detail = await probe(page, detailUrl, { settleMs: settle });
      } else {
        r.list = { ok: false, error: 'api resolved no postings' };
      }
    } catch (e) {
      r.list = { ok: false, error: `api: ${String(e).slice(0, 100)}` };
    }
  } else {
    const boards = t.boards || [t.list];
    for (const b of boards) {
      r.list = await probe(page, b, { wantLinks: t.detailRe, settleMs: settle });
      if (r.list.ok && (t.boards || r.list.bodyChars > 500)) { r.board = b; break; }
    }
  }
  // 从列表/板块页挑 1 个详情链接（单页单岗证据，不做批量遍历）
  const links = (r.list?.links || []).slice(0, 1);
  if (links.length && !r.detail) {
    r.detail = await probe(page, links[0], { settleMs: 3500 });
    // 详情页上的外跳 ATS 链接
    r.externalApply = await page.evaluate(() => {
      const atsHosts = /(ashbyhq\.com|greenhouse\.io|lever\.co|myworkdayjobs\.com|smartrecruiters\.com|mokahr\.com)/;
      const found = new Set();
      for (const a of document.querySelectorAll('a[href]')) {
        try { const u = new URL(a.href, location.href); if (atsHosts.test(u.hostname)) found.add(u.origin + u.pathname); } catch {}
      }
      return [...found].slice(0, 3);
    });
  }
  results[t.key] = r;
  console.error(`[${t.key}] board=${r.board || '-'} detail=${r.detail?.finalUrl || '-'} ld=${r.detail?.hasJobPosting}`);
  await page.close();
}

await browser.close();

if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(results, null, 2), 'utf8');

// markdown 输出
console.log('| 平台 | 板块/列表页可达 | 详情页可达 | 详情 JD 体量(chars) | JSON-LD JobPosting | CSP 限制 fetch | 外跳 ATS |');
console.log('|---|---|---|---|---|---|---|');
for (const [key, r] of Object.entries(results)) {
  const d = r.detail || {};
  const cspBlocks = /connect-src/.test(d.csp || '') && !/localhost|127\.0\.0\.1|\*/.test(d.csp || '');
  console.log(`| ${key} | ${r.list?.ok ? '✅' : '❌ ' + (r.list?.error || r.list?.status)} | ${d.ok ? '✅' : d.error ? '❌ ' + d.error.slice(0, 40) : '—'} | ${d.bodyChars ?? '—'} | ${d.hasJobPosting ? '✅' : '❌'} | ${cspBlocks ? '是' : '否'} | ${(r.externalApply || []).join('<br>') || '—'} |`);
}
