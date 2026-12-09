#!/usr/bin/env node
/**
 * sync-md-from-bitable.mjs — Regenerate data/applications.md from Bitable state.
 *
 * Used when tracker.backend = bitable. Bitable is source of truth; md is a
 * read-only snapshot regenerated on demand (or by merge-tracker after batch merges).
 *
 * Preserves the header (# Applications Tracker + table header row + ---), but
 * rewrites the entire body from Bitable records.
 *
 * Adds a frontmatter comment with the sync timestamp + Bitable URL hint.
 */

import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join, dirname, resolve as resolvePath } from 'path';
import { fileURLToPath } from 'url';
import { readProfileTracker } from './tracker-backend.mjs';
import * as bitableModule from './backends/bitable-backend.mjs';

const CAREER_OPS = join(dirname(fileURLToPath(import.meta.url)), '..');
const APPS_FILE = existsSync(join(CAREER_OPS, 'data/applications.md'))
  ? join(CAREER_OPS, 'data/applications.md')
  : join(CAREER_OPS, 'applications.md');

// 12-column layout — MUST stay byte-identical to md-backend.mjs formatLine, or
// switching tracker.backend md↔bitable would silently reshape the snapshot.
// | # | Date | Company | Role | Score | Status | PDF | URL | Report | Notes | Closed At | Track |
function formatLine(rec) {
  return `| ${rec.num} | ${rec.date} | ${rec.company} | ${rec.role} | ${rec.score} | ${rec.status} | ${rec.pdf} | ${rec.url || ''} | ${rec.report} | ${rec.notes} | ${rec.closedAt || ''} | ${rec.track || ''} |`;
}

// Bitable 看板误触「+新建」会造出 num=0 的空记录（status 继承列默认值，已多次出现）。
// 导出层丢弃不进快照——但调用方要大声警告，真源脏了要去 Bitable 删，不能只有快照假装干净。
export function filterGhostRows(apps) {
  const ghosts = apps.filter((r) =>
    !Number(r.num) ||
    (!String(r.company || '').trim() && !String(r.role || '').trim())
  );
  const clean = apps.filter((r) =>
    Number(r.num) && (String(r.company || '').trim() || String(r.role || '').trim())
  );
  return { clean, ghosts };
}

async function main() {
  const cfg = readProfileTracker();
  if (!cfg.bitable?.app_token || !cfg.bitable?.table_id_applications) {
    console.error('❌ tracker.bitable not configured. Run `npm run tracker:setup` first.');
    process.exit(1);
  }

  console.log(`Fetching records from Bitable...`);
  const bitableBackend = bitableModule.create(cfg);
  const fetched = await bitableBackend.listApplications();
  console.log(`  got ${fetched.length} records`);

  const { clean: apps, ghosts } = filterGhostRows(fetched);
  if (ghosts.length) {
    console.warn(`⚠ 丢弃 ${ghosts.length} 条空记录（num=0 或公司+岗位全空，多为 Bitable 误触「+新建」产生）——请去 Bitable 删除真源：`);
    for (const g of ghosts) {
      console.warn(`   - num=${g.num} company="${g.company || ''}" role="${g.role || ''}"${g._recordId ? ` record=${g._recordId}` : ''}`);
    }
  }

  // Sort by num descending (matches current md ordering: newest first)
  apps.sort((a, b) => (b.num || 0) - (a.num || 0));

  const ts = new Date().toISOString().replace('T', ' ').slice(0, 16);
  const baseUrl = cfg.bitable.base_url || '';

  const header = [
    `# Applications Tracker`,
    ``,
    `<!-- 自动生成 @ ${ts} — 源 = Bitable。手动编辑会被下次 sync 覆盖。`,
    `     编辑请去: ${baseUrl || '(未配置 base_url)'}`,
    `     手动触发 sync: npm run tracker:export -->`,
    ``,
    `| # | Date | Company | Role | Score | Status | PDF | URL | Report | Notes | Closed At | Track |`,
    `|---|------|---------|------|-------|--------|-----|-----|--------|-------|-----------|-------|`,
  ];

  const rows = apps.map(formatLine);
  const content = header.concat(rows).join('\n') + '\n';

  writeFileSync(APPS_FILE, content);
  console.log(`✅ Wrote ${apps.length} rows to ${APPS_FILE}`);
}

if (process.argv[1] && resolvePath(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(e => {
    console.error('❌ Sync failed:', e.message);
    process.exit(1);
  });
}
