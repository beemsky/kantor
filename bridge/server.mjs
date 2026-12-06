#!/usr/bin/env node
// Kantor bridge: receives Claude Code hook events, keeps agent state, streams it to
// the browser (Server-Sent Events), serves the office, and carries out the office's
// controls (start a session, send a prompt, hire an agent, make a theme). No dependencies.

import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { applyHook, applyUsage, createStore, mainIdFor, pruneDone, setRoster } from '../web/js/core/reducer.js';
import { activityForTool } from '../web/js/core/activities.js';
import { clearRosterCache, rosterFor } from './roster.mjs';
import { TranscriptWatcher } from './transcripts.mjs';
import { BUILTIN_THEMES, PORT, ROOT, ensureDataDir, env, readConfig, token, writeConfig } from './paths.mjs';
import { ProjectTracker } from './projects.mjs';
import { Runs } from './claude.mjs';
import { ChatStore, chatFromHook } from '../web/js/core/chat.js';
import { draftAgent, installTeam, listDefinitions, previewTeam, saveAgent } from './agents.mjs';
import { listSkills } from './skills.mjs';
import { draftTheme, getTheme, listThemes, saveTheme } from './themes.mjs';
import { allowedHosts, hostAllowed, isLoopback, MODEL_RE, originAllowed, RESUME_RE, safeId, transcriptAllowed } from './guard.mjs';

const MAX_BODY = 4 * 1024 * 1024;
const VERSION = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8')).version;
const WEB = join(ROOT, 'web');

function parseArgs(argv) {
  const o = { port: PORT, host: env('HOST') || '127.0.0.1', projects: [], name: null, idleExit: 0 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--port' || a === '-p') o.port = Number(argv[++i]);
    else if (a === '--host') o.host = argv[++i];
    else if (a === '--project') o.projects.push(argv[++i]);
    else if (a === '--name') o.name = argv[++i];
    else if (a === '--idle-exit') o.idleExit = Number(argv[++i]) || 0;
    else if (a === '--allow-remote') o.allowRemote = true;
    else if (a === '--help' || a === '-h') o.help = true;
  }
  return o;
}

const opts = parseArgs(process.argv.slice(2));
if (opts.help) {
  console.log(`kantor bridge

  --port <n>         port (default 7777, env KANTOR_PORT)
  --host <addr>      bind address (default 127.0.0.1)
  --project <dir>    add a project and load its .claude/agents (repeatable)
  --name <text>      display name for the orchestrator
  --idle-exit <sec>  stop after this long with no events and no open office
  --allow-remote     allow --host to be an address other than this computer (exposes the office and its token)`);
  process.exit(0);
}

// The office page carries a token that can start Claude sessions, so the bridge stays on
// this computer unless the user says otherwise in so many words.
if (!isLoopback(opts.host) && !opts.allowRemote) {
  console.error(`kantor: refusing to listen on ${opts.host}. The office page carries a token that can start Claude sessions;\n` +
    'anyone who can reach that address could use it. Add --allow-remote if you really want this.');
  process.exit(1);
}
const ALLOWED_HOSTS = allowedHosts(opts.port, opts);
const BIND_ALL = opts.host === '0.0.0.0' || opts.host === '::';
if (opts.allowRemote && !isLoopback(opts.host)) console.warn(`kantor: WARNING, reachable from other machines on ${opts.host}. Anyone there who opens the office gets its control token.`);

ensureDataDir();
const TOKEN = token();
const store = createStore();
if (opts.name) store.mainName = opts.name;
const clients = new Set();
const knownCwds = new Set();
const inbox = new Map();
const knownSessions = new Set();
const modSeen = new Map();
let lastActivity = Date.now();

function send(msg) {
  const line = `data: ${JSON.stringify(msg)}\n\n`;
  for (const res of clients) res.write(line);
}

const tracker = new ProjectTracker((proj) => {
  send({ type: 'projects', projects: tracker.list() });
  const tagged = Object.values(store.agents).filter((a) => tagAgent(a));
  if (tagged.length) send({ type: 'agents', agents: tagged });
});
const chat = new ChatStore();

/** Adds a chat entry for a session and streams it to the office. */
function addChat(sessionId, entry) {
  const e = chat.add(sessionId, entry);
  if (e) send({ type: 'chat', entry: e });
}

const runs = new Runs((msg) => {
  if (msg.type === 'run-text') { addChat(msg.sessionId, { role: 'assistant', text: msg.text }); return; }
  if (msg.type === 'run-prompt') { addChat(msg.sessionId, { role: 'user', text: msg.text, via: 'office' }); return; }
  send(msg);
});

/** Adds project / worktree / branch to an agent from its working folder. Returns true if it changed. */
function tagAgent(a) {
  if (!a?.cwd) return false;
  const loc = tracker.locate(a.cwd);
  if (!loc) return false;
  const before = `${a.project}|${a.worktree}|${a.branch}`;
  a.project = loc.proj.root;
  a.worktree = loc.wt.path;
  a.branch = loc.wt.branch;
  a.inWorktree = !loc.wt.main;
  return before !== `${a.project}|${a.worktree}|${a.branch}`;
}

function sessions() {
  return Object.values(store.agents).filter((a) => a.kind === 'orchestrator').map((a) => ({
    sessionId: a.sessionId, name: a.name, cwd: a.cwd, project: a.project, helper: Boolean(a.helper),
    modConnected: Date.now() - (modSeen.get(a.sessionId) || 0) < 10_000, pending: (inbox.get(a.sessionId) || []).length,
  }));
}

function snapshot() {
  return {
    type: 'snapshot', mode: 'live', agents: Object.values(store.agents), roster: Object.values(store.roster),
    log: store.log.slice(-60), projects: tracker.list(), runs: runs.list(), sessions: sessions(), chat: chat.snapshot(),
  };
}

function publish({ changed = [], logs = [] }) {
  const agents = [];
  const removed = [];
  for (const id of changed) (store.agents[id] ? agents.push(store.agents[id]) : removed.push(id));
  if (agents.length) send({ type: 'agents', agents });
  if (removed.length) send({ type: 'remove', ids: removed });
  if (logs.length) send({ type: 'log', entries: logs });
}

async function loadRoster(dir, force = false) {
  if (!dir || (knownCwds.has(dir) && !force)) return;
  knownCwds.add(dir);
  const entries = await rosterFor(dir);
  if (!entries.length) return;
  setRoster(store, entries);
  send({ type: 'roster', roster: Object.values(store.roster) });
  send({ type: 'agents', agents: Object.values(store.agents) });
}

const fileLinks = new Map();
function resolveUsageTarget({ sessionId, agentId, fileAgentId }) {
  if (agentId && store.agents[agentId]) return agentId;
  if (fileAgentId) {
    if (store.agents[fileAgentId]) return fileAgentId;
    if (fileLinks.has(fileAgentId)) return fileLinks.get(fileAgentId);
    const linked = new Set(fileLinks.values());
    const orphan = Object.values(store.agents)
      .filter((a) => a.kind === 'subagent' && a.sessionId === sessionId && !linked.has(a.id))
      .sort((a, b) => a.startedAt - b.startedAt)[0];
    if (orphan) { fileLinks.set(fileAgentId, orphan.id); return orphan.id; }
    return null;
  }
  return mainIdFor(sessionId);
}

const watcher = new TranscriptWatcher((target, u) => {
  const id = resolveUsageTarget(target);
  if (id && applyUsage(store, id, u)) send({ type: 'agents', agents: [store.agents[id]] });
}, (sessionId, entry) => addChat(sessionId, entry));

const FILE_TOOLS = /^(Read|Edit|Write|MultiEdit|NotebookEdit|NotebookRead)$/;

function handleHook(p) {
  if (!p || typeof p !== 'object' || !safeId(p.session_id) || !safeId(p.agent_id)) return;
  lastActivity = Date.now();
  const result = applyHook(store, p);
  const c = chatFromHook(p);
  if (c && p.session_id) addChat(p.session_id, c);
  for (const id of result.changed) if (store.agents[id]) tagAgent(store.agents[id]);
  publish(result);
  // The command bar lists sessions: tell the office when one starts, ends or gets a name.
  const sid = p.session_id || 'local';
  if (!knownSessions.has(sid) || p.hook_event_name === 'SessionEnd') {
    if (p.hook_event_name === 'SessionEnd') knownSessions.delete(sid); else knownSessions.add(sid);
    send({ type: 'sessions', sessions: sessions() });
  }
  if (p.transcript_path && transcriptAllowed(p.transcript_path)) watcher.track(p.session_id, p.transcript_path);
  if (p.hook_event_name === 'SessionEnd') { watcher.forget(p.session_id); inbox.delete(p.session_id); }
  if (p.cwd) {
    loadRoster(p.cwd).catch(() => {});
    tracker.add(p.cwd).then(() => {
      const retag = Object.values(store.agents).filter((a) => a.sessionId === (p.session_id || 'local') && tagAgent(a));
      if (retag.length) send({ type: 'agents', agents: retag });
    }).catch(() => {});
  }
  if (p.hook_event_name === 'PreToolUse' && FILE_TOOLS.test(p.tool_name || '')) {
    const file = p.tool_input?.file_path || p.tool_input?.notebook_path;
    const actorId = p.agent_id || mainIdFor(p.session_id);
    const t = tracker.touch(p.cwd, file, actorId, activityForTool(p.tool_name));
    if (t) send({ type: 'touch', touch: t });
  }
}

// ---------- http helpers ----------

function readBody(req) {
  return new Promise((ok, fail) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { fail(new Error('body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => ok(Buffer.concat(chunks).toString('utf8')));
    req.on('error', fail);
  });
}

async function jsonBody(req) {
  const text = await readBody(req);
  return text ? JSON.parse(text) : {};
}

function json(res, code, body) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

const tokenBuf = Buffer.from(TOKEN);
function authed(req) {
  if (!originAllowed(req.headers.origin, ALLOWED_HOSTS)) return false;
  const given = Buffer.from(String(req.headers['x-kantor-token'] || req.headers['x-agent-office-token'] || ''));
  return given.length === tokenBuf.length && timingSafeEqual(given, tokenBuf);
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};

async function serveStatic(pathname, res) {
  const mounts = [['/themes/', BUILTIN_THEMES], ['/', WEB]];
  for (const [prefix, dir] of mounts) {
    if (!pathname.startsWith(prefix)) continue;
    const rel = decodeURIComponent(pathname.slice(prefix.length)) || 'index.html';
    const file = normalize(join(dir, rel));
    if (!file.startsWith(dir + sep)) break;
    try {
      const st = await stat(file);
      const target = st.isDirectory() ? join(file, 'index.html') : file;
      let body = await readFile(target);
      if (target.endsWith('index.html') && dir === WEB) {
        // The page gets the control token; other sites cannot read it.
        body = Buffer.from(body.toString('utf8').replace('</head>', `<meta name="kantor-token" content="${TOKEN}">\n</head>`));
      }
      res.writeHead(200, {
        'content-type': MIME[extname(target)] || 'application/octet-stream', 'cache-control': 'no-cache',
        'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY',
        'content-security-policy': "frame-ancestors 'none'", 'referrer-policy': 'no-referrer',
      });
      res.end(body);
      return true;
    } catch { /* try next */ }
  }
  return false;
}

// ---------- routes ----------

async function control(path, req, res) {
  const body = await jsonBody(req);
  if (path === '/api/shutdown') {
    json(res, 200, { stopping: true });
    setTimeout(() => process.exit(0), 100);
    return;
  }
  if (path === '/api/projects') {
    const dir = resolve(String(body.path || ''));
    await stat(dir);
    const proj = await tracker.add(dir);
    const cfg = readConfig();
    writeConfig({ projects: [...new Set([...(cfg.projects || []), proj.root])] });
    await loadRoster(proj.root, true);
    return json(res, 200, { project: proj.root });
  }
  if (path === '/api/agents/draft') {
    const existing = await listDefinitions(body.project);
    return json(res, 200, await draftAgent({ description: body.description || '', project: body.project, existing, skills: body.skills || [] }));
  }
  if (path === '/api/team/preview') return json(res, 200, await previewTeam(body));
  if (path === '/api/team/install') {
    const r = await installTeam(body);
    clearRosterCache();
    await loadRoster(body.project, true);
    return json(res, 200, r);
  }
  if (path === '/api/agents/save') {
    const saved = await saveAgent(body);
    clearRosterCache();
    if (body.project) await loadRoster(body.project, true);
    send({ type: 'hired', name: saved.name, project: body.project || null });
    return json(res, 200, saved);
  }
  if (path === '/api/themes/draft') return json(res, 200, await draftTheme(body));
  if (path === '/api/themes/save') {
    const saved = await saveTheme(body);
    send({ type: 'themes', themes: await listThemes() });
    return json(res, 200, saved);
  }
  if (path === '/api/run') {
    if (!body.project || !String(body.prompt || '').trim()) return json(res, 400, { error: 'project dan prompt wajib diisi' });
    const mode = ['plan', 'acceptEdits', 'auto', 'default'].includes(body.mode) ? body.mode : 'acceptEdits';
    lastActivity = Date.now();
    const model = body.model ? String(body.model) : undefined;
    const resume = body.resume ? String(body.resume) : undefined;
    if (model && !MODEL_RE.test(model)) return json(res, 400, { error: 'model tidak valid' });
    if (resume && !RESUME_RE.test(resume)) return json(res, 400, { error: 'resume harus berupa id sesi' });
    return json(res, 200, runs.start({ cwd: resolve(body.project), prompt: String(body.prompt), mode, model, resume }));
  }
  let m = path.match(/^\/api\/run\/([\w-]+)\/stop$/);
  if (m) return json(res, 200, { stopped: runs.stop(m[1]) });
  if (path === '/api/send') {
    const sid = String(body.sessionId || '');
    const text = String(body.text || '').trim();
    if (!sid || !text) return json(res, 400, { error: 'sessionId dan text wajib diisi' });
    const q = inbox.get(sid) || [];
    q.push({ text: text.slice(0, 20_000), ts: Date.now() });
    addChat(sid, { role: 'user', text, via: 'office', pending: true });
    inbox.set(sid, q);
    send({ type: 'sessions', sessions: sessions() });
    return json(res, 200, { queued: q.length, modConnected: Date.now() - (modSeen.get(sid) || 0) < 10_000 });
  }
  return json(res, 404, { error: 'not found' });
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;
  // DNS rebinding: a site whose name now points at 127.0.0.1 still sends its own Host.
  if (!hostAllowed(req.headers.host, ALLOWED_HOSTS, { allowRemote: opts.allowRemote, bindAll: BIND_ALL })) {
    res.writeHead(421, { 'content-type': 'text/plain; charset=utf-8' });
    return res.end('Kantor only answers to 127.0.0.1, localhost and [::1].\n');
  }
  try {
    if (req.method === 'POST' && (path === '/hook' || path === '/usage')) {
      // Hooks come from local processes. A browser page would send an Origin header.
      if (req.headers.origin) return json(res, 403, { error: 'cross-origin requests are not accepted' });
      const body = await jsonBody(req);
      if (path === '/hook') handleHook(body);
      else {
        for (const u of Array.isArray(body) ? body : [body]) {
          if (u.agentId && safeId(u.agentId) && applyUsage(store, u.agentId, u)) send({ type: 'agents', agents: [store.agents[u.agentId]] });
        }
      }
      return json(res, 200, {});
    }
    if (req.method === 'POST' && path.startsWith('/api/')) {
      if (!authed(req)) return json(res, 401, { error: 'token salah atau tidak ada' });
      return await control(path, req, res);
    }
    if (req.method === 'GET' && path === '/api/inbox') {
      if (!authed(req)) return json(res, 401, { error: 'token salah atau tidak ada' });
      const sid = url.searchParams.get('session') || '';
      const wasConnected = Date.now() - (modSeen.get(sid) || 0) < 10_000;
      modSeen.set(sid, Date.now());
      // A live session we never heard start (its SessionStart came while the bridge was
      // still starting): its mod checking in is enough to put it in the office.
      if (sid && !store.agents[mainIdFor(sid)]) handleHook({ hook_event_name: 'SessionStart', session_id: sid, source: 'mod' });
      const prompts = inbox.get(sid) || [];
      inbox.delete(sid);
      if (!wasConnected || prompts.length) send({ type: 'sessions', sessions: sessions() });
      return json(res, 200, { prompts });
    }
    if (req.method === 'GET' && path === '/events') {
      lastActivity = Date.now();
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify(snapshot())}\n\n`);
      clients.add(res);
      req.on('close', () => { clients.delete(res); lastActivity = Date.now(); });
      return;
    }
    if (req.method === 'GET') {
      if (path === '/api/state') return json(res, 200, snapshot());
      if (path === '/api/health') return json(res, 200, { ok: true, agents: Object.keys(store.agents).length, version: VERSION });
      if (path === '/api/themes') return json(res, 200, await listThemes());
      if (path === '/api/projects') return json(res, 200, tracker.list());
      if (path === '/api/sessions') return json(res, 200, sessions());
      if (path === '/api/agents') return json(res, 200, await listDefinitions(url.searchParams.get('project')));
      if (path === '/api/skills') return json(res, 200, await listSkills(url.searchParams.get('project')));
      const tm = path.match(/^\/api\/themes\/([a-z0-9-]+)$/);
      if (tm) {
        const t = await getTheme(tm[1]);
        return t ? json(res, 200, t) : json(res, 404, { error: 'theme not found' });
      }
      if (await serveStatic(path, res)) return;
    }
    json(res, 404, { error: 'not found' });
  } catch (err) {
    if (!res.headersSent) json(res, err.status || 400, { error: String(err.message || err) });
  }
});

// A session whose mod stopped asking for prompts has closed, even if its SessionEnd
// event never arrived (Claude Code can exit before an async hook is sent).
const MOD_GONE_MS = 45_000;
function endSilentSessions(now = Date.now()) {
  for (const [sid, seen] of modSeen) {
    if (now - seen < MOD_GONE_MS) continue;
    modSeen.delete(sid);
    if (store.agents[mainIdFor(sid)]) handleHook({ hook_event_name: 'SessionEnd', session_id: sid, reason: 'mod_stopped' });
  }
}

setInterval(() => {
  endSilentSessions();
  const removed = pruneDone(store);
  if (removed.length) send({ type: 'remove', ids: removed });
  for (const sid of watcher.sessions.keys()) watcher.scan(sid).catch(() => {});
  const busy = runs.list().some((r) => r.status === 'running');
  if (opts.idleExit && !clients.size && !busy && Date.now() - lastActivity > opts.idleExit * 1000) {
    console.log('idle, stopping');
    process.exit(0);
  }
}, 3000).unref();

setInterval(() => { for (const res of clients) res.write(': ping\n\n'); }, 20000).unref();

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.log(`Port ${opts.port} sudah dipakai (bridge lain mungkin sudah jalan).`);
    process.exit(0);
  }
  throw err;
});

for (const p of [...opts.projects, ...(readConfig().projects || [])]) {
  try {
    await stat(p);
    await tracker.add(resolve(p));
    await loadRoster(resolve(p));
  } catch { /* gone */ }
}

server.listen(opts.port, opts.host, () => {
  const roster = Object.keys(store.roster);
  console.log(`\n  Kantor jalan di  http://${opts.host === '0.0.0.0' ? 'localhost' : opts.host}:${opts.port}`);
  if (tracker.projects.size) console.log(`  Project               ${[...tracker.projects.values()].map((x) => x.name).join(', ')}`);
  if (roster.length) console.log(`  Roster (${roster.length})           ${roster.join(', ')}`);
  console.log('');
});
