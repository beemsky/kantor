// Turns agent state into characters that walk to the right place and act it out.

import { World } from './world.js';

// A small branch office for each git worktree that has agents in it.
const ANNEX_MAP = [
  '############',
  '#P........P#',
  '#.D.D.D.D..#',
  '#..........#',
  '#..........#',
  '#####__#####',
];
const ANNEX_LEGEND = {
  '#': { type: 'wall' }, '.': { type: 'floor', variant: 'tile' }, D: { type: 'desk' }, P: { type: 'plant' }, _: { type: 'door' },
};
const ANNEX_SPOTS = { desks: [[2, 3, 'up'], [4, 3, 'up'], [6, 3, 'up'], [8, 3, 'up']], door: [[5, 5, 'up'], [6, 5, 'up']] };
import { drawCharacter, lookFor } from './characters.js';
import { crowdSlots } from './core/crowd.js';
import { fmtTokens, modelFamily, shortModel, totalTokens } from './core/models.js';
import { BRIEF_MS, briefingSpot, updateBriefings } from './core/briefing.js';
import { drawBackdrop2d } from './scenery2d.js';

const SPEED = 64;           // world px per second
const TALK_MS = 6500;       // how long the boss stands at a desk when handing out work
const STAY_MS = 9000;       // "thinking" keeps you where you were for this long
const CROWD_MS = 90000;     // group commands wear off after this long

export const FAMILY_COLORS = {
  opus: '#b48cff', sonnet: '#ff9d5c', haiku: '#5fd3c8', fable: '#ffd166', mythos: '#ffd166', other: '#a9b1c6',
};

export class Office {
  constructor(canvas, theme, t) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.tr = t;
    this.actors = new Map();
    this.agents = {};
    this.selected = null;
    this.hover = null;
    this.onSelect = null;
    this.displayNames = new Map();
    this.timeScale = 1;
    this.setTheme(theme);
    canvas.addEventListener('mousemove', (e) => { this.hover = this.pick(e); canvas.style.cursor = this.hover ? 'pointer' : 'default'; });
    canvas.addEventListener('mouseleave', () => { this.hover = null; });
    canvas.addEventListener('click', (e) => { const id = this.pick(e); this.select(id); this.onSelect?.(id); });
  }

  setTheme(theme) {
    this.theme = theme;
    this.world = new World(theme);
    this.world.id = 'main';
    this.world.renderStatic();
    this.buffer = document.createElement('canvas');
    this.buffer.width = this.world.pxW;
    this.buffer.height = this.world.pxH;
    this.seats = new Map();
    this.claims = new Map();
    if (this.crowd) { this.crowd.slots = new Map(); this.crowd.room = null; }
    this.meetings = new Map();
    this.buildAnnexes();
    for (const a of this.actors.values()) {
      a.look = lookFor(this.agents[a.id] || a.agent, theme);
      a.home = null;
      a.spot = null;
      a.worldId = this.targetWorldId(this.agents[a.id] || a.agent);
      a.path = null;
      a.goal = null;
      this.placeAt(a, this.agents[a.id]);
    }
  }

  // ---------- worktree branch offices ----------

  /** list: [{ id, branch, path }] for each worktree that should get its own room. */
  setAnnexes(list) {
    const sig = JSON.stringify(list.map((x) => x.id));
    if (sig === this.annexSig) return false;
    this.annexSig = sig;
    this.annexList = list;
    this.buildAnnexes();
    for (const a of this.actors.values()) {
      const wid = this.targetWorldId(a.agent);
      if (a.worldId !== wid) this.moveToWorld(a, wid);
    }
    return true;
  }

  buildAnnexes() {
    this.worlds = new Map([['main', this.world]]);
    (this.annexList || []).slice(0, 6).forEach((ax, i) => {
      const w = new World({
        ...this.theme, map: ANNEX_MAP, legend: ANNEX_LEGEND, spots: ANNEX_SPOTS, structures: [],
        rooms: [{ id: ax.id, name: ax.branch, rect: [0, 0, ANNEX_MAP[0].length - 1, ANNEX_MAP.length - 1] }],
      });
      w.id = ax.id;
      w.branch = ax.branch;
      w.worktreePath = ax.path;
      w.offset = { x: this.world.w + 2, y: i * (ANNEX_MAP.length + 2) };
      this.worlds.set(ax.id, w);
    });
    this.worldsVersion = (this.worldsVersion || 0) + 1;
  }

  targetWorldId(agent) {
    if (!agent?.inWorktree || !agent.worktree) return 'main';
    const id = 'wt:' + agent.worktree;
    return this.worlds?.has(id) ? id : 'main';
  }

  worldOf(a) {
    return this.worlds.get(a.worldId) || this.world;
  }

  moveToWorld(a, wid, place = false) {
    this.release(a);
    this.seats.delete(a.id);
    a.home = null;
    a.worldId = wid;
    const d = this.door(this.worldOf(a));
    a.x = d.x; a.y = d.y;
    a.path = null;
    a.goal = null;
    if (place) this.placeAt(a, a.agent);
  }

  select(id) { this.selected = id || null; }

  /** A speech bubble over an agent, e.g. the start of a reply. */
  say(id, text, ms = 6000) {
    const a = this.actors.get(id);
    if (!a || !text) return;
    const line = String(text).replace(/[#*_`>]+/g, '').replace(/\s+/g, ' ').trim();
    a.bubble = { text: line.length > 60 ? line.slice(0, 59) + '…' : line, until: performance.now() + ms, kind: 'speech' };
  }

  // ---------- state in ----------

  setAgents(agents, { initial = false } = {}) {
    this.agents = agents;
    this.computeDisplayNames();
    for (const agent of Object.values(agents)) {
      let a = this.actors.get(agent.id);
      if (!a) {
        a = this.spawn(agent);
        if (initial) this.placeAt(a, agent);
      }
      a.agent = agent;
      const wid = this.targetWorldId(agent);
      if (a.worldId !== wid) this.moveToWorld(a, wid, initial);
      if (agent.target !== a.lastTarget) { a.lastTarget = agent.target; a.targetSince = performance.now(); }
      if (agent.activity !== a.lastActivity) {
        a.prevActivity = a.lastActivity;
        a.lastActivity = agent.activity;
        a.activitySince = performance.now();
        this.onActivityChange(a, agent);
      }
    }
    for (const a of this.actors.values()) {
      if (!agents[a.id] && !a.leaving) { a.leaving = true; a.path = null; }
    }
  }

  computeDisplayNames() {
    const subs = Object.values(this.agents).filter((a) => a.kind !== 'orchestrator').map((a) => String(a.agentType || a.name).replace(/^(kantor|agent-office):/, ''));
    const names = [...new Set(subs)];
    let prefix = '';
    if (names.length >= 2) {
      const parts = names.map((n) => n.split('-'));
      if (parts.every((p) => p.length > 1 && p[0] === parts[0][0])) prefix = parts[0][0] + '-';
    }
    const count = new Map();
    for (const a of Object.values(this.agents).sort((x, y) => x.startedAt - y.startedAt)) {
      let name = a.kind === 'orchestrator' ? (a.name || 'Orchestrator') : String(a.agentType || a.name).replace(/^(kantor|agent-office):/, '');
      if (prefix && name.startsWith(prefix)) name = name.slice(prefix.length);
      const n = (count.get(name) || 0) + 1;
      count.set(name, n);
      this.displayNames.set(a.id, n > 1 ? `${name} #${n}` : name);
    }
  }

  displayName(id) { return this.displayNames.get(id) || this.agents[id]?.name || id; }

  spawn(agent) {
    const worldId = this.targetWorldId(agent);
    const door = this.door(this.worlds.get(worldId));
    const a = {
      id: agent.id, agent, worldId, look: lookFor(agent, this.theme),
      tile: { x: door.x, y: door.y }, x: door.x, y: door.y,
      path: null, goal: null, facing: 'up', pose: 'walk', seated: false,
      walkPhase: 0, home: null, spot: null, bubble: null, leaving: false,
      blinkAt: performance.now() + 1500 + Math.random() * 3000, spawnedAt: performance.now(),
    };
    this.actors.set(agent.id, a);
    return a;
  }

  placeAt(a, agent) {
    const d = this.desired(a, agent || a.agent);
    if (!d) return;
    a.tile = { x: d.x, y: d.y };
    a.x = d.x; a.y = d.y;
    a.goal = { x: d.x, y: d.y };
    a.path = [];
  }

  door(w = this.world) {
    const d = (w.spots.door || [[1, 1]])[0];
    return { x: d[0], y: d[1] };
  }

  onActivityChange(a, agent) {
    const now = performance.now();
    const say = (text, ms = 3500, kind = 'speech') => { a.bubble = { text, until: now + ms, kind }; };
    switch (agent.activity) {
      case 'listening': say(this.tr('bubble.newTask'), 4000); break;
      case 'waiting': say(this.tr('bubble.permission'), 60000, 'alert'); break;
      case 'done': say(this.tr(agent.kind === 'orchestrator' ? 'bubble.turnDone' : 'bubble.done'), 3000); break;
      case 'delegating': if (agent.detail) say(this.tr('bubble.delegate', { name: this.displayName(agent.target) || agent.detail }), 4500); break;
      case 'arriving': say(this.tr('bubble.hello'), 2500); break;
      default:
        if (a.bubble?.kind === 'alert') a.bubble = null;
    }
    if (agent.mood === 'error' && agent.moodUntil > Date.now()) say(this.tr('bubble.error'), 3000, 'alert');
  }

  // ---------- group commands (just for fun) ----------

  /** The character who gives the orders: the first orchestrator in the main office. */
  bossId() {
    const list = [...this.actors.values()].filter((a) => !a.leaving && (this.agents[a.id] || a.agent).kind === 'orchestrator');
    return (list.find((a) => a.worldId === 'main') || list[0])?.id || null;
  }

  /** kind: rapat | kumpul | baris | hormat | absen | joget | ngopi | bubar. Returns false when nobody is here. */
  startCrowd(kind, room = null, roomName = null) {
    const now = performance.now();
    const boss = this.bossId();
    if (kind === 'bubar') {
      const had = Boolean(this.crowd);
      this.crowd = null;
      if (had && boss) this.say(boss, this.tr('crowd.say.bubar'), 3000);
      for (const a of this.actors.values()) if (a.id !== boss && a.crowdBubble) { a.bubble = null; a.crowdBubble = false; }
      return had;
    }
    if (!this.actors.size) return false;
    this.crowd = { kind, room, until: now + CROWD_MS, slots: new Map(), sig: '', script: [] };
    const speaker = boss || [...this.actors.keys()][0];
    this.say(speaker, this.tr(kind === 'kumpul' && roomName ? 'crowd.say.kumpulDi' : `crowd.say.${kind}`, { room: roomName || '' }), 4000);
    if (kind === 'absen') {
      const order = this.crowdIds('main').filter((id) => id !== boss);
      order.forEach((id, i) => this.crowd.script.push({ at: now + 4500 + i * 1300, id, text: this.tr('crowd.present', { n: i + 1 }) }));
      if (boss) this.crowd.script.push({ at: now + 5200 + order.length * 1300, id: boss, text: this.tr('crowd.say.absenDone', { n: order.length + 1 }) });
    }
    return true;
  }

  crowdIds(worldId) {
    const boss = this.bossId();
    const ids = [...this.actors.values()]
      .filter((a) => !a.leaving && a.worldId === worldId && (this.agents[a.id] || a.agent).activity !== 'waiting')
      .map((a) => a.id)
      .sort((x, y) => (x === boss ? -1 : y === boss ? 1 : (this.displayName(x) || x).localeCompare(this.displayName(y) || y)));
    return ids;
  }

  crowdGrid(w) {
    const at = w.theme.activities?.delegating?.at;
    return { walkable: (x, y) => w.walkable(x, y), door: this.door(w), spots: w.spots, rooms: w.theme.rooms || [], meeting: at ? w.spots[at] : null };
  }

  /** Where this character stands for the current group command, or null. */
  crowdSlot(a, agent) {
    const c = this.crowd;
    if (!c || agent.activity === 'waiting') return null;
    const wid = a.worldId || 'main';
    const ids = this.crowdIds(wid);
    const sig = `${wid}|${ids.join(',')}`;
    if (!c.slots.has(sig)) {
      const w = this.worldOf(a);
      c.slots.set(sig, crowdSlots(c.kind, this.crowdGrid(w), ids, { room: wid === 'main' ? c.room : null, bossId: this.bossId() }));
    }
    const s = c.slots.get(sig).get(a.id);
    if (!s) return null;
    let pose = s.pose;
    if (pose === 'stand' && c.kind === 'rapat' && Math.floor(performance.now() / 4000 + a.id.length) % 5 === 0) pose = 'think';
    return { x: s.x, y: s.y, facing: s.facing, pose, seated: Boolean(s.seated), crowd: true };
  }

  /** The room in the main office where the group ends up, for the 3D camera. */
  crowdRoom() {
    if (!this.crowd) return null;
    const id = this.crowdIds('main')[0];
    const a = id && this.actors.get(id);
    const s = a && this.crowdSlot(a, this.agents[a.id] || a.agent);
    return s ? this.world.roomAt(s.x, s.y)?.id || null : null;
  }

  tickCrowd(now) {
    const c = this.crowd;
    if (!c) return;
    if (now > c.until) { this.startCrowd('bubar'); return; }
    while (c.script.length && now >= c.script[0].at) {
      const step = c.script.shift();
      const a = this.actors.get(step.id);
      if (a) { a.bubble = { text: step.text, until: now + 2600, kind: 'speech' }; a.crowdBubble = true; }
    }
  }

  // ---------- where should this agent be ----------

  homeFor(a, agent) {
    if (a.home) return a.home;
    const w = this.worldOf(a);
    const sp = w.spots;
    const list = agent.kind === 'orchestrator' && sp.boss?.length ? sp.boss : sp.desks || [];
    const taken = new Set([...this.seats.entries()]
      .filter(([id]) => (this.actors.get(id)?.worldId || 'main') === (a.worldId || 'main'))
      .map(([, s]) => `${s[0]},${s[1]}`));
    let seat = list.find((s) => !taken.has(`${s[0]},${s[1]}`));
    if (!seat) {
      const spare = sp.lounge?.length ? sp.lounge : list;
      seat = spare[taken.size % spare.length];
    }
    this.seats.set(a.id, seat);
    a.home = seat;
    return seat;
  }

  claim(zone, a) {
    const spots = this.worldOf(a).spots[zone];
    if (!spots?.length) return null;
    if (a.spot && a.spot.zone === zone) return a.spot.s;
    this.release(a);
    const key = `${a.worldId || 'main'}:${zone}`;
    const used = this.claims.get(key) || new Map();
    this.claims.set(key, used);
    const busy = new Set(used.values());
    let idx = spots.findIndex((_, i) => !busy.has(i));
    if (idx < 0) idx = (a.id.length + used.size) % spots.length;
    used.set(a.id, idx);
    a.spot = { zone, key, s: spots[idx], at: performance.now() };
    return spots[idx];
  }

  release(a) {
    if (!a.spot) return;
    this.claims.get(a.spot.key)?.delete(a.id);
    a.spot = null;
  }

  desired(a, agent) {
    const now = performance.now();
    const w = this.worldOf(a);
    if (a.leaving) {
      this.release(a);
      const d = this.door(w);
      return { x: d.x, y: d.y, facing: 'down', pose: 'walk' };
    }
    const c = this.crowdSlot(a, agent);
    if (c) { this.release(a); return c; }
    const acts = this.theme.activities;
    const map = acts[agent.activity] || acts.idle;
    let zone = map.zone;
    let pose = map.pose;
    const home = this.homeFor(a, agent);
    const slot = briefingSpot(this.meetings, a.id, now);
    if (slot !== null) {
      const s = w.spots[acts.delegating.at]?.[slot];
      if (s) {
        this.release(a);
        return { x: s[0], y: s[1], facing: s[2] || 'down', pose: slot === 0 ? 'talk' : 'sit', seated: Boolean(s[3]) };
      }
    }
    if (zone === 'stay') {
      zone = a.spot && now - a.spot.at < STAY_MS ? a.spot.zone : 'home';
    }
    if (zone === 'target') {
      const target = agent.target && this.actors.get(agent.target);
      if (target && target.worldId === a.worldId && now - (a.targetSince || 0) < TALK_MS && !target.leaving) {
        this.release(a);
        const th = this.homeFor(target, target.agent);
        for (const dx of [-1, 1]) {
          if (w.walkable(th[0] + dx, th[1])) {
            return { x: th[0] + dx, y: th[1], facing: dx < 0 ? 'right' : 'left', pose: 'talk' };
          }
        }
        return { x: th[0], y: th[1] + 1, facing: 'up', pose: 'talk' };
      }
      zone = 'home';
      pose = agent.target ? 'sit' : 'phone';
    }
    if (zone === 'home') {
      this.release(a);
      const seated = true;
      return { x: home[0], y: home[1], facing: home[2] || 'up', pose, seated, home: true };
    }
    const s = this.claim(zone, a);
    if (!s) return { x: home[0], y: home[1], facing: home[2] || 'up', pose, seated: true, home: true };
    return { x: s[0], y: s[1], facing: s[2] || 'down', pose, seated: Boolean(s[3]) };
  }

  // ---------- briefings ----------

  updateMeetings(now) {
    const d = this.theme.activities.delegating;
    const spots = d?.at ? this.world.spots[d.at] : null;
    if (!spots || spots.length < 2) return;
    updateBriefings(this.meetings, this.actors, this.agents, now, {
      // demo playback runs faster than real time, so the meeting does too
      ms: (d.ms || BRIEF_MS) / Math.min(this.timeScale, 3),
      slots: spots.length - 1,
      canMeet: (worldId) => (this.worlds.get(worldId)?.spots[d.at]?.length || 0) >= 2,
    });
  }

  // ---------- simulation ----------

  update(dt) {
    const now = performance.now();
    let serverBusy = 0;
    let planning = 0;
    let lounge = 0;
    for (const w of this.worlds.values()) w.screens.clear();
    this.tickCrowd(now);
    this.updateMeetings(now);
    for (const a of [...this.actors.values()]) {
      const agent = this.agents[a.id] || a.agent;
      const w = this.worldOf(a);
      const d = this.desired(a, agent);
      if (!a.goal || a.goal.x !== d.x || a.goal.y !== d.y) {
        a.goal = { x: d.x, y: d.y };
        const from = { x: Math.round(a.x), y: Math.round(a.y) };
        a.path = w.path(from, a.goal);
        if (a.path === null) { a.x = d.x; a.y = d.y; a.path = []; }
      }
      if (a.path && a.path.length) {
        const next = a.path[0];
        const dx = next.x - a.x;
        const dy = next.y - a.y;
        const dist = Math.hypot(dx, dy);
        const stepLen = (SPEED / w.T) * dt * Math.min(this.timeScale, 3);
        a.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
        if (dist <= stepLen) { a.x = next.x; a.y = next.y; a.path.shift(); }
        else { a.x += (dx / dist) * stepLen; a.y += (dy / dist) * stepLen; }
        a.walkPhase += dt * 4 * Math.min(this.timeScale, 3);
        a.pose = 'walk';
        a.seated = false;
      } else {
        a.facing = d.facing;
        a.pose = d.pose;
        a.seated = Boolean(d.seated);
        if (a.leaving) { this.release(a); this.seats.delete(a.id); this.actors.delete(a.id); continue; }
        if (d.home && agent.kind !== 'orchestrator') {
          const map = this.theme.activities[agent.activity] || {};
          const mode = agent.activity === 'waiting' ? 'wait' : map.screen || (agent.activity === 'thinking' ? 'idle' : null);
          if (mode || agent.status === 'active') w.screens.set(`${d.x},${d.y}`, mode || 'idle');
        }
        if (w === this.world) {
          if (a.spot?.zone === 'server') serverBusy++;
          if (a.spot?.zone === 'whiteboard') planning++;
          if (a.spot?.zone === 'lounge') lounge++;
        }
      }
      if (now > a.blinkAt + 140) a.blinkAt = now + 2000 + Math.random() * 4000;
      if (a.bubble && now > a.bubble.until) a.bubble = null;
    }
    this.world.load.server = serverBusy;
    this.world.load.lounge = lounge;
    this.world.load.whiteboard = Math.min(1, this.world.load.whiteboard + (planning ? dt * 0.1 : -dt * 0.02));
    if (this.world.load.whiteboard < 0) this.world.load.whiteboard = 0;
  }

  // ---------- drawing ----------

  layout() {
    const c = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.max(1, Math.round(c.clientWidth * dpr));
    const ch = Math.max(1, Math.round(c.clientHeight * dpr));
    if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    const fit = Math.min(cw / this.world.pxW, ch / this.world.pxH);
    const scale = fit >= 4 ? Math.floor(fit) : fit;
    const ox = Math.round((cw - this.world.pxW * scale) / 2);
    const oy = Math.round((ch - this.world.pxH * scale) / 2);
    this.view = { scale, ox, oy, dpr };
    return this.view;
  }

  toScreen(wx, wy) {
    const v = this.view;
    return { x: v.ox + wx * v.scale, y: v.oy + wy * v.scale };
  }

  pick(e) {
    if (!this.view) return null;
    const rect = this.canvas.getBoundingClientRect();
    const T = this.world.T;
    return this.pickAt((e.clientX - rect.left) * this.view.dpr, (e.clientY - rect.top) * this.view.dpr,
      (a) => (a.worldId && a.worldId !== 'main' ? null : this.toScreen(a.x * T + T / 2, (a.y + 1) * T - 10)), 14 * this.view.scale);
  }

  /** Nearest actor to a canvas pixel, given a projection of each actor's body centre. */
  pickAt(px, py, project, radius) {
    let best = null;
    let bestD = Infinity;
    for (const a of this.actors.values()) {
      const s = project(a);
      if (!s) continue;
      const d = Math.hypot(s.x - px, s.y - py);
      if (d < radius && d < bestD) { best = a.id; bestD = d; }
    }
    return best;
  }

  render(t) {
    const { g } = this;
    const v = this.layout();
    const T = this.world.T;
    const b = this.buffer.getContext('2d');
    b.imageSmoothingEnabled = false;
    b.clearRect(0, 0, this.buffer.width, this.buffer.height);
    b.drawImage(this.world.staticLayer, 0, 0);

    const list = this.world.drawables(t);
    for (const a of this.actors.values()) {
      if (a.worldId && a.worldId !== 'main') continue;
      const fx = a.x * T + T / 2;
      const fy = (a.y + 1) * T - 1;
      const sel = a.id === this.selected || a.id === this.hover;
      const onSeat = this.world.cell(Math.round(a.x), Math.round(a.y)).seat;
      list.push({
        y: fy + (onSeat ? 1 : 0),
        draw: (gg) => {
          if (sel) { gg.fillStyle = 'rgba(255,230,120,0.45)'; gg.fillRect(Math.round(fx) - 7, Math.round(fy) - 1, 14, 3); }
          drawCharacter(gg, fx, fy, a.look, { facing: a.facing, pose: a.pose, seated: a.seated, t, walkPhase: a.walkPhase, blink: performance.now() > a.blinkAt });
        },
      });
    }
    list.sort((p, q) => p.y - q.y);
    for (const d of list) d.draw(b);

    drawBackdrop2d(g, this.canvas.width, this.canvas.height, this.theme, t);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.buffer, v.ox, v.oy, this.world.pxW * v.scale, this.world.pxH * v.scale);
    this.drawOverlays(t);
  }

  head2d(a) {
    if (a.worldId && a.worldId !== 'main') return null;
    const T = this.world.T;
    return this.toScreen(a.x * T + T / 2, (a.y + 1) * T - 23 + (a.seated ? 3 : 0));
  }

  /** Names, model/token chips and speech bubbles. `project(actor)` gives the head position in canvas pixels. */
  drawOverlays(t, opts = {}) {
    const g = opts.g || this.g;
    const v = opts.view || this.view;
    const project = opts.project || ((a) => this.head2d(a));
    this.overlayG = g;
    this.overlayView = v;
    const fs = Math.round(Math.max(11 * v.dpr, 4.6 * v.scale));
    const font = (px, bold) => `${bold ? '600 ' : ''}${px}px "Silkscreen", "JetBrains Mono", ui-monospace, monospace`;
    // Bottom-most characters label first; later labels move up if they would overlap.
    const sorted = [...this.actors.values()].sort((p, q) => q.y - p.y);
    const placed = [];
    const free = (x, y, w, h) => !placed.some((r) => x < r.x + r.w && x + w > r.x && y < r.y + r.h && y + h > r.y);
    for (const a of sorted) {
      const agent = this.agents[a.id] || a.agent;
      if (!agent) continue;
      const head = project(a);
      if (!head) continue;
      const focus = a.id === this.selected || a.id === this.hover;
      const name = this.displayName(a.id);
      const model = shortModel(agent.model);
      const tok = totalTokens(agent.tokens);
      // Names only, so the scene stays calm; model and tokens appear for the character you point at.
      const chip = focus || this.fullLabels ? [model, tok ? fmtTokens(tok) : null].filter(Boolean).join(' · ') : '';

      g.textAlign = 'center';
      g.textBaseline = 'bottom';
      g.font = font(fs, true);
      let y = head.y - 2 * v.dpr;
      g.font = font(Math.round(fs * 0.86));
      const blockW = Math.max(g.measureText(chip).width + 8 * v.dpr, (g.font = font(fs, true), g.measureText(name).width));
      const blockH = (chip ? fs * 1.15 + v.dpr : 0) + fs + 2 * v.dpr;
      let tries = 0;
      while (!free(head.x - blockW / 2, y - blockH, blockW, blockH) && tries++ < 8) y -= fs;
      placed.push({ x: head.x - blockW / 2, y: y - blockH, w: blockW, h: blockH });
      if (chip) {
        g.font = font(Math.round(fs * 0.86));
        const w = g.measureText(chip).width + 8 * v.dpr;
        const h = fs * 1.15;
        const fam = modelFamily(agent.model) || 'other';
        g.fillStyle = 'rgba(16,16,24,0.78)';
        roundRect(g, head.x - w / 2, y - h, w, h, 3 * v.dpr); g.fill();
        g.fillStyle = FAMILY_COLORS[fam] || FAMILY_COLORS.other;
        g.fillText(chip, head.x, y - h * 0.12);
        y -= h + 1 * v.dpr;
      }
      g.font = font(fs, true);
      const nw = g.measureText(name).width;
      g.fillStyle = 'rgba(0,0,0,0.55)';
      g.fillText(name, head.x + 1 * v.dpr, y + 1 * v.dpr);
      g.fillStyle = focus ? '#ffe680' : agent.kind === 'orchestrator' ? '#ffd8a8' : '#ffffff';
      g.fillText(name, head.x, y);
      y -= fs + 3 * v.dpr;

      const bubble = this.bubbleFor(a, agent, t);
      if (bubble) this.drawBubble(head.x, y, bubble, fs, font, Math.max(nw, 20));
    }
  }

  bubbleFor(a, agent, t) {
    if (a.bubble) return a.bubble;
    const dots = '.'.repeat(1 + (Math.floor(t / 400) % 3));
    if (a.pose === 'walk') return null;
    if (agent.activity === 'thinking') return { text: dots, kind: 'thought' };
    if (agent.activity === 'idle' && agent.kind === 'orchestrator') return null;
    if (a.id === this.hover || a.id === this.selected) {
      const label = this.tr(`act.${agent.activity}`);
      return { text: agent.detail && agent.activity !== 'done' ? `${label}: ${agent.detail}` : label, kind: 'info' };
    }
    return null;
  }

  drawBubble(x, y, b, fs, font, _minW) {
    const g = this.overlayG;
    const v = this.overlayView;
    const pad = 4 * v.dpr;
    g.font = font(Math.round(fs * 0.95));
    const text = b.text.length > 46 ? b.text.slice(0, 45) + '…' : b.text;
    const w = Math.max(g.measureText(text).width + pad * 2, 22 * v.dpr);
    const h = fs * 1.5;
    const top = y - h - 5 * v.dpr;
    const colors = {
      speech: ['#fffdf5', '#1d1b24'], thought: ['#eef1f8', '#4c5466'],
      alert: ['#ffd84d', '#3a2a00'], info: ['rgba(20,22,34,0.92)', '#e9ecf5'],
    }[b.kind] || ['#fffdf5', '#1d1b24'];
    g.fillStyle = colors[0];
    roundRect(g, x - w / 2, top, w, h, 4 * v.dpr); g.fill();
    if (b.kind === 'thought') {
      g.beginPath(); g.arc(x - 2 * v.dpr, top + h + 3 * v.dpr, 2 * v.dpr, 0, Math.PI * 2); g.fill();
    } else {
      g.beginPath();
      g.moveTo(x - 4 * v.dpr, top + h - 1);
      g.lineTo(x, top + h + 5 * v.dpr);
      g.lineTo(x + 4 * v.dpr, top + h - 1);
      g.fill();
    }
    g.fillStyle = colors[1];
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, x, top + h / 2 + 1);
    g.textBaseline = 'bottom';
  }
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
