#!/usr/bin/env node
// Interview Studio CLI — npm run interview:kb -- <command> [flags]
// 规格契约见 docs/interview-studio/spec-v0.2.md §11；退出码：0 成功 / 1 未预期 /
// 2 校验失败 / 3 用法错误 / 4 目标不存在。
import { readFileSync, existsSync, mkdirSync, writeFileSync, unlinkSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveRoot, safeJoin, PathEscapeError } from './core/storage.mjs';
import { splitFrontMatter, loadYamlSafe, YamlSafeError } from './core/yaml.mjs';
import { assertValid, ValidationError } from './core/validation.mjs';
import { loadBootstrap, listSeeds, bootstrapFromCv } from './core/bootstrap.mjs';
import { digPrepare, digIngest } from './core/dig.mjs';
import { draftsExport, approveDrafts } from './core/drafts.mjs';
import { readBlocks } from './core/blocks.mjs';
import { appendSignal, scanReports, checkCvFacts } from './core/signals.mjs';
import { ingestOriginal, applyCandidates } from './core/import.mjs';
import { createSession, appendEvent, recoverEvents, getSession, readEvents, findSessionByImport, saveUtterances } from './core/sessions.mjs';
import { randomToken } from './server/server.mjs';
import { buildAsrProviderFactory } from './server/asr-config.mjs';
import { normalizeTranscript, detectFormat } from './review/normalize.mjs';
import { segmentExport, segmentApply } from './review/segment.mjs';
import { alignExport, alignApply } from './review/align.mjs';
import { reviewPrepare, reviewApply } from './review/rubric.mjs';
import { computeStats } from './core/stats.mjs';
import { proposePatch, setPatchStatus, applyPatch, listPatches } from './core/patches.mjs';
import { compilePack, buildPackCommand } from './packs/compile.mjs';
import { renderPack, freezePack } from './packs/render.mjs';
import { gatherContext } from './packs/context.mjs';
import { readdirSync } from 'node:fs';
import { ROUNDS } from '../feishu/interviews.mjs';
import { basename } from 'node:path';

const REPO_ROOT = resolve(join(dirname(fileURLToPath(import.meta.url)), '..', '..'));

function readInterviewConfig(configOverride) {
  const cfgPath = configOverride && configOverride !== true ? configOverride : join(REPO_ROOT, 'config', 'profile.yml');
  if (!existsSync(cfgPath)) {
    return { ok: true, enabled: false, detail: 'default (disabled)：config/profile.yml 不存在，interview 模块未启用' };
  }
  try {
    const cfg = loadYamlSafe(readFileSync(cfgPath, 'utf8'));
    const iv = cfg && cfg.interview;
    if (!iv || typeof iv !== 'object') {
      return { ok: true, enabled: false, raw: {}, detail: 'default (disabled)：profile.yml 无 interview 段' };
    }
    return iv.enabled
      ? { ok: true, enabled: true, raw: iv, detail: `enabled（storage: ${iv.storage || 'interview-prep'}）` }
      : { ok: true, enabled: false, raw: iv, detail: 'default (disabled)：interview.enabled=false' };
  } catch (e) {
    return { ok: false, enabled: false, detail: `config 解析失败（${cfgPath}）：${e.message}` };
  }
}

export const EXIT = { OK: 0, UNEXPECTED: 1, VALIDATION: 2, USAGE: 3, NOT_FOUND: 4 };

export function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(a);
    }
  }
  return { flags, positional };
}

function output(jsonFlag, payload, { ok = true } = {}) {
  if (jsonFlag) {
    console.log(JSON.stringify({ ok, ...payload }, null, 2));
  } else if (ok) {
    if (payload.message) console.log(payload.message);
  } else {
    console.error(payload.message);
  }
}

function makeExit(jsonFlag) {
  return (code, message, extra = {}) => {
    output(jsonFlag, { message, ...extra }, { ok: false });
    process.exit(code);
  };
}

function checkRubricUnique(fm) {
  const dup = [];
  const rub = fm.rubric || {};
  for (const section of ['required', 'forbidden']) {
    const seen = new Set();
    for (const item of rub[section] || []) {
      if (seen.has(item.id)) dup.push(`${section}.${item.id}`);
      seen.add(item.id);
    }
  }
  return dup;
}

const commands = {
  bootstrap({ flags, jsonFlag, fail, output }) {
    if (flags.from && flags.from !== 'cv') {
      return fail(EXIT.USAGE, `不支持的 bootstrap 来源「${flags.from}」，目前仅支持 --from cv`);
    }
    const { root } = resolveRoot(flags.root);
    if (!flags.from) {
      // 无 --from → bootstrap status
      const st = loadBootstrap(root);
      const seeds = listSeeds(root);
      const byStatus = {};
      for (const s of seeds) byStatus[s.status] = (byStatus[s.status] || 0) + 1;
      output(jsonFlag, {
        message: `bootstrap 状态：${st.state}；种子 ${seeds.length} 个（${Object.entries(byStatus).map(([k, v]) => `${k}:${v}`).join(' / ') || '无'}）`,
        state: st.state,
        seed_count: seeds.length,
        by_status: byStatus,
      });
      return;
    }
    // --from cv：--cv 缺省/裸旗标 → 默认仓库 cv.md
    const cvPath = !flags.cv || flags.cv === true ? join(REPO_ROOT, 'cv.md') : flags.cv;
    if (!existsSync(cvPath)) {
      return fail(EXIT.NOT_FOUND, `找不到 CV：${cvPath}。先完成 CV setup，或用 --cv 指定路径。`);
    }
    const cvText = readFileSync(cvPath, 'utf8');
    const result = bootstrapFromCv(root, cvText, { trackIds: flags.track ? [flags.track] : [] });
    output(jsonFlag, {
      message: `✓ bootstrap：state=${result.state}，种子 ${result.seed_ids.length} 个（本次新增 ${result.added}）`,
      ...result,
    });
  },

  seed({ flags, jsonFlag, fail, output, positional }) {
    const sub = positional[0] || 'list';
    if (sub !== 'list') return fail(EXIT.USAGE, `未知 seed 子命令「${sub}」，可用：list`);
    const { root } = resolveRoot(flags.root);
    let seeds = listSeeds(root);
    if (flags.status) seeds = seeds.filter((s) => s.status === flags.status);
    if (jsonFlag) {
      output(jsonFlag, { seeds });
    } else {
      const lines = seeds.map((s) => `  [${s.status}] ${s.intent_key} — ${s.question} (seed_id: ${s.seed_id})`);
      console.log(`共 ${seeds.length} 个种子：\n${lines.join('\n')}`);
    }
  },

  signals({ flags, jsonFlag, fail, output, positional }) {
    const sub = positional[0] || 'reconcile';
    if (sub !== 'reconcile') return fail(EXIT.USAGE, `未知 signals 子命令「${sub}」，可用：reconcile`);
    const { root } = resolveRoot(flags.root);
    const cfg = readInterviewConfig(flags.config);
    if (cfg.enabled !== true) {
      return output(jsonFlag, {
        message: `interview 模块未启用，signals no-op（${cfg.detail}）`,
        registered: 0, deduped: 0, flagged: 0,
      });
    }
    let result = { registered: 0, deduped: 0, flagged: 0 };
    if (flags['scan-reports']) {
      const reportsDir = flags['reports-dir'] && flags['reports-dir'] !== true
        ? flags['reports-dir']
        : join(REPO_ROOT, 'reports');
      const r = scanReports(root, reportsDir);
      result.registered = r.registered;
      result.deduped = r.deduped;
    }
    if (flags['check-cv']) {
      const ledgerPath = flags.ledger && flags.ledger !== true
        ? flags.ledger
        : join(REPO_ROOT, 'cv-evolve', 'ledger.yml');
      const c = checkCvFacts(root, ledgerPath);
      result.flagged = c.flagged;
      result.checked = c.checked;
      if (c.no_ledger) result.no_ledger = true;
    }
    output(jsonFlag, {
      message: `✓ signals reconcile：新增 ${result.registered}，去重 ${result.deduped}，CV 核验标记 ${result.flagged}`,
      ...result,
    });
  },

  async pack({ flags, jsonFlag, fail, output, positional }) {
    const { root } = resolveRoot(flags.root);
    const sub = positional[0] || 'build';
    if (sub === 'build') {
      if (!flags.application || flags.application === true) {
        return fail(EXIT.USAGE, '用法：pack build --application <num> [--round 一面] [--minutes 60] [--fixtures-tracker <json>] [--reports-dir <dir>] [--cv-file <md>] [--allow-real-tracker]');
      }
      // 真实 tracker（只读）：--allow-real-tracker 显式授权后经统一后端拉取注入（core 保持同步）
      let trackerRows;
      if (!flags['fixtures-tracker'] || flags['fixtures-tracker'] === true) {
        if (!flags['allow-real-tracker']) {
          return fail(EXIT.VALIDATION, '未提供 --fixtures-tracker，且真实 tracker 读取需 --allow-real-tracker（P2 默认关闭）');
        }
        const { listApplications } = await import('../tracker-backend.mjs');
        trackerRows = await listApplications();
      }
      try {
        const pack = compilePack(root, gatherContext(root, {
          applicationNum: Number(flags.application),
          round: flags.round && flags.round !== true ? flags.round : null,
          trackerFile: flags['fixtures-tracker'] && flags['fixtures-tracker'] !== true ? flags['fixtures-tracker'] : undefined,
          trackerRows,
          roundsFile: flags['fixtures-rounds'] && flags['fixtures-rounds'] !== true ? flags['fixtures-rounds'] : undefined,
          reportsDir: flags['reports-dir'] && flags['reports-dir'] !== true ? flags['reports-dir'] : join(REPO_ROOT, 'reports'),
          cvFile: flags['cv-file'] && flags['cv-file'] !== true ? flags['cv-file'] : undefined,
        }), { prepMinutes: flags.minutes && flags.minutes !== true ? Number(flags.minutes) : 60 });
        return output(jsonFlag, {
          message: `✓ pack 编译：${pack.pack_id}（draft；selected ${pack.selected_blocks.length}，硬闸门 ${pack.hard_gates.length}，覆盖缺口 ${pack.coverage_gaps.length}）`,
          ...pack,
        });
      } catch (e) {
        if (e instanceof ValidationError) return fail(EXIT.VALIDATION, e.message);
        if (e instanceof PathEscapeError) return fail(EXIT.VALIDATION, e.message);
        throw e;
      }
    }
    if (sub === 'list') {
      const { paths } = resolveRoot(root);
      if (!existsSync(paths.packsDir)) return output(jsonFlag, { packs: [] });
      const packs = readdirSync(paths.packsDir)
        .filter((d) => /^pack-[a-f0-9]{12}$/.test(d) && existsSync(join(paths.packsDir, d, 'pack.json')))
        .map((d) => JSON.parse(readFileSync(join(paths.packsDir, d, 'pack.json'), 'utf8')));
      if (jsonFlag) return output(jsonFlag, { packs });
      for (const p of packs) {
        console.log(`  [${p.status}] ${p.pack_id} #${p.application_num} ${p.round || ''} ${p.created_at.slice(0, 16)}`);
      }
      return;
    }
    if (sub === 'freeze') {
      const packId = positional[1];
      if (!packId) return fail(EXIT.USAGE, '用法：pack freeze <pack_id>');
      try {
        const r = freezePack(root, packId);
        return output(jsonFlag, { message: r.idempotent ? `♻ pack ${packId} 已冻结（幂等）` : `✓ pack ${packId} 已冻结（快照落盘，知识库后续变化不影响它）`, ...r });
      } catch (e) {
        if (e instanceof ValidationError) return fail(EXIT.VALIDATION, e.message);
        throw e;
      }
    }
    if (sub === 'show') {
      const packId = positional[1];
      if (!packId) return fail(EXIT.USAGE, '用法：pack show <pack_id>');
      try {
        const md = renderPack(root, packId);
        if (jsonFlag) return output(jsonFlag, { markdown: md });
        console.log(md);
        return;
      } catch (e) {
        if (e instanceof ValidationError) return fail(EXIT.VALIDATION, e.message);
        throw e;
      }
    }
    return fail(EXIT.USAGE, '用法：pack build|list|show|freeze');
  },

  studio({ flags, jsonFlag, fail, output }) {
    const { root } = resolveRoot(flags.root);
    const port = flags.port && flags.port !== true ? Number(flags.port) : 8790;
    const token = randomToken();
    const cfg = readInterviewConfig(flags.config);
    if (!cfg.ok) return fail(EXIT.VALIDATION, cfg.detail);
    let asr;
    try {
      asr = buildAsrProviderFactory(cfg.raw?.asr || {});
    } catch (e) {
      return fail(EXIT.VALIDATION, e.message);
    }
    import('./server/server.mjs').then(async ({ createStudioServer }) => {
      const { configureRetrieval } = await import('./server/retrieval-service.mjs');
      const retrieval = configureRetrieval(cfg.raw?.embedding);
      const srv = await createStudioServer(root, { port, token });
      srv.attachWs({ token, asrConfig: { createProvider: asr.createProvider } });
      const real = srv.address().port;
      const distDir = join(REPO_ROOT, 'apps', 'interview-studio', 'dist');
      if (!existsSync(distDir)) {
        console.log(`⚠ 前端尚未构建（${distDir} 不存在），页面将打不开。先运行：`);
        console.log(`    npm --prefix apps/interview-studio install`);
        console.log(`    npm run interview:studio:build`);
        console.log(`  构建完成后重启本服务。`);
      }
      console.log(`✓ Interview Studio 已启动（仅本机）：`);
      console.log(`  http://127.0.0.1:${real}/?token=${token}`);
      console.log(`  token: ${token}`);
      console.log(`  ASR：${asr.detail}`);
      console.log(`  检索：${retrieval.detail}`);
      console.log('  Ctrl-C 退出；数据目录：' + root);
    }).catch((e) => {
      fail(EXIT.UNEXPECTED, `启动失败：${e.message}`);
    });
  },

  patch({ flags, jsonFlag, fail, output, positional }) {
    const { root } = resolveRoot(flags.root);
    const sub = positional[0];
    if (sub === 'propose') {
      if (!flags.file || flags.file === true) return fail(EXIT.USAGE, '用法：patch propose --file <patch.json>');
      if (!existsSync(flags.file)) return fail(EXIT.NOT_FOUND, `文件不存在：${flags.file}`);
      let obj;
      try {
        obj = JSON.parse(readFileSync(flags.file, 'utf8'));
      } catch (e) {
        return fail(EXIT.VALIDATION, `patch 文件不是合法 JSON：${e.message}`);
      }
      try {
        const patch = proposePatch(root, obj);
        return output(jsonFlag, { message: `✓ patch propose：${patch.patch_id}（pending，等人工 approve）`, patch_id: patch.patch_id, status: patch.status });
      } catch (e) {
        if (e instanceof ValidationError) return fail(EXIT.VALIDATION, e.message);
        throw e;
      }
    }
    if (sub === 'list') {
      const patches = listPatches(root, { status: flags.status && flags.status !== true ? flags.status : undefined });
      if (jsonFlag) return output(jsonFlag, { patches });
      const lines = patches.map((p) => `  [${p.status}] ${p.patch_id} ${p.type} → ${p.target_id || '(无)'}：${p.reason}`);
      console.log(`共 ${patches.length} 个 patch：\n${lines.join('\n')}`);
      return;
    }
    const action = sub;
    if (!['approve', 'reject', 'apply'].includes(action)) {
      return fail(EXIT.USAGE, '用法：patch propose|list|approve|reject|apply');
    }
    const patchId = positional[1];
    if (!patchId) return fail(EXIT.USAGE, `用法：patch ${action} <patch_id>`);
    try {
      if (action === 'apply') {
        const result = applyPatch(root, patchId);
        return output(jsonFlag, {
          message: result.idempotent ? `♻ patch ${patchId} 已应用过（幂等 no-op）` : `✓ patch ${patchId} 已应用`,
          ...result,
        });
      }
      const patch = setPatchStatus(root, patchId, action);
      return output(jsonFlag, { message: `✓ patch ${patchId} → ${patch.status}`, patch_id: patch.patch_id, status: patch.status });
    } catch (e) {
      if (e instanceof ValidationError) return fail(EXIT.VALIDATION, e.message);
      throw e;
    }
  },

  stats({ flags, jsonFlag, fail, output }) {
    const { root } = resolveRoot(flags.root);
    const stats = computeStats(root, {
      track: flags.track && flags.track !== true ? flags.track : undefined,
      round: flags.round && flags.round !== true ? flags.round : undefined,
      days: flags.days && flags.days !== true ? Number(flags.days) : undefined,
    });
    if (jsonFlag) return output(jsonFlag, stats);
    const lines = stats.blocks.map((b) => {
      const pct = (v) => (v === null || v === undefined ? '—' : `${Math.round(v * 100)}%`);
      return `  ${b.block_id}  频率:${pct(b.frequency)} 掌握:${pct(b.mastery)} 辅助掌握:${pct(b.mastery_assisted)} 优先级:${pct(b.priority)}${b.needs_review ? ' ⛔事实冲突' : ''}${b.frequency_low_sample ? ' （场次<5）' : ''}${b.mastery_low_sample ? ' （独立样本<5）' : ''}`;
    });
    console.log(`真实样本 ${stats.real_samples} 场${stats.note ? `\n⚠ ${stats.note}` : ''}\n${lines.join('\n')}`);
  },

  review({ flags, jsonFlag, fail, output, positional }) {
    const { root } = resolveRoot(flags.root);
    const sub = positional[0];
    if (!flags.session || flags.session === true) return fail(EXIT.USAGE, '用法：review prepare|apply|show --session <id> [--file <result.json>]');
    if (sub === 'prepare') {
      try {
        return output(jsonFlag, reviewPrepare(root, flags.session));
      } catch (e) {
        if (e instanceof ValidationError) return fail(EXIT.VALIDATION, e.message);
        throw e;
      }
    }
    if (sub === 'apply') {
      if (!flags.file || flags.file === true) return fail(EXIT.USAGE, '用法：review apply --session <id> --file <result.json>');
      if (!existsSync(flags.file)) return fail(EXIT.NOT_FOUND, `文件不存在：${flags.file}`);
      let obj;
      try {
        obj = JSON.parse(readFileSync(flags.file, 'utf8'));
      } catch (e) {
        return fail(EXIT.VALIDATION, `结果文件不是合法 JSON：${e.message}`);
      }
      try {
        const result = reviewApply(root, flags.session, obj);
        return output(jsonFlag, {
          message: `✓ review apply：${result.questions} 问（冲突闸门 ${result.needs_review}，新问题 ${result.new_questions}）`,
          ...result,
        });
      } catch (e) {
        if (e instanceof ValidationError) return fail(EXIT.VALIDATION, e.message);
        throw e;
      }
    }
    if (sub === 'show') {
      try {
        if (!getSession(root, flags.session)) {
          return fail(EXIT.NOT_FOUND, `session 不存在：${flags.session}`);
        }
      } catch (e) {
        if (e instanceof ValidationError) return fail(EXIT.VALIDATION, e.message);
        throw e;
      }
      const { paths } = resolveRoot(root);
      const f = join(paths.reviewsDir, flags.session, 'review.json');
      if (!existsSync(f)) return fail(EXIT.NOT_FOUND, `session ${flags.session} 还没有复盘结果（先 review apply）`);
      const review = JSON.parse(readFileSync(f, 'utf8'));
      if (jsonFlag) return output(jsonFlag, review);
      console.log(readFileSync(join(paths.reviewsDir, flags.session, 'review.md'), 'utf8'));
      return;
    }
    return fail(EXIT.USAGE, '用法：review prepare|apply|show');
  },

  segment({ flags, jsonFlag, fail, output, positional }) {
    const { root } = resolveRoot(flags.root);
    const sub = positional[0];
    if (!flags.session || flags.session === true) return fail(EXIT.USAGE, '用法：segment export|apply --session <id> [--file <result.json>]');
    if (sub === 'export') {
      return output(jsonFlag, segmentExport(root, flags.session));
    }
    if (sub === 'apply') {
      if (!flags.file || flags.file === true) return fail(EXIT.USAGE, '用法：segment apply --session <id> --file <result.json>');
      if (!existsSync(flags.file)) return fail(EXIT.NOT_FOUND, `文件不存在：${flags.file}`);
      let obj;
      try {
        obj = JSON.parse(readFileSync(flags.file, 'utf8'));
      } catch (e) {
        return fail(EXIT.VALIDATION, `结果文件不是合法 JSON：${e.message}`);
      }
      try {
        const result = segmentApply(root, flags.session, obj);
        return output(jsonFlag, {
          message: `✓ segment apply：${result.questions} 个问题${result.idempotent ? '（幂等跳过）' : ''}`,
          ...result,
        });
      } catch (e) {
        if (e instanceof ValidationError) return fail(EXIT.VALIDATION, e.message);
        throw e;
      }
    }
    return fail(EXIT.USAGE, '用法：segment export|apply');
  },

  align({ flags, jsonFlag, fail, output, positional }) {
    const { root } = resolveRoot(flags.root);
    const sub = positional[0];
    if (!flags.session || flags.session === true) return fail(EXIT.USAGE, '用法：align export|apply --session <id> [--file <result.json>]');
    if (sub === 'export') {
      try {
        return output(jsonFlag, alignExport(root, flags.session));
      } catch (e) {
        if (e instanceof ValidationError) return fail(EXIT.VALIDATION, e.message);
        throw e;
      }
    }
    if (sub === 'apply') {
      if (!flags.file || flags.file === true) return fail(EXIT.USAGE, '用法：align apply --session <id> --file <result.json>');
      if (!existsSync(flags.file)) return fail(EXIT.NOT_FOUND, `文件不存在：${flags.file}`);
      let obj;
      try {
        obj = JSON.parse(readFileSync(flags.file, 'utf8'));
      } catch (e) {
        return fail(EXIT.VALIDATION, `结果文件不是合法 JSON：${e.message}`);
      }
      try {
        const result = alignApply(root, flags.session, obj);
        return output(jsonFlag, { message: `✓ align apply：${result.aligned} 个问题已对齐`, ...result });
      } catch (e) {
        if (e instanceof ValidationError) return fail(EXIT.VALIDATION, e.message);
        throw e;
      }
    }
    return fail(EXIT.USAGE, '用法：align export|apply');
  },

  transcript({ flags, jsonFlag, fail, output, positional }) {
    const sub = positional[0] || 'import';
    if (sub !== 'import') return fail(EXIT.USAGE, `未知 transcript 子命令「${sub}」，可用：import`);
    const { root } = resolveRoot(flags.root);
    if (!flags.file || flags.file === true) return fail(EXIT.USAGE, '用法：transcript import --file <逐字稿.md|srt|json> [--application N] [--round 一面]');
    if (!existsSync(flags.file)) return fail(EXIT.NOT_FOUND, `文件不存在：${flags.file}`);
    const round = flags.round && flags.round !== true ? flags.round : null;
    if (round && !ROUNDS.includes(round)) {
      return fail(EXIT.VALIDATION, `round「${round}」不在白名单：${ROUNDS.join(' / ')}`);
    }
    const applicationNum = flags.application && flags.application !== true ? Number(flags.application) : null;
    if (flags.application && !Number.isInteger(applicationNum)) {
      return fail(EXIT.USAGE, '--application 必须是整数编号');
    }
    const text = readFileSync(flags.file, 'utf8');
    const existing = findSessionByImport(root, { sourceText: text, applicationNum, round });
    if (existing) {
      return output(jsonFlag, {
        message: `♻ 该逐字稿已导入过（同 hash + 申请 + 轮次），复用 session ${existing}，不重复计数`,
        session_id: existing, reused: true,
      });
    }
    let utterances;
    try {
      utterances = normalizeTranscript(text, detectFormat(flags.file));
    } catch (e) {
      return fail(EXIT.VALIDATION, `逐字稿解析失败：${e.message}`);
    }
    const session = createSession(root, {
      mode: 'historical_import',
      source: basename(flags.file),
      applicationNum,
      round,
      sourceText: text,
    });
    saveUtterances(root, session.session_id, utterances);
    output(jsonFlag, {
      message: `✓ 逐字稿导入：session ${session.session_id}，utterances ${utterances.length} 条（角色 unknown 待确认）`,
      session_id: session.session_id,
      utterances: utterances.length,
      reused: false,
    });
  },

  import({ flags, jsonFlag, fail, output, positional }) {
    const { root } = resolveRoot(flags.root);
    const sub = positional[0];
    if (sub === 'apply') {
      if (!flags.file || flags.file === true) return fail(EXIT.USAGE, '用法：import apply --file <candidates.json>');
      if (!existsSync(flags.file)) return fail(EXIT.NOT_FOUND, `文件不存在：${flags.file}`);
      let obj;
      try {
        obj = JSON.parse(readFileSync(flags.file, 'utf8'));
      } catch (e) {
        return fail(EXIT.VALIDATION, `候选文件不是合法 JSON：${e.message}`);
      }
      try {
        const result = applyCandidates(root, obj);
        return output(jsonFlag, {
          message: `✓ import apply：候选 ${result.applied.length}（重复 ${result.duplicates.length}）`,
          ...result,
        });
      } catch (e) {
        if (e instanceof ValidationError) return fail(EXIT.VALIDATION, e.message);
        throw e;
      }
    }
    if (!flags.file || flags.file === true) return fail(EXIT.USAGE, '用法：import --file <笔记.md>（或 import apply --file <candidates.json>）');
    if (!existsSync(flags.file)) return fail(EXIT.NOT_FOUND, `文件不存在：${flags.file}`);
    const r = ingestOriginal(root, flags.file);
    const message = r.reused
      ? `♻ 已导入过（hash ${r.hash.slice(0, 12)}），复用原件，不重复保存`
      : `✓ 原件已存 imports/（hash ${r.hash.slice(0, 12)}）。下一步：生成候选 JSON 后跑 import apply --file <candidates.json>`;
    output(jsonFlag, { message, ...r });
  },

  practice({ flags, jsonFlag, fail, output }) {
    const { root } = resolveRoot(flags.root);
    let blocks = readBlocks(root);
    if (flags.track) blocks = blocks.filter((b) => (b.frontMatter.tracks || []).includes(flags.track));
    if (!blocks.length) {
      const msg = '知识库为空（或没有匹配 track 的块）。先跑 bootstrap --from cv → dig → approve 建立第一批可练习块。';
      return output(jsonFlag, { message: msg, blocks: [] });
    }
    const sections = [];
    for (const b of blocks) {
      const fm = b.frontMatter;
      const qLines = (fm.questions || []).map((q) => `- ${q}`).join('\n');
      const aLines = (fm.anchors || []).map((a) => `#${a}`).join(' ');
      const sec30 = (b.body.match(/## 30 秒版\n([\s\S]*?)(?=\n## |$)/) || ['', ''])[1].trim();
      sections.push(
        `## ${fm.block_id}（${fm.kind}, criticality: ${fm.criticality || 'normal'}）\n\n`
        + `**问题：**\n${qLines}\n\n**锚点：** ${aLines || '（无）'}\n\n### 30 秒版\n${sec30}\n`
      );
    }
    const md = `# 练习题单（${blocks.length} 块）\n\n${sections.join('\n---\n\n')}`;
    if (jsonFlag) return output(jsonFlag, { markdown: md, blocks: blocks.map((b) => b.frontMatter.block_id) });
    console.log(md);
  },

  drafts({ flags, jsonFlag, fail, output, positional }) {
    const sub = positional[0] || 'export';
    if (sub !== 'export') return fail(EXIT.USAGE, `未知 drafts 子命令「${sub}」，可用：export`);
    const { root } = resolveRoot(flags.root);
    const task = draftsExport(root);
    if (!task.seeds.length) {
      return fail(EXIT.NOT_FOUND, '没有 draft_ready 状态的种子（先跑 dig prepare / dig ingest）。');
    }
    if (jsonFlag) return output(jsonFlag, task);
    console.log(task.instructions);
    console.log('\n待起草种子：');
    for (const s of task.seeds) {
      console.log(`\n[${s.seed_id}] ${s.question}\n  原话：${(s.raw_answer || '').slice(0, 200)}`);
    }
  },

  approve({ flags, jsonFlag, fail, output }) {
    if (!flags.file || flags.file === true) return fail(EXIT.USAGE, '用法：approve --file <drafts.json>');
    if (!existsSync(flags.file)) return fail(EXIT.NOT_FOUND, `文件不存在：${flags.file}`);
    let obj;
    try {
      obj = JSON.parse(readFileSync(flags.file, 'utf8'));
    } catch (e) {
      return fail(EXIT.VALIDATION, `草稿文件不是合法 JSON：${e.message}`);
    }
    const { root } = resolveRoot(flags.root);
    try {
      const result = approveDrafts(root, obj);
      return output(jsonFlag, {
        message: `✓ approve：激活 ${result.applied.length} 块，跳过 ${result.skipped.length}（幂等）`,
        ...result,
      });
    } catch (e) {
      if (e instanceof ValidationError) return fail(EXIT.VALIDATION, e.message);
      throw e;
    }
  },

  dig({ flags, jsonFlag, fail, output, positional }) {
    const sub = positional[0];
    const { root } = resolveRoot(flags.root);
    if (sub === 'prepare') {
      const questions = digPrepare(root, { limit: Number(flags.limit) || 5 });
      if (jsonFlag) return output(jsonFlag, { questions });
      const lines = questions.map((q, i) => `${i + 1}. ${q.question}\n   (${q.intent_key}, seed_id: ${q.seed_id})`);
      console.log(`本轮深挖 ${questions.length} 题（候选人可答 / 可跳过 / 可说记不清 / 可明确说没做过）：\n${lines.join('\n')}`);
      return;
    }
    if (sub === 'ingest') {
      if (!flags.file || flags.file === true) return fail(EXIT.USAGE, '用法：dig ingest --file <result.json>');
      if (!existsSync(flags.file)) return fail(EXIT.NOT_FOUND, `文件不存在：${flags.file}`);
      let obj;
      try {
        obj = JSON.parse(readFileSync(flags.file, 'utf8'));
      } catch (e) {
        return fail(EXIT.VALIDATION, `结果文件不是合法 JSON：${e.message}`);
      }
      try {
        const result = digIngest(root, obj);
        return output(jsonFlag, {
          message: `✓ dig ingest：处理 ${result.applied.length} 个种子`,
          ...result,
        });
      } catch (e) {
        if (e instanceof ValidationError) return fail(EXIT.VALIDATION, e.message);
        throw e;
      }
    }
    return fail(EXIT.USAGE, '用法：dig prepare | dig ingest --file <result.json>');
  },

  init({ flags, jsonFlag, fail, output }) {
    const { root, paths } = resolveRoot(flags.root);
    const DIRS = [
      paths.imports, paths.blocksDir, paths.draftsDir, paths.versionsDir,
      dirname(paths.bootstrapFile), dirname(paths.signalsFile),
      paths.packsDir, paths.sessionsDir, paths.reviewsDir, paths.patchesDir,
      paths.cacheDir, paths.evalPrivateDir,
    ];
    let created = 0;
    try {
      for (const dir of DIRS) {
        mkdirSync(dir, { recursive: true });
        const keep = join(dir, '.gitkeep');
        if (!existsSync(keep)) {
          writeFileSync(keep, '');
          created++;
        }
      }
    } catch (e) {
      return fail(e instanceof PathEscapeError ? EXIT.VALIDATION : EXIT.UNEXPECTED, e.message);
    }
    output(jsonFlag, {
      message: `✓ init 完成：${root}（新建 ${created} 项；幂等，可重复运行）`,
      root,
    });
  },

  doctor({ flags, jsonFlag, fail, output }) {
    const { root } = resolveRoot(flags.root);
    const checks = {};
    const nodeMajor = Number(process.versions.node.split('.')[0]);
    checks.node = { ok: nodeMajor >= 22, detail: `node ${process.versions.node}${nodeMajor >= 22 ? '' : '（需要 22/24 LTS）'}` };
    checks.yaml = { ok: existsSync(join(REPO_ROOT, 'node_modules', 'yaml')), detail: 'yaml ^2 已安装' };
    checks.ajv = { ok: existsSync(join(REPO_ROOT, 'node_modules', 'ajv')), detail: 'ajv ^8 已安装' };
    let writableOk = false;
    if (existsSync(root)) {
      const probe = join(root, `.doctor-probe-${process.pid}`);
      try {
        writeFileSync(probe, '');
        unlinkSync(probe);
        writableOk = true;
      } catch {}
    }
    checks.writable = { ok: writableOk, detail: writableOk ? root : (existsSync(root) ? `${root} 不可写` : `${root} 不存在（先运行 init）`) };
    const cfg = readInterviewConfig(flags.config);
    checks.config = cfg;
    try {
      const asrF = buildAsrProviderFactory(cfg.raw?.asr || {});
      checks.asr = { ok: true, detail: asrF.detail };
    } catch (e) {
      checks.asr = { ok: false, detail: e.message };
    }
    const allOk = Object.values(checks).every((c) => c.ok);
    if (!allOk) {
      const bad = Object.entries(checks).filter(([, c]) => !c.ok).map(([k, c]) => `${k}: ${c.detail}`);
      output(jsonFlag, { message: `doctor 检查未通过：\n- ${bad.join('\n- ')}`, checks }, { ok: false });
      process.exit(EXIT.VALIDATION);
    }
    output(jsonFlag, { message: `✓ doctor 检查全部通过：${root}`, checks });
  },

  validate({ flags, jsonFlag, fail }) {
    if (!flags.file || flags.file === true) return fail(EXIT.USAGE, '用法：validate --file <block.md>');
    if (!existsSync(flags.file)) return fail(EXIT.NOT_FOUND, `文件不存在：${flags.file}`);
    let text;
    try {
      text = readFileSync(flags.file, 'utf8');
    } catch (e) {
      return fail(EXIT.UNEXPECTED, `读取失败：${e.message}`);
    }
    let fm;
    try {
      fm = splitFrontMatter(text).frontMatter;
    } catch (e) {
      return fail(EXIT.VALIDATION, e.message);
    }
    try {
      assertValid('answer-block', fm);
    } catch (e) {
      return fail(EXIT.VALIDATION, e.message);
    }
    const dups = checkRubricUnique(fm);
    if (dups.length) {
      return fail(EXIT.VALIDATION, `rubric id 重复：${dups.join(', ')}（同一区段内 id 必须唯一）`);
    }
    output(jsonFlag, {
      message: `✓ 校验通过：${fm.block_id} (revision ${fm.revision})`,
      block_id: fm.block_id,
      revision: fm.revision,
    });
  },
};

function main() {
  const argv = process.argv.slice(2);
  const { flags, positional } = parseArgs(argv);
  const jsonFlag = !!flags.json;
  const command = positional[0];
  const fail = makeExit(jsonFlag);

  if (!command) {
    fail(EXIT.USAGE, '用法：interview:kb -- <command> [flags]。可用命令：validate（P0）；更多命令随 Phase 1 增加。--help 查看说明。');
  }
  if (flags.help && command === 'help') {
    console.log('npm run interview:kb -- <command> [flags]\n命令：validate --file <block.md>');
    process.exit(EXIT.OK);
  }
  const cmd = commands[command];
  if (!cmd) {
    fail(EXIT.USAGE, `未知命令「${command}」。可用命令：${Object.keys(commands).join(', ')}`);
  }
  // async 命令（如 pack 的真实 tracker 拉取）的 rejection 统一走未预期错误出口
  Promise.resolve(cmd({ flags, positional: positional.slice(1), jsonFlag, fail, output })).catch((e) => {
    if (jsonFlag) console.log(JSON.stringify({ ok: false, message: e.message }, null, 2));
    else console.error(`未预期错误：${e.message}`);
    process.exit(EXIT.UNEXPECTED);
  });
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  try {
    main();
  } catch (e) {
    const jsonFlag = process.argv.includes('--json');
    if (jsonFlag) console.log(JSON.stringify({ ok: false, message: e.message }, null, 2));
    else console.error(`未预期错误：${e.message}`);
    process.exit(EXIT.UNEXPECTED);
  }
}
