// Where Kantor keeps its own files: ~/.kantor (override with KANTOR_HOME).
// Installs from before the rename used ~/.agent-office and AGENT_OFFICE_* variables: the folder
// is moved over once, and the old variable names still work.
//   token          random secret the office page must send for control actions
//   config.json    known projects, last theme
//   themes/<id>/   themes you made
//   bridge.log     log of a bridge started in the background

import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync, chmodSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

/** KANTOR_<name>, or the pre-rename AGENT_OFFICE_<name>. */
export function env(name) {
  return process.env[`KANTOR_${name}`] ?? process.env[`AGENT_OFFICE_${name}`];
}

const LEGACY_DIR = join(homedir(), '.agent-office');
const DEFAULT_DIR = join(homedir(), '.kantor');

/**
 * The data folder, moving ~/.agent-office to ~/.kantor the first time. If the move fails
 * (on Windows a running bridge keeps a file open), the old folder keeps working until next time.
 */
export function migrateDataDir() {
  const custom = env('HOME');
  if (custom) return resolve(custom);
  if (!existsSync(DEFAULT_DIR) && existsSync(LEGACY_DIR)) {
    try { renameSync(LEGACY_DIR, DEFAULT_DIR); } catch { return LEGACY_DIR; }
  }
  return DEFAULT_DIR;
}

export const DATA_DIR = migrateDataDir();
export const USER_THEMES = join(DATA_DIR, 'themes');
export const BUILTIN_THEMES = join(ROOT, 'themes');
// The built-in team. Not loaded by Claude Code on its own: a project gets it only when you install it.
export const TEAM_TEMPLATE = join(ROOT, 'team');
export const PROMPTS = join(ROOT, 'prompts');
export const PORT = Number(env('PORT')) || 7777;

export function ensureDataDir() {
  mkdirSync(USER_THEMES, { recursive: true });
}

export function token() {
  ensureDataDir();
  const file = join(DATA_DIR, 'token');
  if (existsSync(file)) {
    const t = readFileSync(file, 'utf8').trim();
    if (t.length >= 32) return t;
  }
  const t = randomBytes(24).toString('hex');
  writeFileSync(file, t + '\n', { mode: 0o600 });
  try { chmodSync(file, 0o600); } catch { /* Windows */ }
  return t;
}

export function readConfig() {
  try { return JSON.parse(readFileSync(join(DATA_DIR, 'config.json'), 'utf8')); } catch { return {}; }
}

export function writeConfig(patch) {
  ensureDataDir();
  const next = { ...readConfig(), ...patch };
  writeFileSync(join(DATA_DIR, 'config.json'), JSON.stringify(next, null, 2) + '\n');
  return next;
}
