#!/usr/bin/env node
// SessionStart hook: makes sure the Kantor bridge is running, starting it in the
// background (detached, so it outlives this session) when it is not. Silent, always exits 0.

import { spawn } from 'node:child_process';
import { openSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env, migrateDataDir } from '../bridge/paths.mjs';

const port = Number(env('PORT')) || 7777;
const server = fileURLToPath(new URL('../bridge/server.mjs', import.meta.url));
let home = migrateDataDir();

process.stdin.resume();
process.stdin.on('data', () => {});

const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The running bridge's version, or null when none answers. */
async function runningVersion() {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(800) });
    if (!r.ok) return null;
    return String((await r.json()).version ?? 'old');
  } catch {
    return null;
  }
}

try {
  let current = await runningVersion();
  // After a plugin update, replace the older bridge that is still running.
  if (current && current !== version) {
    try {
      const token = readFileSync(join(home, 'token'), 'utf8').trim();
      await fetch(`http://127.0.0.1:${port}/api/shutdown`, { method: 'POST', headers: { 'x-kantor-token': token, 'x-agent-office-token': token }, signal: AbortSignal.timeout(1000) });
      await sleep(600);
      current = await runningVersion();
      home = migrateDataDir(); // the old bridge has let go of its files
    } catch { /* leave it */ }
  }
  if (!current && env('AUTOSTART') !== '0') {
    mkdirSync(home, { recursive: true });
    const log = openSync(join(home, 'bridge.log'), 'a');
    const child = spawn(process.execPath, [server, '--idle-exit', '21600'], {
      detached: true,
      stdio: ['ignore', log, log],
      windowsHide: true,
      env: { ...process.env, KANTOR_SESSION_LABEL: '', AGENT_OFFICE_SESSION_LABEL: '' },
    });
    child.unref();
  }
} catch { /* never disturb Claude Code */ }
process.exit(0);
