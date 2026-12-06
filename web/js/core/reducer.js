// Turns Claude Code hook payloads into agent state. Pure: no I/O, no timers.
// The Node bridge and the browser demo both run this same code.

import { classifyTool, DELEGATION_TOOLS, guessRole, trunc } from './activities.js';
import { emptyTokens } from './models.js';

export const DONE_TTL_MS = 90_000;
const LOG_MAX = 200;

// First line of a Markdown reply, as plain text, for a card or a bubble.
const plain = (s, n) => trunc(String(s || '').replace(/```[\s\S]*?```/g, ' ').replace(/[#*_`>|]+/g, '').replace(/\s+/g, ' '), n);

export function createStore() {
  // Keyed by ids from hook payloads: no prototype, so an id like __proto__ is just a key.
  return { agents: Object.create(null), roster: Object.create(null), log: [], seq: 0 };
}

export function mainIdFor(sessionId) {
  return 'main:' + (sessionId || 'local');
}

function rosterEntry(store, agentType) {
  return agentType ? store.roster[agentType] || null : null;
}

function ensureAgent(store, id, init, now, changed) {
  let a = store.agents[id];
  if (!a) {
    const r = rosterEntry(store, init.agentType);
    a = store.agents[id] = {
      id,
      kind: init.kind || 'subagent',
      name: init.name || init.agentType || 'subagent',
      agentType: init.agentType || null,
      role: init.kind === 'orchestrator' ? 'boss' : (r?.role || guessRole(init.agentType || '', r?.description || '')),
      color: r?.color || null,
      team: r?.team || null,
      parentId: init.parentId || null,
      sessionId: init.sessionId || null,
      cwd: init.cwd || null,
      model: init.model || (r?.model && r.model !== 'inherit' ? r.model : null),
      modelSource: init.model ? 'event' : (r?.model ? 'roster' : null),
      tokens: emptyTokens(),
      activity: 'arriving',
      detail: '',
      tool: null,
      target: null,
      mood: null,
      moodUntil: 0,
      status: 'active',
      toolCount: 0,
      errors: 0,
      startedAt: now,
      updatedAt: now,
      finishedAt: null,
    };
  } else if (init.agentType && !a.agentType) {
    // Async hooks can arrive out of order: a subagent's first tool call may come before the
    // event that names it. Take the name, colour, role and model now.
    const r = rosterEntry(store, init.agentType);
    a.agentType = init.agentType;
    if (a.name === 'subagent') a.name = init.agentType;
    a.role = r?.role || guessRole(init.agentType, r?.description || '');
    a.color = a.color || r?.color || null;
    a.team = a.team || r?.team || null;
    if (!a.model && r?.model && r.model !== 'inherit') { a.model = r.model; a.modelSource = 'roster'; }
  }
  changed.add(id);
  return a;
}

function setActivity(a, activity, detail, now) {
  a.activity = activity;
  a.detail = detail || '';
  a.updatedAt = now;
  if (activity !== 'done') { a.status = 'active'; a.finishedAt = null; }
}

// Log entries are structured ({ k, act?, detail? }); the UI turns them into words.
function pushLog(store, now, agent, msg) {
  const entry = { seq: ++store.seq, ts: now, agentId: agent?.id || null, name: agent?.name || '', ...msg };
  store.log.push(entry);
  if (store.log.length > LOG_MAX) store.log.splice(0, store.log.length - LOG_MAX);
  return entry;
}

/**
 * Applies one hook payload. Returns { changed: string[], logs: object[] }.
 */
export function applyHook(store, p, now = Date.now()) {
  const changed = new Set();
  const logs = [];
  if (!p || typeof p !== 'object') return { changed: [], logs };

  const ev = p.hook_event_name;
  const sid = p.session_id || 'local';
  const mid = mainIdFor(sid);
  const main = ensureAgent(store, mid, {
    kind: 'orchestrator', name: p.office_label || store.mainName || 'Orchestrator',
    sessionId: sid, cwd: p.cwd, model: p.model || null,
  }, now, changed);
  if (p.office_label) { main.name = String(p.office_label).slice(0, 40); main.helper = true; }
  if (p.model && main.modelSource !== 'transcript') { main.model = p.model; main.modelSource = 'event'; }

  const isSub = Boolean(p.agent_id);
  const actor = isSub
    ? ensureAgent(store, p.agent_id, { agentType: p.agent_type, parentId: mid, sessionId: sid, cwd: p.cwd }, now, changed)
    : main;
  if (p.cwd) actor.cwd = p.cwd;
  if (actor.activity === 'arriving' && ev !== 'SubagentStart') setActivity(actor, 'thinking', '', now);

  switch (ev) {
    case 'SessionStart':
      setActivity(main, 'idle', '', now);
      logs.push(pushLog(store, now, main, { k: p.source === 'resume' ? 'session_resume' : 'session_start' }));
      break;

    case 'UserPromptSubmit':
      setActivity(main, 'listening', trunc(p.prompt, 60), now);
      logs.push(pushLog(store, now, main, { k: 'prompt', detail: trunc(p.prompt, 70) }));
      break;

    case 'PreToolUse': {
      const { activity, detail } = classifyTool(p.tool_name, p.tool_input);
      setActivity(actor, activity, detail, now);
      actor.tool = p.tool_name || null;
      actor.toolCount++;
      if (DELEGATION_TOOLS.test(p.tool_name || '')) actor.target = null;
      logs.push(pushLog(store, now, actor, { k: 'tool', act: activity, detail: detail || p.tool_name || '' }));
      break;
    }

    case 'PostToolUse':
      setActivity(actor, 'thinking', '', now);
      if (DELEGATION_TOOLS.test(p.tool_name || '')) actor.target = null;
      break;

    case 'PostToolUseFailure':
      setActivity(actor, 'thinking', '', now);
      actor.errors++;
      actor.mood = 'error';
      actor.moodUntil = now + 5000;
      logs.push(pushLog(store, now, actor, { k: 'fail', detail: trunc(p.error || p.tool_name, 60) }));
      break;

    case 'SubagentStart': {
      const sub = ensureAgent(store, p.agent_id || `sub:${now}`, {
        agentType: p.agent_type, parentId: mid, sessionId: sid, cwd: p.cwd,
      }, now, changed);
      setActivity(sub, 'arriving', '', now);
      setActivity(main, 'delegating', sub.name, now);
      main.target = sub.id;
      logs.push(pushLog(store, now, main, { k: 'call', detail: sub.name }));
      break;
    }

    case 'SubagentStop': {
      const sub = store.agents[p.agent_id];
      if (sub) {
        setActivity(sub, 'done', plain(p.last_assistant_message, 60), now);
        sub.status = 'done';
        sub.finishedAt = now;
        changed.add(sub.id);
        if (main.target === sub.id) main.target = null;
        logs.push(pushLog(store, now, sub, { k: 'sub_done' }));
      }
      break;
    }

    case 'Notification': {
      const type = p.notification_type || '';
      const msg = String(p.message || '');
      if (type === 'permission_prompt' || /permission|izin/i.test(msg)) {
        setActivity(actor, 'waiting', trunc(msg, 40), now);
        logs.push(pushLog(store, now, actor, { k: 'wait', detail: trunc(msg, 60) }));
      } else if (type === 'idle_prompt') {
        setActivity(main, 'idle', '', now);
      }
      break;
    }

    case 'PermissionRequest':
      setActivity(actor, 'waiting', trunc(p.tool_name, 40), now);
      logs.push(pushLog(store, now, actor, { k: 'wait', detail: p.tool_name || '' }));
      break;

    case 'PreCompact':
      setActivity(actor, 'thinking', 'compact', now);
      logs.push(pushLog(store, now, actor, { k: 'compact' }));
      break;

    case 'Stop':
      setActivity(main, 'done', plain(p.last_assistant_message, 60), now);
      main.target = null;
      logs.push(pushLog(store, now, main, { k: 'stop' }));
      break;

    case 'SessionEnd':
      for (const a of Object.values(store.agents)) {
        if (a.sessionId === sid) { delete store.agents[a.id]; changed.add(a.id); }
      }
      logs.push(pushLog(store, now, null, { k: 'session_end' }));
      break;

    default:
      break;
  }

  return { changed: [...changed], logs };
}

/** Adds token usage (and optionally the model) to an agent. */
export function applyUsage(store, agentId, { model, usage } = {}, now = Date.now()) {
  const a = store.agents[agentId];
  if (!a) return false;
  if (model && model !== '<synthetic>') { a.model = model; a.modelSource = 'transcript'; }
  if (usage) {
    a.tokens.input += usage.input || 0;
    a.tokens.output += usage.output || 0;
    a.tokens.cacheRead += usage.cacheRead || 0;
    a.tokens.cacheWrite += usage.cacheWrite || 0;
  }
  a.updatedAt = now;
  return true;
}

/** Removes subagents that finished more than DONE_TTL_MS ago. Returns removed ids. */
export function pruneDone(store, now = Date.now(), ttl = DONE_TTL_MS) {
  const removed = [];
  for (const a of Object.values(store.agents)) {
    if (a.kind === 'subagent' && a.status === 'done' && a.finishedAt && now - a.finishedAt > ttl) {
      delete store.agents[a.id];
      removed.push(a.id);
    }
  }
  return removed;
}

export function setRoster(store, entries) {
  for (const e of entries) {
    if (!e?.name) continue;
    store.roster[e.name] = { ...e, role: e.role || guessRole(e.name, e.description) };
  }
  // Agents created before the roster arrived pick up its colour and model now.
  for (const a of Object.values(store.agents)) {
    const r = rosterEntry(store, a.agentType);
    if (!r) continue;
    a.color = a.color || r.color || null;
    a.team = a.team || r.team || null;
    if (a.kind !== 'orchestrator') a.role = r.role;
    if (!a.model && r.model && r.model !== 'inherit') { a.model = r.model; a.modelSource = 'roster'; }
  }
}
