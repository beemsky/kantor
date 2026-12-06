import { Office, FAMILY_COLORS } from './office.js';
import { Renderer3D } from './render3d.js';
import { DemoRunner } from './demo.js';
import { drawCharacter, lookFor, COLOR_NAMES } from './characters.js';
import { LANGS, makeT, pickLang } from './i18n.js';
import { fmtTokens, modelFamily, shortModel, totalTokens } from './core/models.js';
import { DEFAULT_ROSTER } from './core/scenario.js';
import { parseCrowd } from './core/crowd.js';
import { Ambience, styleFor } from './ambience.js';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const EMBED = (window.__KANTOR__ || window.__AGENT_OFFICE__) || null;
const TOKEN = document.querySelector('meta[name="kantor-token"]')?.content || null;
// Settings saved before the rename (agent-office.*) are still read.
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k) ?? localStorage.getItem(k.replace(/^kantor\./, 'agent-office.')); localStorage.setItem(k, v); } catch { return null; } return v; };

let lang = pickLang();
let t = makeT(lang);
const state = {
  agents: {}, roster: [], log: [], mode: 'connecting', live: false,
  liveAgents: {}, liveLog: [], projects: [], liveProjects: [], demoProject: null,
  runs: {}, runText: {}, sessions: [], themes: [], themeId: null, draftTheme: null,
  chat: {}, liveChat: {}, chatSession: null, unread: {},
  project: store('kantor.project') || null, tab: 'team',
};
let office = null;
let r3d = null;
let view = store('kantor.view') || '3d';
let demo = null;
let selected = null;

// ---------- small helpers ----------

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function fetchJson(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}

async function api(path, body) {
  const r = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(TOKEN ? { 'x-kantor-token': TOKEN } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = new Error(data.error || `HTTP ${r.status}`);
    err.status = r.status;
    throw err;
  }
  return data;
}

function toast(text, kind = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = text;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), 5200);
}

const shortPath = (p) => {
  const parts = String(p || '').split(/[\\/]/).filter(Boolean);
  return parts.length > 3 ? '…/' + parts.slice(-3).join('/') : parts.join('/');
};

function since(ms) {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  return s < 60 ? t('ui.sec', { n: s }) : s < 3600 ? t('ui.min', { n: Math.floor(s / 60) }) : t('ui.hour', { n: Math.floor(s / 3600) });
}

const controlsOn = () => Boolean(TOKEN) && state.live;

// ---------- themes ----------

async function themeList() {
  if (EMBED?.themes) return Object.entries(EMBED.themes).map(([id, th]) => ({ id, name: th.name, description: th.description, source: 'builtin' }));
  try { return await fetchJson('/api/themes'); } catch { /* not served by the bridge */ }
  return [{ id: 'office', name: 'Kantor', source: 'builtin' }];
}

async function loadTheme(id) {
  if (EMBED?.themes?.[id]) return EMBED.themes[id];
  for (const url of [`/api/themes/${id}`, `/themes/${id}/theme.json`, `../themes/${id}/theme.json`]) {
    try { return await fetchJson(url); } catch { /* try next */ }
  }
  throw new Error(`theme ${id} not found`);
}

async function useTheme(id) {
  const theme = await loadTheme(id);
  state.themeId = id;
  state.draftTheme = null;
  store('kantor.theme', id);
  applyThemeObject(theme);
  renderThemes();
}

function applyThemeObject(theme) {
  office.setTheme(theme);
  if (r3d) r3d.room = null;
  portraits.clear();
  syncMusic();
  scheduleUi();
}

// ---------- text ----------

function applyStaticText() {
  document.documentElement.lang = lang;
  for (const el of $$('[data-t]')) el.textContent = t(el.dataset.t);
  for (const el of $$('[data-tp]')) el.placeholder = t(el.dataset.tp);
  for (const el of $$('[data-ta]')) el.setAttribute('aria-label', t(el.dataset.ta));
  $('#focus-mode').title = t('ui.focus');
  $('#focus-mode').setAttribute('aria-label', t('ui.focus'));
  $('#lang').value = lang;
  $('#music-vol').setAttribute('aria-label', t('music.vol'));
  renderMusic();
  updateDemoButton();
}

function logText(e) {
  if (e.text) return e.text;
  if (e.k === 'tool') return t(`log.tool.${e.act}`, { detail: e.detail });
  return t(`log.${e.k}`, { detail: e.detail || '' });
}

// ---------- modes: live bridge or demo ----------

function setMode(mode) {
  state.mode = mode;
  const el = $('#mode');
  el.className = `mode ${mode}`;
  el.textContent = t(mode === 'demo' ? 'ui.demo' : mode === 'offline' ? 'ui.offline' : 'ui.live');
  $('#speed-wrap').hidden = mode !== 'demo';
  updateDemoButton();
  renderCommandBar();
}

function updateDemoButton() {
  $('#demo').textContent = demo?.running ? t('ui.stopDemo') : t('ui.runDemo');
}

function annexesFrom(agents) {
  const map = new Map();
  for (const a of Object.values(agents)) {
    if (a.inWorktree && a.worktree) map.set('wt:' + a.worktree, { id: 'wt:' + a.worktree, branch: a.branch || a.worktree.split(/[\\/]/).pop(), path: a.worktree });
  }
  return [...map.values()].sort((x, y) => x.id.localeCompare(y.id));
}

function showAgents(agents, { initial = false } = {}) {
  state.agents = agents;
  if (office.setAnnexes(annexesFrom(agents))) renderRooms();
  office.setAgents(agents, { initial });
  scheduleUi();
}

function startDemo() {
  if (demo?.running) return;
  demo = new DemoRunner({
    roster: state.liveAgents && Object.keys(state.liveAgents).length ? [] : state.roster.filter((r) => !/^(kantor|agent-office):/.test(r.name)),
    mainName: 'Orchestrator',
    onChange: (s, logs, project, chat = []) => {
      for (const e of chat) addChat(state.chat, e);
      state.log.push(...logs);
      if (state.log.length > 300) state.log.splice(0, state.log.length - 300);
      state.demoProject = project;
      state.projects = [project];
      showAgents({ ...s.agents });
    },
  });
  demo.speed = Number($('#speed').value) || 1;
  office.timeScale = demo.speed;
  state.log = [];
  state.chat = {};
  state.chatSession = null;
  showAgents({}, { initial: true });
  demo.start();
  setMode('demo');
}

function stopDemo() {
  demo?.stop();
  demo = null;
  office.timeScale = 1;
  state.log = [...state.liveLog];
  state.projects = state.liveProjects;
  state.chat = state.liveChat;
  state.chatSession = null;
  showAgents({ ...state.liveAgents });
  setMode(state.live ? 'live' : 'offline');
  renderChat(true);
}

function connectLive() {
  return new Promise((resolve) => {
    let opened = false;
    const es = new EventSource('/events');
    const timer = setTimeout(() => { if (!opened) { es.close(); resolve(false); } }, 2500);
    es.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (!opened) { opened = true; clearTimeout(timer); state.live = true; resolve(true); }
      handleLive(msg);
    };
    es.onerror = () => {
      if (!opened) { clearTimeout(timer); es.close(); resolve(false); return; }
      if (!demo) setMode('offline');
    };
    es.onopen = () => { if (opened && !demo) setMode('live'); };
  });
}

function handleLive(msg) {
  switch (msg.type) {
    case 'snapshot':
      state.liveAgents = Object.fromEntries(msg.agents.map((a) => [a.id, a]));
      state.roster = msg.roster || [];
      state.liveLog = msg.log || [];
      state.liveProjects = msg.projects || [];
      state.sessions = msg.sessions || [];
      state.runs = Object.fromEntries((msg.runs || []).map((r) => [r.id, r]));
      state.liveChat = msg.chat || {};
      if (!demo) {
        state.chat = state.liveChat;
        renderChat(true);
        state.log = [...state.liveLog];
        state.projects = state.liveProjects;
        showAgents({ ...state.liveAgents }, { initial: true });
        setMode('live');
      }
      renderCommandBar();
      renderRuns();
      return;
    case 'agents': for (const a of msg.agents) state.liveAgents[a.id] = a; break;
    case 'remove': for (const id of msg.ids) delete state.liveAgents[id]; break;
    case 'roster': state.roster = msg.roster; break;
    case 'log':
      state.liveLog.push(...msg.entries);
      if (state.liveLog.length > 300) state.liveLog.splice(0, state.liveLog.length - 300);
      break;
    case 'projects': state.liveProjects = msg.projects; if (!demo) state.projects = msg.projects; renderCommandBar(); break;
    case 'touch': {
      const p = state.liveProjects.find((x) => x.root === msg.touch.project);
      if (p) {
        p.touches.push(msg.touch);
        if (p.touches.length > 120) p.touches.shift();
        p.heat[msg.touch.top] = (p.heat[msg.touch.top] || 0) + (msg.touch.act === 'coding' ? 3 : 1);
      }
      break;
    }
    case 'sessions': state.sessions = msg.sessions; renderCommandBar(); break;
    case 'run': state.runs[msg.run.id] = msg.run; renderRuns(); break;
    case 'run-text': state.runText[msg.id] = msg.text; renderRuns(); break;
    case 'themes': state.themes = msg.themes; renderThemes(); break;
    case 'chat': addChat(state.liveChat, msg.entry); break;
    default: break;
  }
  if (!demo) {
    state.log = state.liveLog;
    showAgents({ ...state.liveAgents });
  }
}

// ---------- 3D / 2D ----------

function applyView() {
  if (view === '3d' && !r3d) {
    try {
      r3d = new Renderer3D($('#office3d'), $('#overlay'), office);
      r3d.onRoomChange = () => renderRooms();
    } catch (err) {
      console.warn('3D view unavailable, using 2D', err);
      view = '2d';
    }
  }
  const is3d = view === '3d';
  $('#office').hidden = is3d;
  for (const id of ['#office3d', '#overlay', '#rooms', '#hint']) $(id).hidden = !is3d;
  $('#view').textContent = is3d ? '2D' : '3D';
  renderRooms();
}

function renderRooms() {
  const nav = $('#rooms');
  if (!r3d || view !== '3d') { nav.innerHTML = ''; return; }
  const counts = {};
  for (const a of office.actors.values()) {
    const id = r3d.roomOf(a);
    if (id) counts[id] = (counts[id] || 0) + 1;
  }
  const items = [{ id: '', name: t('ui.all'), n: office.actors.size }, ...r3d.rooms().map((r) => ({ id: r.id, name: r.name, n: counts[r.id] || 0, branch: r.branch }))];
  const sig = JSON.stringify([items, r3d.room, lang]);
  if (nav.dataset.sig === sig) return;
  nav.dataset.sig = sig;
  // One quiet dropdown instead of a row of buttons: the scene keeps the space.
  nav.innerHTML = `<select id="room-select" class="quiet-select room-select" aria-label="${esc(t('ui.rooms'))}">${items.map((r) => `<option value="${esc(r.id)}">${esc(r.branch ? '⎇ ' + r.name : r.name)} (${r.n})</option>`).join('')}</select>`;
  $('#room-select').value = r3d.room || '';
}

// ---------- side panel ----------

let uiQueued = false;
function scheduleUi() {
  if (uiQueued) return;
  uiQueued = true;
  setTimeout(() => { uiQueued = false; renderUi(); }, 200);
}

const portraits = new Map();
function portrait(agent) {
  const key = `${agent.agentType || agent.name}|${agent.color}|${agent.role}|${agent.kind}|${office.theme.name}`;
  if (portraits.has(key)) return portraits.get(key);
  const c = document.createElement('canvas');
  c.width = 20; c.height = 20;
  drawCharacter(c.getContext('2d'), 10, 30, lookFor(agent, office.theme), { facing: 'down', pose: 'sit', seated: false, t: 0, walkPhase: 0, blink: false });
  const url = c.toDataURL();
  portraits.set(key, url);
  return url;
}

function activityLabel(a) {
  if (a.kind === 'orchestrator' && a.activity === 'delegating' && office?.actors.get(a.id)?.pose === 'sit') return t('ui.supervising');
  return t(`act.${a.activity}`);
}

function renderUi() {
  renderRooms();
  renderFun();
  syncMusic();
  const agents = Object.values(state.agents).sort((a, b) =>
    (a.kind === 'orchestrator' ? -1 : 0) - (b.kind === 'orchestrator' ? -1 : 0)
    || (a.status === 'done') - (b.status === 'done')
    || a.startedAt - b.startedAt);

  $('#stat-agents').textContent = agents.length;
  $('#stat-active').textContent = agents.filter((a) => a.status === 'active').length;
  const total = agents.reduce((n, a) => n + totalTokens(a.tokens), 0);
  $('#stat-tokens').textContent = fmtTokens(total);
  const byFam = {};
  for (const a of agents) {
    const f = modelFamily(a.model) || 'other';
    byFam[f] = (byFam[f] || 0) + totalTokens(a.tokens);
  }
  $('#model-share').innerHTML = total
    ? Object.entries(byFam).filter(([, v]) => v).map(([f, v]) =>
      `<i style="width:${(v / total) * 100}%;background:${FAMILY_COLORS[f] || FAMILY_COLORS.other}" title="${esc(f)}: ${fmtTokens(v)}"></i>`).join('')
    : '';
  $('#empty').hidden = agents.length > 0 || state.mode === 'demo';

  renderCards(agents);
  renderRoster(agents);
  renderLog();
  renderChat();
  if (state.tab === 'project') renderProjects();
}

function renderCards(agents) {
  const ul = $('#cards');
  const seen = new Set();
  for (const a of agents) {
    seen.add(a.id);
    let li = ul.querySelector(`[data-id="${CSS.escape(a.id)}"]`);
    if (!li) {
      li = document.createElement('li');
      li.className = 'card';
      li.dataset.id = a.id;
      li.tabIndex = 0;
      li.addEventListener('click', () => selectAgent(a.id));
      li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectAgent(a.id); } });
    }
    ul.appendChild(li);
    const tk = a.tokens || {};
    const model = shortModel(a.model);
    const fam = modelFamily(a.model) || 'other';
    const name = office?.displayName(a.id) || a.name;
    const sub = a.kind === 'orchestrator' ? (name.toLowerCase() === t('ui.orchestrator') ? '' : t('ui.orchestrator')) : (a.team || '');
    const branch = a.inWorktree && a.branch ? `<span class="branch-chip" title="${esc(a.worktree)}">${esc(a.branch)}</span>` : '';
    const sig = JSON.stringify([a.activity, a.detail, tk, a.model, a.status, a.toolCount, a.errors, selected === a.id, lang, name, a.branch, Math.floor(Date.now() / 5000)]);
    if (li.dataset.sig === sig) continue;
    li.dataset.sig = sig;
    li.classList.toggle('sel', selected === a.id);
    li.classList.toggle('done', a.status === 'done');
    li.innerHTML = `
      <img src="${portrait(a)}" alt="" width="40" height="40">
      <div class="name"><span>${esc(name)}</span>${sub ? `<span class="sub">${esc(sub)}</span>` : ''}${branch}</div>
      <div class="act"><span class="pill ${esc(a.activity)}">${esc(activityLabel(a))}</span><span class="detail">${esc(a.detail || '')}</span></div>
      <div class="meta">
        <span class="model" style="color:${FAMILY_COLORS[fam] || FAMILY_COLORS.other}">${esc(model || t('ui.noModel'))}</span>
        <span><b>${fmtTokens(totalTokens(tk))}</b> ${t('ui.tokens')}</span>
      </div>
      <div class="meta">
        <span>${t('ui.in')} ${fmtTokens(tk.input)}</span><span>${t('ui.out')} ${fmtTokens(tk.output)}</span><span>${t('ui.cache')} ${fmtTokens((tk.cacheRead || 0) + (tk.cacheWrite || 0))}</span>
        <span>${a.toolCount} ${t('ui.tools')}</span>${a.errors ? `<span>${a.errors} ${t('ui.errors')}</span>` : ''}<span>${since(a.startedAt)}</span>
      </div>`;
  }
  for (const li of [...ul.children]) if (!seen.has(li.dataset.id)) li.remove();
}

function renderRoster(agents) {
  const busy = new Set(agents.map((a) => String(a.agentType || '')));
  const demoMode = state.mode === 'demo';
  const project = currentProject();
  // Live: the project's own agents (and your ~/.claude/agents). The built-in team only appears once installed.
  const list = demoMode ? DEFAULT_ROSTER.map((r) => ({ ...r, team: 'template' }))
    : state.roster.filter((r) => !project || r.team === 'global' || !r.team || project.name === r.team);
  const rows = list.map((r) => {
    const color = COLOR_NAMES[r.color] || '#7d8597';
    const working = busy.has(r.name);
    const scope = r.team === 'template' ? t('scope.template') : r.team === 'global' ? t('scope.global') : t('scope.project');
    const skills = (r.skills || []).map((s) => `<span class="skill">${esc(s)}</span>`).join('');
    return `<li><span class="dot" style="background:${color}"></span><span class="rname">${esc(r.name)}</span>
      <span class="rmeta">${esc(shortModel(r.model) || r.model || '')} · ${esc(scope)}${r.isolation === 'worktree' ? ' · worktree' : ''}</span>
      <span class="rstate ${working ? 'on' : ''}">${working ? t('team.working') : t('team.idle')}</span>${skills ? `<span class="rskills">${skills}</span>` : ''}</li>`;
  });
  const empty = `<li class="muted">${esc(t('team.noAgents'))} ${controlsOn() && project ? `<button type="button" class="link" data-install-builtin>${esc(t('team.installBuiltin'))}</button>` : ''}</li>`;
  const html = rows.join('') || empty;
  if ($('#roster').dataset.html !== html) { $('#roster').innerHTML = html; $('#roster').dataset.html = html; }
}

function renderLog() {
  const ol = $('#log');
  const atBottom = ol.scrollHeight - ol.scrollTop - ol.clientHeight < 20;
  const recent = state.log.slice(-80);
  const last = recent.at(-1)?.seq;
  if (ol.dataset.last === String(last) && ol.dataset.lang === lang) return;
  ol.dataset.last = String(last);
  ol.dataset.lang = lang;
  ol.innerHTML = recent.map((e) => {
    const time = new Date(e.ts).toLocaleTimeString(lang === 'id' ? 'id-ID' : 'en-GB', { hour12: false });
    const who = e.agentId ? (office?.displayName(e.agentId) || e.name) : '';
    return `<li class="k-${esc(e.k)}"><time>${time}</time>${who ? `<span class="who">${esc(who)}</span>` : ''}<span class="what">${esc(logText(e))}</span></li>`;
  }).join('');
  if (atBottom) ol.scrollTop = ol.scrollHeight;
}

function selectAgent(id) {
  selected = selected === id ? null : id;
  office.select(selected);
  scheduleUi();
}

// ---------- project tab: worktrees, folders, touched files ----------

function currentProject() {
  const list = state.projects || [];
  return list.find((p) => p.root === state.project) || list[0] || null;
}

function renderProjects() {
  const list = state.projects || [];
  const sel = $('#project');
  const opts = list.map((p) => `<option value="${esc(p.root)}">${esc(p.name)}</option>`).join('');
  if (sel.dataset.opts !== opts) { sel.innerHTML = opts; sel.dataset.opts = opts; }
  const p = currentProject();
  if (p) sel.value = p.root;
  $('#add-project').hidden = !controlsOn();
  if (!p) {
    $('#worktrees').innerHTML = `<li class="muted">${esc(t('project.none'))}</li>`;
    $('#folders').innerHTML = '';
    $('#touches').innerHTML = '';
    return;
  }
  const agents = Object.values(state.agents);
  const nameOf = (id) => office?.displayName(id) || id;
  const wtHtml = p.worktrees.map((w) => {
    const here = agents.filter((a) => a.project === p.root && (w.main ? !a.inWorktree : a.worktree === w.path));
    const chips = here.map((a) => `<span class="mini" title="${esc(nameOf(a.id))}"><img src="${portrait(a)}" alt="">${esc(nameOf(a.id))}</span>`).join('') || `<span class="muted">${esc(t('project.empty'))}</span>`;
    const roomId = 'wt:' + w.path;
    const canView = !w.main && r3d && office.worlds.has(roomId);
    return `<li class="wt ${w.main ? 'main' : ''}">
      <div class="wt-head"><span class="branch-chip">${esc(w.branch || '(detached)')}</span>${w.main ? `<span class="muted">${esc(t('project.main'))}</span>` : ''}
        ${canView ? `<button type="button" class="link" data-view-room="${esc(roomId)}">${esc(t('project.view'))}</button>` : ''}</div>
      <div class="wt-path" title="${esc(w.path)}">${esc(shortPath(w.path))}</div>
      <div class="wt-agents">${chips}</div></li>`;
  }).join('');
  const maxHeat = Math.max(1, ...Object.values(p.heat || {}));
  const folderHtml = (p.folders || []).map((f) => {
    const key = f.dir ? f.name + '/' : f.name;
    const heat = (p.heat || {})[key] || 0;
    const pct = Math.round((heat / maxHeat) * 100);
    const kids = f.dir && f.children?.length ? `<div class="kids">${f.children.map((c) => `<span>${esc(c)}</span>`).join('')}</div>` : '';
    return `<li class="${f.dir ? 'dir' : 'file'} ${heat ? 'hot' : ''}">
      <div class="drawer"><span class="fname">${esc(key)}</span>${f.dir ? `<span class="fcount">${esc(t('project.files', { n: f.files }))}</span>` : ''}</div>
      <div class="heat"><i style="width:${pct}%"></i></div>${kids}</li>`;
  }).join('');
  // Newest first, one row per agent and file, with how often it came back to it.
  const grouped = new Map();
  for (const x of [...(p.touches || [])].reverse()) {
    const key = `${x.agentId}|${x.file}|${x.branch}`;
    const g = grouped.get(key);
    if (g) { g.n++; if (x.act === 'coding') g.act = 'coding'; } else grouped.set(key, { ...x, n: 1 });
    if (grouped.size >= 12) break;
  }
  const touchHtml = [...grouped.values()].map((x) => {
    const a = state.agents[x.agentId];
    const img = a ? `<img src="${portrait(a)}" alt="">` : '';
    return `<li>${img}<span class="who">${esc(nameOf(x.agentId))}</span><span class="pill ${esc(x.act)}">${esc(t(`act.${x.act}`))}</span>
      <span class="tfile" title="${esc(x.file)}">${esc(x.file)}</span>${x.n > 1 ? `<span class="times">×${x.n}</span>` : ''}${x.branch && x.branch !== 'main' ? `<span class="branch-chip small">${esc(x.branch)}</span>` : ''}</li>`;
  }).join('') || `<li class="muted">${esc(t('project.noTouch'))}</li>`;
  const html = wtHtml + '|' + folderHtml + '|' + touchHtml;
  if ($('#worktrees').dataset.html === html) return;
  $('#worktrees').dataset.html = html;
  $('#worktrees').innerHTML = wtHtml;
  $('#folders').innerHTML = folderHtml;
  $('#touches').innerHTML = touchHtml;
}

// ---------- theme tab ----------

function renderThemes() {
  const ul = $('#themes');
  ul.innerHTML = state.themes.map((th) => {
    const active = th.id === state.themeId && !state.draftTheme;
    return `<li class="theme ${active ? 'active' : ''}">
      <div class="theme-head"><b>${esc(th.name)}</b><span class="badge ${th.source}">${esc(t(th.source === 'user' ? 'theme.user' : 'theme.builtin'))}</span></div>
      ${th.description ? `<p>${esc(th.description)}</p>` : ''}
      <button type="button" class="small ${active ? 'secondary' : ''}" data-use-theme="${esc(th.id)}" ${active ? 'disabled' : ''}>${esc(t(active ? 'theme.inUse' : 'theme.use'))}</button>
    </li>`;
  }).join('');
  $('#theme-make').disabled = !controlsOn();
  $('#theme-make').title = controlsOn() ? '' : t('ui.needBridgeShort');
}

async function makeTheme(e) {
  e.preventDefault();
  const description = $('#theme-desc').value.trim();
  if (!description || !controlsOn()) return;
  const box = $('#theme-draft');
  box.hidden = false;
  box.innerHTML = `<p class="status working">${esc(t('theme.working'))}</p>`;
  $('#theme-make').disabled = true;
  try {
    const { theme, warnings } = await api('/api/themes/draft', { description });
    state.draftTheme = theme;
    applyThemeObject(theme);
    box.innerHTML = `<p><b>${esc(t('theme.preview', { name: theme.name }))}</b></p>
      ${theme.description ? `<p>${esc(theme.description)}</p>` : ''}
      ${warnings?.length ? `<details><summary>${esc(t('theme.fixed'))} ${warnings.length}</summary><ul>${warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></details>` : ''}
      <div class="row"><button type="button" id="theme-save">${esc(t('theme.save'))}</button><button type="button" class="secondary" id="theme-discard">${esc(t('theme.discard'))}</button></div>`;
    $('#theme-save').onclick = async () => {
      try {
        const saved = await api('/api/themes/save', { theme: state.draftTheme });
        toast(t('theme.saved', { name: state.draftTheme.name }), 'ok');
        state.themes = await themeList();
        box.hidden = true;
        $('#theme-desc').value = '';
        await useTheme(saved.id);
      } catch (err) { toast(err.message, 'error'); }
    };
    $('#theme-discard').onclick = async () => { box.hidden = true; await useTheme(state.themeId || 'office'); };
    renderThemes();
  } catch (err) {
    box.innerHTML = `<p class="status error">${esc(err.message)}</p>`;
  } finally {
    $('#theme-make').disabled = !controlsOn();
  }
}

// ---------- command bar: prompt a session or start one ----------

function renderCommandBar() {
  const on = controlsOn();
  $('#hire').disabled = !on;
  $('#install-team').disabled = !on;
  $('#hire').title = on ? '' : t('cmd.needBridge');
  const form = $('#cmd');
  form.classList.toggle('disabled', !on);
  for (const el of form.querySelectorAll('select, textarea, button[type="submit"]')) el.disabled = !on;
  if (!on) {
    $('#cmd-note').textContent = state.mode === 'demo' && TOKEN ? '' : t('cmd.needBridge');
    $('#cmd-target').innerHTML = '';
    return;
  }
  const projName = (root) => (state.liveProjects.find((p) => p.root === root)?.name) || shortPath(root);
  const sessions = state.sessions.filter((s) => !s.helper && s.sessionId);
  const opts = [
    ...sessions.map((s) => `<option value="send:${esc(s.sessionId)}">${esc(t('cmd.toSession', { name: s.name, project: projName(s.project || s.cwd) }))}${s.modConnected ? ` (${esc(t('cmd.connected'))})` : ''}</option>`),
    ...state.liveProjects.map((p) => `<option value="run:${esc(p.root)}">${esc(t('cmd.newSession', { project: p.name }))}</option>`),
  ];
  const sel = $('#cmd-target');
  const prev = sel.value;
  const html = opts.join('') || `<option value="">${esc(t('cmd.noTargets'))}</option>`;
  if (sel.dataset.html !== html) {
    sel.innerHTML = html;
    sel.dataset.html = html;
    if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
  }
  $('#cmd-mode').hidden = !sel.value.startsWith('run:');
  if (!$('#cmd-note').dataset.sticky) $('#cmd-note').textContent = '';
}

// ---------- group commands (fun) ----------

// ---------- background music ----------

const music = new Ambience();
music.setVolume((Number(store('kantor.musicVol')) || 50) / 100);

function renderMusic() {
  const b = $('#music');
  b.setAttribute('aria-pressed', String(music.on));
  b.innerHTML = music.on
    ? '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h3l4-3v10l-4-3H2z" fill="currentColor"/><path d="M11 5.5a3.5 3.5 0 0 1 0 5M12.5 3.5a6 6 0 0 1 0 9" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>'
    : '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h3l4-3v10l-4-3H2z" fill="currentColor"/><path d="M11 6l4 4M15 6l-4 4" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
  b.setAttribute('aria-label', t('music.label'));
  b.title = t('music.title');
  $('#music-vol').hidden = !music.on;
  $('#music-vol').value = String(Math.round(music.volume * 100));
}

function syncMusic() {
  if (!office) return;
  music.setStyle(styleFor(office.theme));
  const kind = office.crowd?.kind;
  music.setOverride(kind === 'joget' ? 'party' : kind === 'ngopi' ? 'calm' : null);
  const list = Object.values(state.agents);
  const busy = list.filter((a) => a.status === 'active' && !['idle', 'done', 'waiting'].includes(a.activity)).length;
  music.setEnergy(Math.min(1, busy / 4));
}

async function toggleMusic(on = !music.on) {
  try {
    if (on) { syncMusic(); await music.start(); } else music.stop();
    store('kantor.music', on ? 'on' : 'off');
  } catch (err) {
    console.warn(err);
    toast(t('music.fail'), 'error');
  }
  renderMusic();
}

let funFocused = false;
function runCrowd(cmd) {
  const rooms = office.theme.rooms || [];
  if (cmd.unknownRoom) { toast(t('crowd.unknownRoom', { room: cmd.unknownRoom, list: rooms.map((r) => r.name).join(', ') }), 'error'); return false; }
  const room = cmd.room ?? ($('#fun-room').value || null);
  const roomName = rooms.find((r) => r.id === room)?.name || null;
  if (!office.startCrowd(cmd.kind, room, roomName) && cmd.kind !== 'bubar') { toast(t('crowd.nobody')); return false; }
  syncMusic();
  if (r3d && view === '3d') {
    if (cmd.kind === 'bubar') { if (funFocused) r3d.setRoom(null); funFocused = false; }
    else {
      const focus = room || office.crowdRoom();
      if (focus) { r3d.setRoom(focus); funFocused = true; }
    }
  }
  renderFun();
  return true;
}

function renderFun() {
  const sel = $('#fun-room');
  const rooms = office.theme.rooms || [];
  const sig = JSON.stringify([office.theme.name, rooms.map((r) => r.id), lang]);
  if (sel.dataset.sig !== sig) {
    const prev = sel.value;
    sel.dataset.sig = sig;
    sel.innerHTML = `<option value="">${esc(t('crowd.auto'))}</option>` + rooms.map((r) => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('');
    if (rooms.some((r) => r.id === prev)) sel.value = prev;
  }
  const kind = office.crowd?.kind || '';
  for (const b of $$('#fun [data-crowd]')) b.setAttribute('aria-pressed', String(b.dataset.crowd === kind));
}

async function sendCommand(e) {
  e?.preventDefault();
  const text = $('#cmd-text').value.trim();
  if (text.startsWith('!')) {
    const cmd = parseCrowd(text, office.theme.rooms || []);
    if (!cmd) { $('#cmd-note').textContent = t('crowd.notCmd'); return; }
    if (runCrowd(cmd)) { $('#cmd-text').value = ''; autoGrow(); $('#cmd-note').textContent = ''; }
    return;
  }
  const target = $('#cmd-target').value;
  if (!text || !target || !controlsOn()) return;
  const note = $('#cmd-note');
  try {
    if (target.startsWith('send:')) {
      const r = await api('/api/send', { sessionId: target.slice(5), text });
      note.textContent = r.modConnected ? t('cmd.queued') : t('cmd.queuedWaiting');
    } else {
      await api('/api/run', { project: target.slice(4), prompt: text, mode: $('#cmd-mode').value });
      note.textContent = t('cmd.started');
    }
    $('#cmd-text').value = '';
    autoGrow();
    setChatOpen(true);
  } catch (err) {
    note.textContent = err.message;
  }
}

function autoGrow() {
  const ta = $('#cmd-text');
  ta.style.height = 'auto';
  ta.style.height = Math.min(140, ta.scrollHeight) + 'px';
}

// ---------- conversation ----------

function addChat(target, entry) {
  const list = target[entry.sessionId] || (target[entry.sessionId] = []);
  if (entry.seq && list.some((e) => e.seq === entry.seq)) return;
  list.push(entry);
  if (list.length > 200) list.splice(0, list.length - 200);
  if (target !== state.chat) return;
  if (entry.role !== 'user' && $('#chat-panel').hidden) { chatUnseen++; renderChatBadge(); }
  const mainId = `main:${entry.sessionId}`;
  if (entry.role === 'assistant') office?.say(mainId, entry.text);
  if (entry.role === 'agent' && entry.agentId) office?.say(entry.agentId, entry.text, 4500);
  if (entry.role === 'assistant' && state.chatSession && state.chatSession !== entry.sessionId) {
    state.unread[entry.sessionId] = (state.unread[entry.sessionId] || 0) + 1;
    const who = state.agents[mainId];
    toast(t('chat.replied', { name: who ? office.displayName(mainId) : 'Orchestrator' }));
  }
  // Follow the newest conversation until you pick one yourself.
  if (!state.chatSession || (!state.chatPinned && entry.role === 'user')) state.chatSession = entry.sessionId;
  scheduleChat();
}

let chatQueued = false;
function scheduleChat() {
  if (chatQueued) return;
  chatQueued = true;
  requestAnimationFrame(() => { chatQueued = false; renderChat(); });
}

/** Small, safe Markdown: code blocks, inline code, bold, headings, lists, links shown as text. */
function md(text) {
  const blocks = String(text).split(/```/);
  return blocks.map((part, i) => {
    if (i % 2) return `<pre><code>${esc(part.replace(/^[\w-]*\n/, ''))}</code></pre>`;
    const lines = esc(part).split('\n');
    let html = '';
    let list = null;
    const inline = (s) => s
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '$1 <span class="url">($2)</span>');
    for (const raw of lines) {
      const line = raw.trimEnd();
      const li = line.match(/^\s*(?:[-*]|\d+[.)])\s+(.*)$/);
      if (li) {
        const tag = /^\s*\d/.test(line) ? 'ol' : 'ul';
        if (list !== tag) { if (list) html += `</${list}>`; html += `<${tag}>`; list = tag; }
        html += `<li>${inline(li[1])}</li>`;
        continue;
      }
      if (list) { html += `</${list}>`; list = null; }
      const h = line.match(/^#{1,6}\s+(.*)$/);
      if (h) html += `<p class="h">${inline(h[1])}</p>`;
      else if (line.trim()) html += `<p>${inline(line)}</p>`;
    }
    if (list) html += `</${list}>`;
    return html;
  }).join('');
}

function chatSessions() {
  const ids = new Set(Object.keys(state.chat));
  for (const a of Object.values(state.agents)) if (a.kind === 'orchestrator' && a.sessionId) ids.add(a.sessionId);
  return [...ids].map((sid) => {
    const main = state.agents[`main:${sid}`];
    const list = state.chat[sid] || [];
    const proj = main?.project ? main.project.split(/[\\/]/).pop() : '';
    return { sid, name: main ? office.displayName(main.id) : `sesi ${sid.slice(0, 6)}`, proj, last: list.at(-1)?.ts || main?.updatedAt || 0, helper: main?.helper };
  }).filter((s) => !s.helper).sort((a, b) => b.last - a.last);
}

function renderChat(force = false) {
  const sessions = chatSessions();
  if (!state.chatSession || !sessions.some((s) => s.sid === state.chatSession)) state.chatSession = sessions[0]?.sid || null;
  const sel = $('#chat-session');
  const opts = sessions.map((s) => `<option value="${esc(s.sid)}">${esc(s.name)}${s.proj ? ' · ' + esc(s.proj) : ''}${state.unread[s.sid] ? ` (${state.unread[s.sid]})` : ''}</option>`).join('')
    || `<option value="">${esc(t('chat.noSession'))}</option>`;
  if (sel.dataset.html !== opts) { sel.innerHTML = opts; sel.dataset.html = opts; }
  if (state.chatSession) sel.value = state.chatSession;
  delete state.unread[state.chatSession];

  const ol = $('#chat');
  const list = (state.chat[state.chatSession] || []).slice(-60);
  const sig = `${state.chatSession}|${list.length}|${list.at(-1)?.seq ?? list.at(-1)?.ts}|${lang}`;
  if (!force && ol.dataset.sig === sig) return;
  ol.dataset.sig = sig;
  const atBottom = ol.scrollHeight - ol.scrollTop - ol.clientHeight < 40;
  const mainId = `main:${state.chatSession}`;
  ol.innerHTML = list.map((e) => {
    const time = new Date(e.ts).toLocaleTimeString(lang === 'id' ? 'id-ID' : 'en-GB', { hour12: false, hour: '2-digit', minute: '2-digit' });
    let who;
    let img = '';
    if (e.role === 'user') who = t('chat.you') + (e.via === 'office' ? ` · ${t('chat.fromOffice')}` : '');
    else if (e.role === 'agent') {
      const a = state.agents[e.agentId];
      who = `${a ? office.displayName(e.agentId) : String(e.agentType || 'agent').replace(/^(kantor|agent-office):/, '')} · ${t('chat.report')}`;
      if (a) img = `<img src="${portrait(a)}" alt="">`;
    } else {
      const m = state.agents[mainId];
      who = m ? office.displayName(mainId) : 'Orchestrator';
      if (m) img = `<img src="${portrait(m)}" alt="">`;
    }
    return `<li class="msg ${esc(e.role)}"><div class="who">${img}<span>${esc(who)}</span><time>${time}</time></div><div class="body">${md(e.text)}</div></li>`;
  }).join('') || `<li class="muted empty-chat">${esc(t('chat.empty'))}</li>`;
  if (atBottom || force) ol.scrollTop = ol.scrollHeight;
}

function renderRuns() {
  const runs = Object.values(state.runs).sort((a, b) => b.startedAt - a.startedAt).slice(0, 4);
  $('#runs').innerHTML = runs.map((r) => {
    const text = state.runText[r.id] || r.result || r.prompt;
    return `<div class="run ${esc(r.status)}"><span class="rdot"></span><b>${esc(t(`run.${r.status}`) || r.status)}</b>
      <span class="rtext" title="${esc(r.prompt)}">${esc(text)}</span>
      ${r.cost != null ? `<span class="rcost">$${Number(r.cost).toFixed(3)}</span>` : ''}
      ${r.status === 'running' ? `<button type="button" class="small secondary" data-stop-run="${esc(r.id)}">${esc(t('run.stop'))}</button>` : ''}</div>`;
  }).join('');
}

// ---------- hire an agent ----------

const hireSkills = { all: [], picked: new Set() };

async function loadHireSkills() {
  try { hireSkills.all = await api(`/api/skills?project=${encodeURIComponent($('#hire-project').value || '')}`); } catch { hireSkills.all = []; }
  for (const s of [...hireSkills.picked]) if (!hireSkills.all.some((x) => x.name === s)) hireSkills.picked.delete(s);
  renderHireSkills();
}

function renderHireSkills() {
  const q = $('#hire-skill-filter').value.trim().toLowerCase();
  const items = hireSkills.all.filter((s) => !q || s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q));
  $('#hire-skill-filter').hidden = hireSkills.all.length < 8;
  $('#hire-skills').innerHTML = items.map((s) => `<button type="button" class="chip" data-skill="${esc(s.name)}" aria-pressed="${hireSkills.picked.has(s.name)}" title="${esc(s.description)}">${esc(s.name)}<small>${esc(t(`scope.${s.scope}`))}</small></button>`).join('')
    || `<span class="muted">${esc(t('hire.noSkills'))}</span>`;
}

function projectOptions(sel) {
  sel.innerHTML = state.liveProjects.map((p) => `<option value="${esc(p.root)}">${esc(p.name)}</option>`).join('');
  const cur = currentProject();
  if (cur) sel.value = cur.root;
}

function openHire() {
  if (!controlsOn()) { toast(t('cmd.needBridge'), 'error'); return; }
  projectOptions($('#hire-project'));
  hireSkills.picked.clear();
  $('#hire-skill-filter').value = '';
  loadHireSkills();
  $('#hire-result').hidden = true;
  $('#hire-save').disabled = true;
  $('#hire-status').textContent = '';
  $('#hire-status').className = 'status';
  $('#hire-draft').textContent = t('hire.makeDraft');
  $('#modal').showModal();
  $('#hire-desc').focus();
}

async function draftHire() {
  const description = $('#hire-desc').value.trim();
  const skills = [...hireSkills.picked];
  if (description.length < 8 && !skills.length) { $('#hire-status').textContent = t('hire.needInput'); $('#hire-status').className = 'status error'; return; }
  $('#hire-status').textContent = t('hire.working');
  $('#hire-status').className = 'status working';
  $('#hire-draft').disabled = true;
  try {
    const r = await api('/api/agents/draft', { description, skills, project: $('#hire-project').value });
    $('#hire-md').value = r.markdown;
    $('#hire-result').hidden = false;
    $('#hire-save').disabled = false;
    $('#hire-draft').textContent = t('hire.redo');
    $('#hire-status').textContent = '';
    $('#hire-status').className = 'status';
  } catch (err) {
    $('#hire-status').textContent = err.message;
    $('#hire-status').className = 'status error';
  } finally {
    $('#hire-draft').disabled = false;
  }
}

async function saveHire() {
  try {
    const r = await api('/api/agents/save', { project: $('#hire-project').value, scope: $('#hire-scope').value, markdown: $('#hire-md').value });
    $('#modal').close();
    $('#hire-desc').value = '';
    toast(t('hire.done', { name: r.name, file: shortPath(r.file) }), 'ok');
  } catch (err) {
    $('#hire-status').textContent = err.status === 409 ? t('hire.exists') : err.message;
    $('#hire-status').className = 'status error';
  }
}

// ---------- install a team ----------

let teamPreview = null;

function openTeam(source = 'builtin') {
  if (!controlsOn()) { toast(t('cmd.needBridge'), 'error'); return; }
  projectOptions($('#team-project'));
  $('#team-source').value = source;
  $('#team-path-wrap').hidden = source !== 'folder';
  $('#team-list').innerHTML = '';
  $('#team-status').textContent = '';
  $('#team-go').disabled = true;
  teamPreview = null;
  $('#team-modal').showModal();
  if (source === 'builtin') previewTeam();
}

function teamSource() {
  return $('#team-source').value === 'builtin' ? 'builtin' : $('#team-path').value.trim();
}

async function previewTeam() {
  const source = teamSource();
  if (!source) return;
  $('#team-status').className = 'status working';
  $('#team-status').textContent = '…';
  try {
    teamPreview = await api('/api/team/preview', { source, project: $('#team-project').value });
    $('#team-list').innerHTML = teamPreview.agents.map((a) => `
      <li><label class="${a.exists ? 'off' : ''}">
        <input type="checkbox" value="${esc(a.name)}" ${a.exists ? 'disabled' : 'checked'}>
        <span class="dot" style="background:${COLOR_NAMES[a.color] || '#7d8597'}"></span>
        <b>${esc(a.name)}</b><span class="rmeta">${esc(shortModel(a.model) || a.model)}</span>
      </label>
      <p>${esc(a.description)}</p>
      ${a.exists ? `<p class="warn">${esc(t('teamm.exists'))}</p>` : ''}
      ${a.missingSkills.length ? `<p class="warn">${esc(t('teamm.missing', { list: a.missingSkills.join(', ') }))}</p>` : ''}</li>`).join('');
    $('#team-status').className = 'status';
    $('#team-status').textContent = shortPath(teamPreview.dir);
    $('#team-go').disabled = !teamPreview.agents.some((a) => !a.exists);
  } catch (err) {
    $('#team-list').innerHTML = '';
    $('#team-status').className = 'status error';
    $('#team-status').textContent = err.message;
    $('#team-go').disabled = true;
  }
}

async function installTeam() {
  const names = [...$('#team-list').querySelectorAll('input:checked')].map((i) => i.value);
  if (!names.length) return;
  try {
    const r = await api('/api/team/install', { source: teamSource(), project: $('#team-project').value, names });
    $('#team-modal').close();
    const parts = [r.installed.length ? t('teamm.done', { n: r.installed.length, dir: shortPath(r.to) }) : t('teamm.none')];
    if (r.skipped.length) parts.push(t('teamm.skipped', { n: r.skipped.length }));
    if (r.missingSkills.length) parts.push(t('teamm.missing', { list: r.missingSkills.join(', ') }));
    toast(parts.join(' · '), r.missingSkills.length ? 'info' : 'ok');
  } catch (err) {
    $('#team-status').className = 'status error';
    $('#team-status').textContent = err.message;
  }
}

// ---------- boot ----------

// ---------- drawer, conversation, focus mode ----------

let drawerTrigger = null;
function openDrawer(tab, trigger = document.activeElement) {
  const wasOpen = !$('#drawer').hidden;
  $('#drawer').hidden = false;
  document.body.classList.add('drawer-open');
  if (!wasOpen) drawerTrigger = trigger;
  setTab(tab);
  if (!wasOpen && trigger) $(`.tabs [data-tab="${tab}"]`)?.focus();
}

function closeDrawer() {
  $('#drawer').hidden = true;
  document.body.classList.remove('drawer-open');
  setTab(state.tab || 'team');
  drawerTrigger?.focus?.();
  drawerTrigger = null;
}

let chatUnseen = 0;
function renderChatBadge() {
  const b = $('#chat-badge');
  b.hidden = !chatUnseen;
  b.textContent = String(chatUnseen);
  b.setAttribute('aria-label', t('chat.unseen', { n: chatUnseen }));
}

function setChatOpen(open) {
  $('#chat-panel').hidden = !open;
  $('#chat-toggle').setAttribute('aria-expanded', String(open));
  if (open) { chatUnseen = 0; renderChatBadge(); renderChat(true); }
}

function setFocusMode(on) {
  document.body.classList.toggle('focus', on);
  $('#focus-mode').setAttribute('aria-pressed', String(on));
  if (on) toast(t('ui.focusExit'));
}

function setTab(tab) {
  state.tab = tab;
  for (const b of $$('.tabs [data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  for (const p of $$('.panel')) p.hidden = p.dataset.panel !== tab;
  const open = !$('#drawer').hidden;
  for (const b of $$('.panel-switch [data-open]')) b.setAttribute('aria-pressed', String(open && b.dataset.open === tab));
  $('#drawer-title').textContent = t(`tab.${tab}`);
  if (tab === 'project') renderProjects();
  if (tab === 'theme') renderThemes();
}

async function boot() {
  applyStaticText();
  state.themes = await themeList();
  const wanted = new URLSearchParams(location.search).get('theme') || store('kantor.theme') || 'office';
  state.themeId = state.themes.some((th) => th.id === wanted) ? wanted : (state.themes[0]?.id || 'office');

  office = new Office($('#office'), await loadTheme(state.themeId), t);
  if (new URLSearchParams(location.search).has('debug')) { window.__office = office; window.__music = music; }
  office.onSelect = (id) => {
    selected = id;
    if (id) { openDrawer('team', null); requestAnimationFrame(() => $('#cards .sel')?.scrollIntoView({ block: 'nearest' })); }
    scheduleUi();
  };
  window.agentOffice = office;

  $('#lang').innerHTML = LANGS.map((l) => `<option value="${l}">${l.toUpperCase()}</option>`).join('');
  $('#lang').value = lang;
  $('#lang').addEventListener('change', () => {
    lang = $('#lang').value;
    store('kantor.lang', lang);
    t = makeT(lang);
    office.tr = t;
    applyStaticText();
    setMode(state.mode);
    renderThemes();
    scheduleUi();
  });
  $('#speed').addEventListener('change', () => { if (demo) { demo.speed = Number($('#speed').value) || 1; office.timeScale = demo.speed; } });
  $('#demo').addEventListener('click', () => (demo?.running ? stopDemo() : startDemo()));
  $('#empty-demo').addEventListener('click', startDemo);
  $('#view').addEventListener('click', () => { view = view === '3d' ? '2d' : '3d'; store('kantor.view', view); applyView(); });
  $('#rooms').addEventListener('change', (e) => {
    if (e.target.id === 'room-select' && r3d) { r3d.setRoom(e.target.value || null); e.target.blur(); }
  });
  window.addEventListener('keydown', (e) => {
    if (e.target.closest('select, input, textarea, dialog')) return;
    if (e.key === 'Escape' && document.body.classList.contains('focus')) { setFocusMode(false); e.preventDefault(); return; }
    if (e.key === 'Escape' && !$('#drawer').hidden) { closeDrawer(); e.preventDefault(); return; }
    if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) { setFocusMode(!document.body.classList.contains('focus')); e.preventDefault(); return; }
  });
  window.addEventListener('keydown', (e) => {
    if (!r3d || view !== '3d' || e.target.closest('select, input, textarea, dialog')) return;
    if (e.key === 'ArrowRight') { r3d.cycleRoom(1); e.preventDefault(); }
    if (e.key === 'ArrowLeft') { r3d.cycleRoom(-1); e.preventDefault(); }
    if (e.key === 'Escape') r3d.setRoom(null);
  });
  for (const b of $$('.tabs [data-tab]')) b.addEventListener('click', () => setTab(b.dataset.tab));
  for (const b of $$('.panel-switch [data-open]')) {
    b.addEventListener('click', () => (!$('#drawer').hidden && state.tab === b.dataset.open ? closeDrawer() : openDrawer(b.dataset.open, b)));
  }
  $('#drawer-close').addEventListener('click', () => closeDrawer());
  $('#focus-mode').addEventListener('click', () => setFocusMode(true));
  $('#chat-toggle').addEventListener('click', () => setChatOpen($('#chat-panel').hidden));
  setTimeout(() => $('#hint').classList.add('faded'), 9000);

  // project tab
  $('#project').addEventListener('change', () => { state.project = $('#project').value; store('kantor.project', state.project); $('#worktrees').dataset.html = ''; renderProjects(); scheduleUi(); });
  $('#add-project').addEventListener('click', () => { $('#add-project-form').hidden = !$('#add-project-form').hidden; $('#add-project-path').focus(); });
  $('#add-project-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await api('/api/projects', { path: $('#add-project-path').value.trim() });
      state.project = r.project;
      $('#add-project-form').hidden = true;
      $('#add-project-path').value = '';
    } catch (err) { toast(err.message, 'error'); }
  });
  $('[data-panel="project"]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-view-room]');
    if (b && r3d) { if (view !== '3d') { view = '3d'; applyView(); } r3d.setRoom(b.dataset.viewRoom); }
  });

  // theme tab
  $('#themes').addEventListener('click', (e) => { const b = e.target.closest('[data-use-theme]'); if (b) useTheme(b.dataset.useTheme); });
  $('#theme-form').addEventListener('submit', makeTheme);

  // music: browsers only allow sound after a click, so a saved "on" waits for the first one
  $('#music').addEventListener('click', () => toggleMusic());
  $('#music-vol').addEventListener('input', () => { music.setVolume(Number($('#music-vol').value) / 100); store('kantor.musicVol', $('#music-vol').value); });
  if (store('kantor.music') === 'on') {
    const resume = (e) => {
      window.removeEventListener('pointerdown', resume, true);
      window.removeEventListener('keydown', resume, true);
      if (!music.on && !e.target.closest?.('#music')) toggleMusic(true);
    };
    window.addEventListener('pointerdown', resume, true);
    window.addEventListener('keydown', resume, true);
  }

  // fun
  $('#fun-toggle').addEventListener('click', () => {
    const open = $('#fun-panel').hidden;
    $('#fun-panel').hidden = !open;
    $('#fun-toggle').setAttribute('aria-expanded', String(open));
    renderFun();
  });
  $('#fun').addEventListener('click', (e) => {
    const b = e.target.closest('[data-crowd]');
    if (b) runCrowd({ kind: b.dataset.crowd, room: null });
  });

  // command bar
  $('#cmd').addEventListener('submit', sendCommand);
  $('#cmd-text').addEventListener('input', autoGrow);
  $('#cmd-text').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (e.ctrlKey || e.metaKey || (!e.shiftKey && $('#cmd-text').value.trim().startsWith('!'))) sendCommand(e);
  });
  $('#cmd-target').addEventListener('change', () => {
    renderCommandBar();
    const v = $('#cmd-target').value;
    if (v.startsWith('send:')) { state.chatSession = v.slice(5); state.chatPinned = true; renderChat(true); }
  });
  $('#chat-session').addEventListener('change', () => { state.chatSession = $('#chat-session').value; state.chatPinned = true; renderChat(true); });
  $('#chat-grow').addEventListener('click', () => {
    const big = document.body.classList.toggle('chat-big');
    $('#chat-grow').textContent = t(big ? 'chat.shrink' : 'chat.grow');
    renderChat(true);
  });
  $('#runs').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-stop-run]');
    if (b) { try { await api(`/api/run/${b.dataset.stopRun}/stop`, {}); } catch (err) { toast(err.message, 'error'); } }
  });

  // hire
  $('#hire').addEventListener('click', openHire);
  $('#hire-draft').addEventListener('click', draftHire);
  $('#hire-save').addEventListener('click', saveHire);
  $('#hire-cancel').addEventListener('click', () => $('#modal').close());
  $('#hire-project').addEventListener('change', loadHireSkills);
  $('#hire-skill-filter').addEventListener('input', renderHireSkills);
  $('#hire-skills').addEventListener('click', (e) => {
    const b = e.target.closest('[data-skill]');
    if (!b) return;
    const s = b.dataset.skill;
    if (hireSkills.picked.has(s)) hireSkills.picked.delete(s); else hireSkills.picked.add(s);
    b.setAttribute('aria-pressed', String(hireSkills.picked.has(s)));
  });

  // install a team
  $('#install-team').addEventListener('click', () => openTeam('builtin'));
  $('#roster').addEventListener('click', (e) => { if (e.target.closest('[data-install-builtin]')) openTeam('builtin'); });
  $('#team-source').addEventListener('change', () => {
    $('#team-path-wrap').hidden = $('#team-source').value !== 'folder';
    $('#team-list').innerHTML = '';
    $('#team-go').disabled = true;
    if ($('#team-source').value === 'builtin') previewTeam(); else $('#team-path').focus();
  });
  $('#team-project').addEventListener('change', previewTeam);
  $('#team-path').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); previewTeam(); } });
  $('#team-preview').addEventListener('click', previewTeam);
  $('#team-go').addEventListener('click', installTeam);
  $('#team-cancel').addEventListener('click', () => $('#team-modal').close());

  applyView();

  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    office.update(dt);
    if (view === '3d' && r3d) r3d.render(now, dt);
    else office.render(now);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  setInterval(scheduleUi, 1000);

  const forceDemo = new URLSearchParams(location.search).has('demo');
  const live = !EMBED && location.protocol.startsWith('http') && await connectLive();
  if (!live || forceDemo) { if (!live) setMode('offline'); startDemo(); }
  renderThemes();
  renderCommandBar();
  scheduleUi();
}

boot().catch((err) => {
  console.error(err);
  document.body.insertAdjacentHTML('beforeend', `<p style="padding:16px;color:#f87171">Gagal memuat: ${esc(err.message)}</p>`);
});

