// Plays a scripted run through the same reducer the bridge uses, and fakes the project
// data (worktrees, folders, touched files) the bridge would report.

import { applyHook, applyUsage, createStore, pruneDone, setRoster } from './core/reducer.js';
import { activityForTool } from './core/activities.js';
import { buildScenario, normalizeRoster } from './core/scenario.js';
import { chatFromHook } from './core/chat.js';

const ROOT = '/demo/project';
const FOLDERS = [
  { name: 'src', dir: true, files: 14, children: ['auth/', 'api/', 'ui/', 'cart/'] },
  { name: 'test', dir: true, files: 9, children: ['auth/', 'integration/'] },
  { name: 'docs', dir: true, files: 6, children: ['auth/', 'riset/', 'desain/'] },
  { name: 'deploy', dir: true, files: 4, children: [] },
  { name: 'config', dir: true, files: 3, children: ['tls/'] },
  { name: 'README.md', dir: false },
  { name: 'CHANGELOG.md', dir: false },
];

export class DemoRunner {
  constructor({ roster = [], onChange, mainName }) {
    this.roster = roster;
    this.onChange = onChange;
    this.mainName = mainName;
    this.speed = 1;
    this.running = false;
    this.round = 0;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.store = createStore();
    if (this.mainName) this.store.mainName = this.mainName;
    setRoster(this.store, normalizeRoster(this.roster));
    this.project = { root: ROOT, name: 'demo-project', isGit: true, worktrees: [{ path: ROOT, branch: 'main', main: true }], folders: FOLDERS, touches: [], heat: {} };
    this.nextRound();
    this.last = performance.now();
    this.timer = setInterval(() => this.tick(), 50);
  }

  stop() {
    this.running = false;
    clearInterval(this.timer);
  }

  nextRound() {
    this.round++;
    const { events } = buildScenario(this.roster, { sessionId: `demo-${this.round}`, seed: this.round * 13 + 1 });
    this.events = events;
    this.idx = 0;
    this.clock = 0;
  }

  tag(a) {
    if (!a?.cwd) return;
    a.project = ROOT;
    const inWt = a.cwd.includes('/.claude/worktrees/');
    a.inWorktree = inWt;
    a.worktree = inWt ? a.cwd : ROOT;
    a.branch = inWt ? `agent/${a.cwd.split('/').pop()}` : 'main';
    if (inWt && !this.project.worktrees.some((w) => w.path === a.cwd)) {
      this.project.worktrees.push({ path: a.cwd, branch: a.branch, main: false });
    }
  }

  touch(p) {
    if (p.hook_event_name !== 'PreToolUse' || !p.tool_input?.file_path) return;
    if (!/^(Read|Edit|Write|MultiEdit)$/.test(p.tool_name)) return;
    const file = p.tool_input.file_path;
    const top = file.includes('/') ? file.split('/')[0] + '/' : file;
    const act = activityForTool(p.tool_name);
    const inWt = (p.cwd || '').includes('/.claude/worktrees/');
    this.project.touches.push({ file, top, agentId: p.agent_id || `main:${p.session_id}`, act, ts: Date.now(), branch: inWt ? `agent/${p.cwd.split('/').pop()}` : 'main', worktree: p.cwd || ROOT });
    if (this.project.touches.length > 120) this.project.touches.shift();
    this.project.heat[top] = (this.project.heat[top] || 0) + (act === 'coding' ? 3 : 1);
  }

  tick() {
    const now = performance.now();
    this.clock += (now - this.last) * this.speed;
    this.last = now;
    const logs = [];
    const chat = [];
    let changed = false;
    while (this.idx < this.events.length && this.events[this.idx].at <= this.clock) {
      const e = this.events[this.idx++];
      const wall = Date.now();
      if (e.hook) {
        const r = applyHook(this.store, e.hook, wall);
        logs.push(...r.logs);
        for (const id of r.changed) this.tag(this.store.agents[id]);
        this.touch(e.hook);
        const c = chatFromHook(e.hook);
        if (c) chat.push({ ...c, sessionId: e.hook.session_id, ts: wall });
      } else {
        applyUsage(this.store, e.usage.agentId, e.usage, wall);
      }
      changed = true;
    }
    if (pruneDone(this.store, Date.now(), 60_000 / this.speed).length) changed = true;
    if (changed) this.onChange(this.store, logs, this.project, chat);
    if (this.idx >= this.events.length && this.clock > (this.events.at(-1)?.at || 0) + 3000) {
      this.project.worktrees = this.project.worktrees.slice(0, 1);
      this.nextRound();
    }
  }
}
