// Checks that keep the bridge a local tool. Pure functions, tested in test/guard.test.mjs.

import { homedir } from 'node:os';
import { extname, resolve, sep } from 'node:path';

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

export function isLoopback(host) {
  return LOOPBACK.has(String(host || '').toLowerCase());
}

/**
 * Host header values the bridge answers to. A page on another name that resolves to
 * 127.0.0.1 (DNS rebinding) is refused before it can read the token or call the API.
 */
export function allowedHosts(port, { host = '127.0.0.1', allowRemote = false } = {}) {
  const names = ['127.0.0.1', 'localhost', '[::1]'];
  if (allowRemote && !isLoopback(host) && host !== '0.0.0.0' && host !== '::') names.push(host.includes(':') ? `[${host}]` : host);
  return new Set(names.map((n) => `${n}:${port}`.toLowerCase()));
}

export function hostAllowed(hostHeader, allowed, { allowRemote = false, bindAll = false } = {}) {
  const h = String(hostHeader || '').toLowerCase();
  if (allowed.has(h)) return true;
  // Bound to every interface with --allow-remote: the user chose to be reachable by any name.
  return allowRemote && bindAll && /^[\w.\-[\]:]+$/.test(h);
}

/** A browser Origin header, when present, must be the office page itself. */
export function originAllowed(origin, allowed) {
  if (!origin) return true;
  const m = /^http:\/\/([^/]+)$/i.exec(String(origin));
  return Boolean(m) && allowed.has(m[1].toLowerCase());
}

/** Values passed to `claude --model` and `--resume`. */
export const MODEL_RE = /^[\w.\-[\]]{1,64}$/;
export const RESUME_RE = /^[0-9a-f-]{8,64}$/i;

/** Ids from hook payloads: plain names only, nothing that could reach Object.prototype. */
const ID_RE = /^[\w.:@\-]{1,200}$/;
const RESERVED = new Set(['__proto__', 'prototype', 'constructor']);
export function safeId(id) {
  if (id === undefined || id === null || id === '') return true;
  const s = String(id);
  return ID_RE.test(s) && !RESERVED.has(s) && !s.split(':').some((part) => RESERVED.has(part));
}

/**
 * Transcripts are read only from Claude Code's own folder (~/.claude, or CLAUDE_CONFIG_DIR)
 * and only as .jsonl files, whatever a hook payload claims.
 */
export function transcriptAllowed(path, { home = homedir(), configDir = process.env.CLAUDE_CONFIG_DIR } = {}) {
  if (typeof path !== 'string' || !path || extname(path).toLowerCase() !== '.jsonl') return false;
  const p = resolve(path);
  const roots = [resolve(home, '.claude'), configDir && resolve(configDir)].filter(Boolean);
  const norm = (x) => (process.platform === 'win32' ? x.toLowerCase() : x);
  return roots.some((r) => norm(p).startsWith(norm(r.endsWith(sep) ? r : r + sep)));
}

/**
 * On Windows `claude` is usually claude.cmd, which needs cmd.exe, and cmd.exe joins the
 * arguments into one command line. Quote what needs quoting and refuse anything cmd.exe
 * would treat as syntax, so an argument can never become a second command.
 */
export function winShellArg(arg) {
  const s = String(arg);
  if (/[\r\n"&|<>^%!`]/.test(s)) throw new Error(`refusing to pass ${JSON.stringify(s)} through the Windows shell`);
  return /[\s()]/.test(s) || s === '' ? `"${s}"` : s;
}
