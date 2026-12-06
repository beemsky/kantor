// Reads Claude Code subagent definitions (.claude/agents/*.md) so characters get
// the right name, colour and model before their first token is spent.

import { readdir, readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { guessRole } from '../web/js/core/activities.js';

const unquote = (v) => ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")) ? v.slice(1, -1) : v);

/**
 * The YAML frontmatter of an agent or skill file. Plain keys become strings; lists written
 * as `[a, b]` or as indented `- a` lines become arrays.
 */
export function parseFrontmatter(text) {
  const m = String(text).match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const out = {};
  let listKey = null;
  for (const line of m[1].split(/\r?\n/)) {
    const item = line.match(/^\s+-\s+(.*)$/);
    if (item && listKey) { out[listKey].push(unquote(item[1].trim())); continue; }
    const kv = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (!kv) { listKey = null; continue; }
    const v = kv[2].trim();
    if (v === '') { out[kv[1]] = []; listKey = kv[1]; continue; }
    listKey = null;
    if (v.startsWith('[') && v.endsWith(']')) out[kv[1]] = v.slice(1, -1).split(',').map((s) => unquote(s.trim())).filter(Boolean);
    else out[kv[1]] = unquote(v);
  }
  for (const [k, v] of Object.entries(out)) if (Array.isArray(v) && !v.length) out[k] = '';
  return out;
}

export const asList = (v) => (Array.isArray(v) ? v : v ? String(v).split(',').map((s) => s.trim()).filter(Boolean) : []);

async function isDir(p) {
  try { return (await stat(p)).isDirectory(); } catch { return false; }
}

// Finds the nearest .claude/agents walking up from `start`, skipping worktree copies.
async function findAgentsDir(start) {
  let dir = resolve(start);
  for (let i = 0; i < 12; i++) {
    const candidate = join(dir, '.claude', 'agents');
    if (await isDir(candidate) && !/[\\/]\.claude[\\/]worktrees[\\/]/.test(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

export async function readAgentsDir(agentsDir, team, prefix = '') {
  const entries = [];
  let files = [];
  try { files = await readdir(agentsDir); } catch { return entries; }
  for (const f of files) {
    if (!f.endsWith('.md')) continue;
    try {
      const fm = parseFrontmatter(await readFile(join(agentsDir, f), 'utf8'));
      const name = prefix + (fm.name || f.replace(/\.md$/, ''));
      const description = (fm.description || '').slice(0, 240);
      entries.push({
        name,
        description,
        model: fm.model || 'inherit',
        color: fm.color || null,
        skills: asList(fm.skills),
        isolation: fm.isolation || null,
        team,
        role: guessRole(name, description),
      });
    } catch { /* unreadable file: skip */ }
  }
  return entries;
}

const cache = new Map();

export function clearRosterCache() {
  cache.clear();
}

/** Roster for a project folder (plus the user's global agents). Cached per folder. */
export async function rosterFor(projectDir) {
  if (!projectDir) return [];
  const key = resolve(projectDir);
  if (cache.has(key)) return cache.get(key);
  const result = [];
  const local = await findAgentsDir(key);
  if (local) result.push(...await readAgentsDir(local, basename(dirname(dirname(local)))));
  const globalDir = join(homedir(), '.claude', 'agents');
  if (await isDir(globalDir)) result.push(...await readAgentsDir(globalDir, 'global'));
  cache.set(key, result);
  return result;
}
