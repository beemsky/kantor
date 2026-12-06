// The conversation of each session: your prompts, the orchestrator's replies and the
// subagents' reports. Shared by the bridge (live) and the browser demo.

const MAX_PER_SESSION = 200;
const MAX_TEXT = 12_000;

const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/** A chat entry from a hook payload, or null. */
export function chatFromHook(p) {
  const ev = p?.hook_event_name;
  if (ev === 'UserPromptSubmit' && p.prompt) return { role: 'user', text: p.prompt };
  if (ev === 'Stop' && p.last_assistant_message) return { role: 'assistant', text: p.last_assistant_message };
  if (ev === 'SubagentStop' && p.last_assistant_message) {
    return { role: 'agent', agentId: p.agent_id || null, agentType: p.agent_type || null, text: p.last_assistant_message };
  }
  return null;
}

/** Chat text from one transcript line of the main conversation, or null. */
export function chatFromTranscript(obj) {
  if (!obj || obj.isSidechain || obj.isMeta) return null;
  const content = obj.message?.content;
  if (obj.type === 'user' && typeof content === 'string') {
    const text = content.trim();
    if (!text || text.startsWith('<')) return null;
    return { role: 'user', text, key: obj.uuid };
  }
  if (obj.type === 'assistant' && Array.isArray(content)) {
    const text = content.filter((b) => b?.type === 'text').map((b) => b.text).join('\n').trim();
    if (!text) return null;
    return { role: 'assistant', text, key: obj.uuid };
  }
  return null;
}

export class ChatStore {
  constructor() {
    this.sessions = new Map();
    this.seq = 0;
  }

  /** Adds an entry unless the same text from the same role arrived moments ago. Returns it, or null. */
  add(sessionId, entry, now = Date.now()) {
    if (!sessionId || !entry?.text) return null;
    const list = this.sessions.get(sessionId) || [];
    const text = String(entry.text).slice(0, MAX_TEXT);
    const n = norm(text);
    if (entry.key && list.some((e) => e.key === entry.key)) return null;
    if (list.slice(-8).some((e) => e.role === entry.role && norm(e.text) === n)) return null;
    const e = { ...entry, text, sessionId, ts: entry.ts || now, seq: ++this.seq };
    list.push(e);
    if (list.length > MAX_PER_SESSION) list.splice(0, list.length - MAX_PER_SESSION);
    this.sessions.set(sessionId, list);
    return e;
  }

  list(sessionId, n = 60) {
    return (this.sessions.get(sessionId) || []).slice(-n);
  }

  snapshot(n = 40) {
    return Object.fromEntries([...this.sessions.entries()].map(([sid, list]) => [sid, list.slice(-n)]));
  }

  drop(sessionId) {
    this.sessions.delete(sessionId);
  }
}
