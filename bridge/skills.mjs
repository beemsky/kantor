// Skills an agent can use: the project's .claude/skills, the user's ~/.claude/skills and
// the skills of installed plugins (named <plugin>:<skill>, as Claude Code names them).

import { readFile, readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { parseFrontmatter } from './roster.mjs';

const OWN = new Set(['buka', 'kantor', 'rekrut', 'tema', 'tim']); // Kantor's own skills (kantor = pre-rename name of buka)

async function isDir(p) {
  try { return (await stat(p)).isDirectory(); } catch { return false; }
}

async function readSkillsDir(dir, scope, prefix = '') {
  const out = [];
  let names = [];
  try { names = await readdir(dir); } catch { return out; }
  for (const folder of names) {
    try {
      const fm = parseFrontmatter(await readFile(join(dir, folder, 'SKILL.md'), 'utf8'));
      const name = String(fm.name || folder);
      out.push({ name: prefix + name, description: String(fm.description || '').slice(0, 220), scope });
    } catch { /* not a skill */ }
  }
  return out;
}

/** The project folder that holds .claude/skills, walking up from `start`. */
async function findSkillsDir(start) {
  let dir = resolve(start);
  for (let i = 0; i < 12; i++) {
    const candidate = join(dir, '.claude', 'skills');
    if (await isDir(candidate) && !/[\\/]\.claude[\\/]worktrees[\\/]/.test(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/** Skills of plugins installed from marketplaces: ~/.claude/plugins/cache/<market>/<plugin>/<version>/skills. */
async function pluginSkills() {
  const cache = join(homedir(), '.claude', 'plugins', 'cache');
  const out = [];
  let markets = [];
  try { markets = await readdir(cache); } catch { return out; }
  for (const market of markets) {
    let plugins = [];
    try { plugins = await readdir(join(cache, market)); } catch { continue; }
    for (const plugin of plugins) {
      if (plugin === 'kantor' || plugin === 'agent-office') continue;
      let versions = [];
      try { versions = await readdir(join(cache, market, plugin)); } catch { continue; }
      let newest = null;
      for (const v of versions) {
        try {
          const st = await stat(join(cache, market, plugin, v));
          if (st.isDirectory() && (!newest || st.mtimeMs > newest.t)) newest = { v, t: st.mtimeMs };
        } catch { /* skip */ }
      }
      if (newest) out.push(...await readSkillsDir(join(cache, market, plugin, newest.v, 'skills'), 'plugin', `${plugin}:`));
    }
  }
  return out;
}

export async function listSkills(project) {
  const lists = [];
  const local = project ? await findSkillsDir(project) : null;
  if (local) lists.push(await readSkillsDir(local, 'project'));
  lists.push(await readSkillsDir(join(homedir(), '.claude', 'skills'), 'user'));
  lists.push(await pluginSkills());
  const seen = new Set();
  return lists.flat().filter((s) => !OWN.has(s.name) && !seen.has(s.name) && seen.add(s.name));
}
