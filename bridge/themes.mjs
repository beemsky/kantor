// Themes: the built-in ones shipped in themes/, plus the ones the user made, kept in
// ~/.kantor/themes. A user theme with the same id as a built-in one wins.

import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BUILTIN_THEMES, DATA_DIR, PROMPTS, ROOT, USER_THEMES } from './paths.mjs';
import { checkTheme } from '../web/js/core/theme-check.js';
import { runJson } from './claude.mjs';

const ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

async function readThemeDir(dir, source) {
  const out = [];
  let names = [];
  try { names = await readdir(dir); } catch { return out; }
  for (const id of names) {
    if (!ID_RE.test(id)) continue;
    try {
      const t = JSON.parse(await readFile(join(dir, id, 'theme.json'), 'utf8'));
      out.push({ id, name: t.name || id, description: t.description || '', source });
    } catch { /* not a theme */ }
  }
  return out;
}

const ORDER = ['office', 'station', 'kurir', 'markas'];

export async function listThemes() {
  const builtin = await readThemeDir(BUILTIN_THEMES, 'builtin');
  const user = await readThemeDir(USER_THEMES, 'user');
  const map = new Map(builtin.map((t) => [t.id, t]));
  for (const t of user) map.set(t.id, t);
  return [...map.values()].sort((a, b) => {
    const ia = ORDER.indexOf(a.id);
    const ib = ORDER.indexOf(b.id);
    return (a.source === 'user') - (b.source === 'user') || (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.name.localeCompare(b.name);
  });
}

export async function getTheme(id) {
  if (!ID_RE.test(id)) return null;
  for (const dir of [USER_THEMES, BUILTIN_THEMES]) {
    try { return JSON.parse(await readFile(join(dir, id, 'theme.json'), 'utf8')); } catch { /* next */ }
  }
  return null;
}

const officeTheme = () => getTheme('office');

export async function draftTheme({ description }) {
  if (!description || description.trim().length < 6) throw new Error('Ceritakan temanya sedikit lebih panjang.');
  const [guide, spec, example] = await Promise.all([
    readFile(join(PROMPTS, 'theme.md'), 'utf8'),
    readFile(join(ROOT, 'docs', 'THEMES.md'), 'utf8').catch(() => ''),
    readFile(join(BUILTIN_THEMES, 'kurir', 'theme.json'), 'utf8'),
  ]);
  const fallback = await officeTheme();
  const base = `${guide}

## Full format reference
${spec}

## A complete working example (Gudang Kurir)
${example}

## The place the user wants
${description.trim()}

Design a new theme for that place. Answer with only the theme JSON object, no prose.`;
  let attempt = await runJson(base, { cwd: DATA_DIR, label: 'Desainer interior', timeoutMs: 420_000 });
  let check = checkTheme(attempt.data, fallback);
  if (!check.ok) {
    attempt = await runJson(`${base}

Your previous answer had these problems, fix them and answer with the whole corrected JSON:
- ${check.errors.join('\n- ')}

Previous answer:
${JSON.stringify(attempt.data)}`, { cwd: DATA_DIR, label: 'Desainer interior', timeoutMs: 420_000 });
    check = checkTheme(attempt.data, fallback);
  }
  if (!check.ok) throw new Error(`Tema belum bisa dipakai: ${check.errors.join('; ')}`);
  return { theme: check.theme, warnings: check.warnings };
}

function slug(s) {
  return String(s || 'tema').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'tema';
}

export async function saveTheme({ id, theme }) {
  const check = checkTheme(theme, await officeTheme());
  if (!check.ok) throw new Error(check.errors.join('; '));
  const existing = new Set((await listThemes()).map((t) => t.id));
  let finalId = id && ID_RE.test(id) ? id : slug(check.theme.name);
  if (!id) {
    let n = 2;
    const stem = finalId;
    while (existing.has(finalId)) finalId = `${stem}-${n++}`;
  }
  await mkdir(join(USER_THEMES, finalId), { recursive: true });
  await writeFile(join(USER_THEMES, finalId, 'theme.json'), JSON.stringify(check.theme, null, 1) + '\n');
  return { id: finalId, warnings: check.warnings };
}
