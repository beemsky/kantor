// Runs the user's own Claude Code CLI in print mode (`claude -p`). Used to draft agents and
// themes from a description and to start sessions from the office. The prompt goes in on
// stdin, so no prompt text ever passes through a shell.

import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { ROOT, env } from './paths.mjs';
import { winShellArg } from './guard.mjs';

// Sessions the office starts load this plugin, so their agents show up in the office too.
const PLUGIN_ARGS = env('NO_PLUGIN_DIR') ? [] : ['--plugin-dir', ROOT];

const WIN = process.platform === 'win32';

/** KANTOR_CLAUDE overrides the command; a path ending in .js/.mjs runs with Node (tests use this). */
function command() {
  return env('CLAUDE') || 'claude';
}

export function spawnClaude(args, { cwd, input = '', env = {} } = {}) {
  const cmd = command();
  const script = /\.(m?js)$/i.test(cmd);
  // claude.cmd from npm needs cmd.exe on Windows, which re-parses the arguments as one
  // command line: each one is quoted or refused (see winShellArg) before it gets there.
  const shell = !script && WIN;
  const child = spawn(script ? process.execPath : (shell ? winShellArg(cmd) : cmd), script ? [cmd, ...args] : (shell ? args.map(winShellArg) : args), {
    cwd,
    env: { ...process.env, ...env },
    shell,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  child.stdin.on('error', () => {});
  child.stdin.end(input);
  return child;
}

/** Pulls the first JSON object out of a model reply (with or without ``` fences). */
export function extractJson(text) {
  if (!text) return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(body.slice(start, end + 1)); } catch { return null; }
}

/**
 * One-shot run that must answer with a JSON object. Read-only: tools that would need
 * approval are refused (dontAsk). Resolves { data, raw, cost }.
 */
export function runJson(prompt, { cwd, label, timeoutMs = 240_000, model } = {}) {
  return new Promise((resolveRun, reject) => {
    const args = ['-p', '--output-format', 'json', '--permission-mode', 'dontAsk', '--max-turns', '8', ...PLUGIN_ARGS];
    if (model) args.push('--model', model);
    let child;
    try {
      child = spawnClaude(args, { cwd, input: prompt, env: label ? { KANTOR_SESSION_LABEL: label } : {} });
    } catch (err) {
      reject(new Error(`Claude Code tidak bisa dijalankan: ${err.message}`));
      return;
    }
    let out = '';
    let errOut = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('Claude Code tidak menjawab dalam batas waktu')); }, timeoutMs);
    child.stdout.on('data', (c) => { out += c; });
    child.stderr.on('data', (c) => { errOut += c; });
    child.on('error', (err) => { clearTimeout(timer); reject(new Error(err.code === 'ENOENT' ? 'Perintah `claude` tidak ditemukan. Pastikan Claude Code terpasang dan ada di PATH.' : err.message)); });
    child.on('close', (code) => {
      clearTimeout(timer);
      let envelope = null;
      try { envelope = JSON.parse(out.trim().split('\n').pop()); } catch { /* not json */ }
      const text = envelope?.result ?? out;
      const data = envelope?.structured_output || extractJson(text);
      if (data) resolveRun({ data, raw: text, cost: envelope?.total_cost_usd ?? null });
      else reject(new Error(code ? `Claude Code keluar dengan kode ${code}: ${(errOut || text).slice(0, 400)}` : `Jawaban bukan JSON: ${String(text).slice(0, 300)}`));
    });
  });
}

/**
 * Sessions started from the office. Each streams its events (stream-json) to onEvent.
 * The run's hooks still fire, so its characters appear in the office like any session.
 */
export class Runs {
  constructor(onEvent) {
    this.runs = new Map();
    this.onEvent = onEvent;
  }

  start({ cwd, prompt, mode = 'acceptEdits', model, resume }) {
    const id = randomBytes(4).toString('hex');
    const args = ['-p', '--output-format', 'stream-json', '--verbose', '--permission-mode', mode, '--permission-prompts', 'none', ...PLUGIN_ARGS];
    if (model) args.push('--model', model);
    if (resume) args.push('--resume', resume);
    const child = spawnClaude(args, { cwd, input: prompt });
    const run = { id, cwd, prompt: prompt.slice(0, 200), mode, status: 'running', sessionId: null, startedAt: Date.now(), result: null, cost: null };
    this.runs.set(id, { ...run, child, fullPrompt: prompt });
    const emit = (patch) => {
      const r = this.runs.get(id);
      if (!r) return;
      Object.assign(r, patch);
      const { child: _c, fullPrompt: _f, ...pub } = r;
      this.onEvent({ type: 'run', run: pub });
    };
    let buf = '';
    child.stdout.on('data', (chunk) => {
      buf += chunk;
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const line of lines) {
        let m;
        try { m = JSON.parse(line); } catch { continue; }
        if (m.type === 'system' && m.subtype === 'init') {
          emit({ sessionId: m.session_id, model: m.model });
          this.onEvent({ type: 'run-prompt', id, sessionId: m.session_id, text: this.runs.get(id)?.fullPrompt || prompt });
        }
        else if (m.type === 'assistant' && !m.parent_tool_use_id) {
          const text = (m.message?.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
          if (text) this.onEvent({ type: 'run-text', id, sessionId: m.session_id, text });
        } else if (m.type === 'result') {
          emit({ status: m.is_error ? 'error' : 'done', result: String(m.result || '').slice(0, 600), cost: m.total_cost_usd ?? null, denials: (m.permission_denials || []).length });
        }
      }
    });
    let errOut = '';
    child.stderr.on('data', (c) => { errOut += c; });
    child.on('error', (err) => emit({ status: 'error', result: err.code === 'ENOENT' ? 'Perintah `claude` tidak ditemukan di PATH.' : err.message }));
    child.on('close', (code) => {
      const r = this.runs.get(id);
      if (r && r.status === 'running') emit({ status: code ? 'error' : 'done', result: r.result || errOut.slice(0, 400) || null });
    });
    const { child: _c, fullPrompt: _f, ...pub } = this.runs.get(id);
    this.onEvent({ type: 'run', run: pub });
    return pub;
  }

  stop(id) {
    const r = this.runs.get(id);
    if (!r || r.status !== 'running') return false;
    r.child.kill('SIGINT');
    setTimeout(() => { if (r.status === 'running') r.child.kill(); }, 4000).unref?.();
    return true;
  }

  list() {
    return [...this.runs.values()].map(({ child: _c, fullPrompt: _f, ...r }) => r).slice(-20);
  }
}
