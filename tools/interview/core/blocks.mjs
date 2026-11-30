import { existsSync, readFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import YAML from 'yaml';
import { resolveRoot, atomicWriteText, atomicWriteJson, safeJoin, PathEscapeError } from './storage.mjs';
import { splitFrontMatter } from './yaml.mjs';
import { assertValid } from './validation.mjs';

const MANIFEST_VERSION = 1;

export class BlockIdError extends PathEscapeError {}

/** CAS 冲突：客户端基于的 revision 已过期（SPEC §5.2，Web 端映射 HTTP 409） */
export class RevisionConflictError extends Error {
  constructor(blockId, expected, actual) {
    super(`块 ${blockId} 已被修改：你基于 revision ${expected}，当前是 ${actual}。请重新加载最新版本再保存（不覆盖他人/他处的修改）。`);
    this.name = 'RevisionConflictError';
    this.blockId = blockId;
    this.expected = expected;
    this.actual = actual;
  }
}

export function blockFilePath(root, blockId) {
  if (!/^[a-z0-9][a-z0-9-]{0,63}\.[a-z0-9][a-z0-9._-]{0,127}$/.test(blockId)) {
    throw new PathEscapeError(`非法 block_id：${blockId}`);
  }
  return safeJoin(root, `knowledge/blocks/${blockId}.md`);
}

function renderBlock(frontMatter, body) {
  const fm = YAML.stringify(frontMatter, { lineWidth: 0 });
  return `---\n${fm}---\n${body.startsWith('\n') || body.startsWith('#') ? body : `\n${body}`}`;
}

export function readManifest(root) {
  const { paths } = resolveRoot(root);
  mkdirSync(paths.versionsDir, { recursive: true });
  const manifestFile = join(paths.versionsDir, 'manifest.json');
  if (!existsSync(manifestFile)) {
    return { schema_version: MANIFEST_VERSION, blocks: {} };
  }
  return JSON.parse(readFileSync(manifestFile, 'utf8'));
}

export function writeBlock(root, frontMatter, body, { expectedRevision } = {}) {
  const { paths } = resolveRoot(root);
  const file = blockFilePath(root, frontMatter.block_id);
  let revision = frontMatter.revision || 1;
  if (existsSync(file)) {
    const prevRaw = readFileSync(file, 'utf8');
    const prev = splitFrontMatter(prevRaw).frontMatter;
    if (expectedRevision !== undefined && prev.revision !== expectedRevision) {
      throw new RevisionConflictError(frontMatter.block_id, expectedRevision, prev.revision);
    }
    revision = prev.revision + 1;
    // 旧正文不可变快照（SPEC §5.2：每次更新前保存旧正文+frontMatter；不伪造更早历史）
    const snapDir = join(paths.versionsDir, 'snapshots', frontMatter.block_id);
    const snapFile = join(snapDir, `rev-${prev.revision}.md`);
    if (!existsSync(snapFile)) {
      mkdirSync(snapDir, { recursive: true });
      atomicWriteText(snapFile, prevRaw);
    }
  }
  const next = { ...frontMatter, revision };
  assertValid('answer-block', next);
  const content = renderBlock(next, body);
  atomicWriteText(file, content);
  const hash = createHash('sha256').update(content).digest('hex');
  const manifest = readManifest(root);
  manifest.blocks[next.block_id] = manifest.blocks[next.block_id] || [];
  manifest.blocks[next.block_id].push({
    revision, hash, updated_at: new Date().toISOString(), status: next.status,
  });
  atomicWriteJson(join(paths.versionsDir, 'manifest.json'), manifest);
  return { revision, hash, file };
}

export function readBlocks(root, { all = false } = {}) {
  const { paths } = resolveRoot(root);
  if (!existsSync(paths.blocksDir)) return [];
  const blocks = [];
  for (const f of readdirSync(paths.blocksDir).sort()) {
    if (!f.endsWith('.md')) continue;
    const file = join(paths.blocksDir, f);
    const { frontMatter, body } = splitFrontMatter(readFileSync(file, 'utf8'));
    if (!all && frontMatter.status !== 'active') continue;
    blocks.push({ frontMatter, body, file, block_id: frontMatter.block_id });
  }
  return blocks;
}

export function readBlockById(root, blockId) {
  const file = blockFilePath(root, blockId);
  if (!existsSync(file)) return null;
  const { frontMatter, body } = splitFrontMatter(readFileSync(file, 'utf8'));
  return { frontMatter, body, file, block_id: frontMatter.block_id };
}
