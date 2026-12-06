// Projects the office knows about: git worktrees, a shallow folder map and which files
// agents touched recently. Everything here is read-only on the project.

import { execFile } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const IGNORE = new Set(['node_modules', '.git', 'dist', 'build', 'out', '.venv', 'venv', '__pycache__', '.next', '.nuxt', 'target',
  '.dart_tool', '.gradle', '.idea', '.vscode', 'coverage', '.cache', '.turbo', 'Pods', '.claude']);
const MAX_TOUCHES = 300;
const RESCAN_MS = 15_000;
const WIN = process.platform === 'win32';

/**
 * The real path, following symlinks and junctions, so a folder reached through a link
 * (macOS /var -> /private/var, a Windows junction or subst drive) matches what git reports.
 * For a path that doesn't exist yet, its nearest existing parent is resolved.
 */
const realCache = new Map();
function real(p) {
  const abs = resolve(p);
  const hit = realCache.get(abs);
  if (hit) return hit;
  let head = abs;
  const tail = [];
  let out = abs;
  for (;;) {
    try { out = join(realpathSync.native(head), ...tail.reverse()); break; } catch { /* go up */ }
    const up = dirname(head);
    if (up === head) break;
    tail.push(basename(head));
    head = up;
  }
  if (realCache.size > 2000) realCache.clear();
  realCache.set(abs, out);
  return out;
}

const norm = (p) => {
  const r = real(p);
  return WIN ? r.toLowerCase() : r;
};
const inside = (child, parent) => {
  const c = norm(child);
  const p = norm(parent);
  return c === p || c.startsWith(p.endsWith(sep) ? p : p + sep);
};

function git(args, cwd) {
  return new Promise((ok) => {
    // Read-only commands, and no fsmonitor: a repository's own config must not run a program here.
    execFile('git', ['-c', 'core.fsmonitor=false', ...args], { cwd, timeout: 4000, windowsHide: true, maxBuffer: 1024 * 1024 }, (err, stdout) => ok(err ? null : stdout.trim()));
  });
}

async function repoRoots(dir) {
  const top = await git(['rev-parse', '--show-toplevel'], dir);
  if (!top) return { root: resolve(dir), isGit: false };
  const common = await git(['rev-parse', '--path-format=absolute', '--git-common-dir'], dir);
  const main = common && basename(common) === '.git' ? dirname(common) : top;
  return { root: resolve(main), isGit: true };
}

async function worktrees(root) {
  const out = await git(['worktree', 'list', '--porcelain'], root);
  if (!out) return [{ path: root, branch: null, main: true }];
  const list = [];
  let cur = null;
  for (const line of out.split(/\r?\n/)) {
    if (line.startsWith('worktree ')) { cur = { path: resolve(line.slice(9)), branch: null, head: null, main: list.length === 0 }; list.push(cur); }
    else if (cur && line.startsWith('branch ')) cur.branch = line.slice(7).replace(/^refs\/heads\//, '');
    else if (cur && line.startsWith('HEAD ')) cur.head = line.slice(5, 12);
    else if (cur && line === 'detached') cur.branch = `(${cur.head || 'detached'})`;
  }
  return list;
}

/** Files under a folder, up to three levels deep and at most 2000, so a huge tree stays cheap. */
async function countFiles(dir, depth = 0, budget = { left: 2000 }) {
  if (depth > 3 || budget.left <= 0) return 0;
  let n = 0;
  let entries = [];
  try { entries = await readdir(dir, { withFileTypes: true }); } catch { return 0; }
  for (const e of entries) {
    if (budget.left-- <= 0) break;
    if (IGNORE.has(e.name)) continue;
    if (e.isDirectory()) n += await countFiles(join(dir, e.name), depth + 1, budget);
    else n++;
  }
  return n;
}

async function folderMap(root) {
  let entries = [];
  try { entries = await readdir(root, { withFileTypes: true }); } catch { return []; }
  const out = [];
  for (const e of entries.slice(0, 200)) {
    if (IGNORE.has(e.name) || (e.name.startsWith('.') && e.isDirectory())) continue;
    if (e.isDirectory()) {
      const children = [];
      try {
        for (const c of (await readdir(join(root, e.name), { withFileTypes: true })).slice(0, 400)) {
          if (!IGNORE.has(c.name) && c.isDirectory()) children.push(c.name + '/');
        }
      } catch { /* unreadable */ }
      out.push({ name: e.name, dir: true, files: await countFiles(join(root, e.name)), children: children.slice(0, 24) });
    } else {
      out.push({ name: e.name, dir: false });
    }
  }
  return out.sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name));
}

export class ProjectTracker {
  constructor(onChange) {
    this.projects = new Map();
    this.onChange = onChange;
    this.pending = new Map();
  }

  /** Registers the project a working folder belongs to. Cheap to call on every event. */
  async add(dir) {
    if (!dir) return null;
    const known = this.find(dir);
    if (known) {
      if (Date.now() - known.scannedAt > RESCAN_MS) this.rescan(known.root);
      return known;
    }
    const key = norm(dir);
    if (this.pending.has(key)) return this.pending.get(key);
    const p = (async () => {
      const { root, isGit } = await repoRoots(dir);
      let proj = this.projects.get(norm(root));
      if (!proj) {
        proj = { root, name: basename(root), isGit, worktrees: [{ path: root, branch: null, main: true }], folders: [], touches: [], heat: {}, scannedAt: 0 };
        this.projects.set(norm(root), proj);
      }
      await this.rescan(root);
      return proj;
    })().finally(() => this.pending.delete(key));
    this.pending.set(key, p);
    return p;
  }

  async rescan(root) {
    const proj = this.projects.get(norm(root));
    if (!proj) return;
    proj.scannedAt = Date.now();
    if (proj.isGit) proj.worktrees = await worktrees(proj.root);
    proj.folders = await folderMap(proj.root);
    this.onChange?.(proj);
  }

  find(dir) {
    for (const p of this.projects.values()) {
      if (p.worktrees.some((w) => inside(dir, w.path)) || inside(dir, p.root)) return p;
    }
    return null;
  }

  /** Which worktree of which project a folder sits in. */
  locate(dir) {
    const proj = this.find(dir);
    if (!proj) return null;
    const wt = [...proj.worktrees].sort((a, b) => b.path.length - a.path.length).find((w) => inside(dir, w.path)) || proj.worktrees[0];
    return { proj, wt };
  }

  /** Records that an agent read or changed a file. Returns the touch, or null. */
  touch(cwd, filePath, agentId, act) {
    if (!filePath || !cwd) return null;
    const abs = isAbsolute(filePath) ? resolve(filePath) : resolve(cwd, filePath);
    const loc = this.locate(abs) || this.locate(cwd);
    if (!loc) return null;
    const rel = relative(real(loc.wt.path), real(abs)).split(sep).join('/');
    if (rel.startsWith('..')) return null;
    const top = rel.includes('/') ? rel.split('/')[0] + '/' : rel;
    const t = { file: rel, top, worktree: loc.wt.path, branch: loc.wt.branch, agentId, act, ts: Date.now() };
    loc.proj.touches.push(t);
    if (loc.proj.touches.length > MAX_TOUCHES) loc.proj.touches.splice(0, loc.proj.touches.length - MAX_TOUCHES);
    loc.proj.heat[top] = (loc.proj.heat[top] || 0) + (act === 'coding' ? 3 : 1);
    return { project: loc.proj.root, ...t };
  }

  list() {
    return [...this.projects.values()].map((p) => ({
      root: p.root, name: p.name, isGit: p.isGit, worktrees: p.worktrees, folders: p.folders,
      touches: p.touches.slice(-80), heat: p.heat,
    }));
  }
}

export { inside, norm };
