// Tails Claude Code transcript files (JSONL) and pulls out model + token usage.
// Main transcript:     <transcript_path>
// Subagent transcripts: <dir of transcript>/<session_id>/subagents/agent-<id>.jsonl

import { open, readdir, stat } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { usageFromApi } from '../web/js/core/models.js';
import { chatFromTranscript } from '../web/js/core/chat.js';

const MAX_CHUNK = 8 * 1024 * 1024;

class FileTail {
  constructor(path) {
    this.path = path;
    this.offset = 0;
    this.partial = '';
    this.seen = new Set();
  }

  async readNew() {
    let st;
    try { st = await stat(this.path); } catch { return []; }
    if (st.size < this.offset) { this.offset = 0; this.partial = ''; }
    if (st.size === this.offset) return [];
    const len = Math.min(st.size - this.offset, MAX_CHUNK);
    const fh = await open(this.path, 'r');
    try {
      const buf = Buffer.alloc(len);
      await fh.read(buf, 0, len, this.offset);
      this.offset += len;
      const text = this.partial + buf.toString('utf8');
      const lines = text.split('\n');
      this.partial = lines.pop() || '';
      const out = [];
      for (const line of lines) {
        if (!line.trim()) continue;
        try { out.push(JSON.parse(line)); } catch { /* half-written line */ }
      }
      return out;
    } finally {
      await fh.close();
    }
  }

  // Claude Code writes one line per content block, each repeating the same usage.
  // Count each API message once.
  extractUsage(obj) {
    if (obj?.type !== 'assistant' || !obj.message?.usage) return null;
    const key = obj.message.id || obj.requestId || obj.uuid;
    if (key) {
      if (this.seen.has(key)) return null;
      this.seen.add(key);
      if (this.seen.size > 20000) this.seen = new Set([...this.seen].slice(-10000));
    }
    return { model: obj.message.model, usage: usageFromApi(obj.message.usage), sidechainAgentId: obj.isSidechain ? obj.agentId : null };
  }
}

export class TranscriptWatcher {
  /**
   * @param onUsage (target: {sessionId, agentId|null, fileAgentId|null}, {model, usage}) => void
   * @param onChat  (sessionId, { role, text, key }) => void, for the main conversation's text
   */
  constructor(onUsage, onChat = null) {
    this.onUsage = onUsage;
    this.onChat = onChat;
    this.tails = new Map();
    this.sessions = new Map();
    this.timers = new Map();
  }

  track(sessionId, transcriptPath) {
    if (!sessionId || !transcriptPath) return;
    this.sessions.set(sessionId, transcriptPath);
    if (this.timers.has(sessionId)) return;
    this.timers.set(sessionId, setTimeout(() => {
      this.timers.delete(sessionId);
      this.scan(sessionId).catch(() => {});
    }, 400));
  }

  forget(sessionId) {
    const p = this.sessions.get(sessionId);
    this.sessions.delete(sessionId);
    if (!p) return;
    for (const key of [...this.tails.keys()]) {
      if (key === p || key.startsWith(join(dirname(p), sessionId))) this.tails.delete(key);
    }
  }

  tail(path) {
    let t = this.tails.get(path);
    if (!t) { t = new FileTail(path); this.tails.set(path, t); }
    return t;
  }

  async scan(sessionId) {
    const mainPath = this.sessions.get(sessionId);
    if (!mainPath) return;
    const main = this.tail(mainPath);
    for (const obj of await main.readNew()) {
      const u = main.extractUsage(obj);
      if (u) this.onUsage({ sessionId, agentId: u.sidechainAgentId, fileAgentId: null }, u);
      const c = this.onChat && chatFromTranscript(obj);
      if (c) this.onChat(sessionId, c);
    }
    const subDir = join(dirname(mainPath), basename(mainPath, '.jsonl'), 'subagents');
    let files = [];
    try { files = await readdir(subDir); } catch { return; }
    for (const f of files) {
      if (!f.endsWith('.jsonl')) continue;
      const fileAgentId = f.replace(/^agent-/, '').replace(/\.jsonl$/, '');
      const t = this.tail(join(subDir, f));
      for (const obj of await t.readNew()) {
        const u = t.extractUsage(obj);
        if (u) this.onUsage({ sessionId, agentId: obj.agentId || null, fileAgentId }, u);
      }
    }
  }
}
