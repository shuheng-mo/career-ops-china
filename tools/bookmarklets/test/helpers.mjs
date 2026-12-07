// Shared helpers for bookmarklet + inbox-server tests.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeBookmarklet } from '../../build-bookmarklets.mjs';
export { encodeBookmarklet };

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const BOOKMARKLET_DIR = path.resolve(HERE, '..');
export const SERVER_PATH = path.resolve(BOOKMARKLET_DIR, '..', 'jd-inbox-server.mjs');
export const REPO_ROOT = path.resolve(BOOKMARKLET_DIR, '..', '..');

export function isPortFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => srv.close(() => resolve(true)));
    srv.listen(port, '127.0.0.1');
  });
}

// Spawns the real jd-inbox-server.mjs and resolves with the actual bound port.
export function startInboxServer({ port = 0, inbox, token } = {}) {
  const argv = [SERVER_PATH, `--port=${port}`, `--inbox=${inbox}`];
  if (token) argv.push(`--token=${token}`);
  const child = spawn(process.execPath, argv, {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let allOut = '';
  const ready = new Promise((resolve, reject) => {
    const onData = (d) => {
      allOut += d.toString();
      const m = allOut.match(/listening on http:\/\/localhost:(\d+)/);
      if (m) resolve(Number(m[1]));
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', (d) => { allOut += d.toString(); });
    child.once('exit', (code) => reject(new Error(`inbox server exited early (code ${code}):\n${allOut}`)));
    setTimeout(() => reject(new Error(`inbox server did not start in 5s:\n${allOut}`)), 5000).unref();
  });
  return ready.then((actualPort) => ({ child, port: actualPort }));
}

export function stopInboxServer(child) {
  return new Promise((resolve) => {
    if (!child || child.exitCode !== null) return resolve();
    child.once('exit', () => resolve());
    child.kill('SIGTERM');
  });
}

export function tmpInboxDir(label) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `jd-inbox-${label}-`));
}

// Byte-identical to the string users drag from install.html (encode → decode round-trip).
export function readBookmarkletSource(name) {
  const src = fs.readFileSync(path.join(BOOKMARKLET_DIR, name), 'utf8');
  return decodeURIComponent(encodeBookmarklet(src).slice('javascript:'.length));
}

export async function installStubs(page) {
  await page.evaluate(() => {
    window.__jdTest = { alerts: [], opens: [] };
    window.alert = (m) => window.__jdTest.alerts.push(String(m));
    window.open = (u) => { window.__jdTest.opens.push(String(u)); return null; };
  });
}

export async function runBookmarklet(page, name) {
  await page.evaluate(readBookmarkletSource(name));
}

export function inboxFiles(inboxDir) {
  try {
    return fs.readdirSync(inboxDir).filter((f) => f.endsWith('.json')).sort();
  } catch {
    return [];
  }
}

export function readJdGetUrl(urlStr) {
  const u = new URL(urlStr);
  return { u, payload: JSON.parse(u.searchParams.get('d')) };
}
