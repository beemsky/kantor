// Agent management: list a project's subagents, draft a new one from a description (and
// the skills it should use), save it, and install a ready-made team (the built-in one or
// any folder with .claude/agents, such as a team kit) without overwriting anything.

import { copyFile, mkdir, readFile, readdir, writeFile, access, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { PROMPTS, TEAM_TEMPLATE } from './paths.mjs';
import { asList, parseFrontmatter } from './roster.mjs';
import { listSkills } from './skills.mjs';
import { runJson } from './claude.mjs';

const MODELS = ['inherit', 'sonnet', 'opus', 'haiku', 'fable'];
const COLORS = ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'cyan'];
const NAME_RE = /^[a-z][a-z0-9-]{2,39}$/;
const TOOL_RE = /^[A-Za-z_][\w:*().\- ]{0,60}$/;
const SKILL_RE = /^[\w.-]{1,60}(:[\w.-]{1,60})?$/;

const exists = (p) => access(p).then(() => true, () => false);

async function readDir(dir, scope) {
  let files = [];
  try { files = await readdir(dir); } catch { return []; }
  const out = [];
  for (const f of files.filter((x) => x.endsWith('.md'))) {
    try {
      const fm = parseFrontmatter(await readFile(join(dir, f), 'utf8'));
      if (!fm.name && !fm.description) continue;
      out.push({
        name: fm.name || f.replace(/\.md$/, ''),
        description: fm.description || '',
        model: fm.model || 'inherit',
        tools: fm.tools || null,
        color: fm.color || null,
        isolation: fm.isolation || null,
        skills: asList(fm.skills),
        scope,
        file: join(dir, f),
      });
    } catch { /* skip */ }
  }
  return out;
}

export async function listDefinitions(project) {
  const lists = [];
  if (project) lists.push(await readDir(join(resolve(project), '.claude', 'agents'), 'project'));
  lists.push(await readDir(join(homedir(), '.claude', 'agents'), 'user'));
  return lists.flat();
}

// ---------- installing a team ----------

/** Finds the agent folder inside `path`: path/.claude/agents, a nested kit, or path itself. */
async function findAgentsIn(path, depth = 0) {
  const root = resolve(path);
  if (!(await stat(root).then((s) => s.isDirectory(), () => false))) return null;
  const direct = join(root, '.claude', 'agents');
  if ((await readDir(direct, 'x')).length) return direct;
  if (depth === 0 && (await readDir(root, 'x')).length) return root;
  if (depth >= 2) return null;
  let names = [];
  try { names = await readdir(root, { withFileTypes: true }); } catch { return null; }
  for (const d of names) {
    if (!d.isDirectory() || ['node_modules', '.git', 'worktrees'].includes(d.name) || (d.name.startsWith('.') && d.name !== '.claude')) continue;
    const hit = await findAgentsIn(join(root, d.name), depth + 1);
    if (hit) return hit;
  }
  return null;
}

/** What a source would install. source: 'builtin' or a folder path. */
export async function previewTeam({ source, project }) {
  const dir = source === 'builtin' ? TEAM_TEMPLATE : await findAgentsIn(String(source || ''));
  if (!dir) throw new Error('Tidak ada definisi agent (.claude/agents/*.md) di folder itu.');
  const agents = await readDir(dir, source === 'builtin' ? 'template' : 'import');
  const target = project ? join(resolve(project), '.claude', 'agents') : null;
  const skills = project ? new Set((await listSkills(project)).map((s) => s.name)) : null;
  for (const a of agents) {
    a.exists = target ? await exists(join(target, basename(a.file))) : false;
    a.missingSkills = skills ? a.skills.filter((s) => !skills.has(s)) : [];
  }
  return { dir, agents };
}

export async function installTeam({ source, project, names = null, overwrite = false }) {
  if (!project) throw new Error('Pilih project dulu.');
  const { dir, agents } = await previewTeam({ source, project });
  const target = join(resolve(project), '.claude', 'agents');
  await mkdir(target, { recursive: true });
  const installed = [];
  const skipped = [];
  for (const a of agents) {
    if (names && !names.includes(a.name)) continue;
    if (a.exists && !overwrite) { skipped.push(a.name); continue; }
    await copyFile(a.file, join(target, basename(a.file)));
    installed.push(a.name);
  }
  const missingSkills = [...new Set(agents.filter((a) => installed.includes(a.name)).flatMap((a) => a.missingSkills))];
  return { from: dir, to: target, installed, skipped, missingSkills };
}

// ---------- drafting a new agent ----------

const list = (v) => {
  if (!v) return null;
  const arr = (Array.isArray(v) ? v : String(v).split(',')).map((s) => String(s).trim()).filter((s) => TOOL_RE.test(s));
  return arr.length ? arr : null;
};

/** Normalises a drafted agent and renders it as a Markdown file. */
export function renderAgent(a, { allowedSkills = null } = {}) {
  const name = String(a.name || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  if (!NAME_RE.test(name)) throw new Error('Nama agent harus huruf kecil, angka atau tanda hubung (3 sampai 40 karakter).');
  let skills = asList(a.skills).filter((s) => SKILL_RE.test(s));
  if (allowedSkills) skills = skills.filter((s) => allowedSkills.has(s));
  const clean = {
    name,
    description: String(a.description || '').replace(/\s+/g, ' ').trim().slice(0, 600),
    model: MODELS.includes(a.model) ? a.model : 'inherit',
    color: COLORS.includes(a.color) ? a.color : null,
    tools: list(a.tools),
    disallowedTools: list(a.disallowedTools),
    isolation: a.isolation === 'worktree' ? 'worktree' : null,
    skills: [...new Set(skills)],
    body: String(a.body || a.prompt || '').trim(),
  };
  if (!clean.description) throw new Error('Deskripsi agent kosong.');
  if (!clean.body) throw new Error('Instruksi (system prompt) agent kosong.');
  const q = (s) => (/[:#\-[\]{}&*!|>'"%@`]/.test(s) || /^\s|\s$/.test(s) ? JSON.stringify(s) : s);
  const fm = ['---', `name: ${clean.name}`, `description: ${q(clean.description)}`];
  if (clean.tools) fm.push(`tools: ${clean.tools.join(', ')}`);
  if (clean.disallowedTools) fm.push(`disallowedTools: ${clean.disallowedTools.join(', ')}`);
  fm.push(`model: ${clean.model}`);
  if (clean.color) fm.push(`color: ${clean.color}`);
  if (clean.isolation) fm.push(`isolation: ${clean.isolation}`);
  if (clean.skills.length) fm.push('skills:', ...clean.skills.map((s) => `  - ${s}`));
  fm.push('---', '', clean.body, '');
  return { agent: clean, markdown: fm.join('\n') };
}

export async function draftAgent({ description = '', project, existing = [], skills: wanted = [] }) {
  const want = asList(wanted).filter((s) => SKILL_RE.test(s));
  if (description.trim().length < 8 && !want.length) throw new Error('Ceritakan agent-nya sedikit lebih panjang, atau pilih skill yang harus dipakainya.');
  const guide = await readFile(join(PROMPTS, 'agent.md'), 'utf8');
  const available = await listSkills(project);
  const team = existing.map((d) => `- ${d.name} (${d.model}${d.color ? ', ' + d.color : ''}${d.skills?.length ? ', skills: ' + d.skills.join(' ') : ''}): ${d.description.slice(0, 120)}`).join('\n') || '(no agents yet)';
  const skillList = available.slice(0, 80).map((s) => `- ${s.name}: ${s.description}`).join('\n') || '(none installed)';
  const prompt = `${guide}

## The team so far
${team}

## Skills installed for this project
${skillList}

## What the user wants
${description.trim() || '(no description: build the agent around the skills below)'}
${want.length ? `\nThe agent must use these skills: ${want.join(', ')}. Base its job and instructions on what they do.` : ''}

Answer with only a JSON object, no prose before or after:
{"name": "...", "description": "...", "model": "...", "color": "...", "tools": [..] or null, "disallowedTools": [..] or null, "isolation": "worktree" or null, "skills": [..] or null, "body": "the system prompt in Markdown"}`;
  const { data } = await runJson(prompt, { cwd: project || undefined, label: 'HRD' });
  data.skills = [...new Set([...want, ...asList(data.skills)])];
  const allowed = new Set([...available.map((s) => s.name), ...want]);
  return { ...renderAgent(data, { allowedSkills: allowed }), skills: available };
}

export async function saveAgent({ project, scope = 'project', markdown, overwrite = false }) {
  const fm = parseFrontmatter(String(markdown || ''));
  if (!fm.name || !NAME_RE.test(fm.name)) throw new Error('Frontmatter harus punya name yang valid.');
  if (!fm.description) throw new Error('Frontmatter harus punya description.');
  const dir = scope === 'user' ? join(homedir(), '.claude', 'agents') : join(resolve(project || '.'), '.claude', 'agents');
  if (scope !== 'user' && !project) throw new Error('Pilih project dulu.');
  const file = join(dir, `${fm.name}.md`);
  if (await exists(file) && !overwrite) {
    const err = new Error(`Agent ${fm.name} sudah ada di ${file}.`);
    err.status = 409;
    throw err;
  }
  await mkdir(dir, { recursive: true });
  await writeFile(file, markdown.endsWith('\n') ? markdown : markdown + '\n');
  return { file, name: fm.name };
}
