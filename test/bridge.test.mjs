// Starts a real bridge on a spare port with a fake `claude`, then drives its HTTP API.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const home = mkdtempSync(join(tmpdir(), 'ao-home-'));
const project = mkdtempSync(join(tmpdir(), 'ao-proj-'));
const port = 17000 + Math.floor(Math.random() * 2000);
const base = `http://127.0.0.1:${port}`;
let child;
let token;

const api = (path, body) => fetch(base + path, {
  method: body ? 'POST' : 'GET',
  headers: { 'content-type': 'application/json', 'x-kantor-token': token },
  body: body ? JSON.stringify(body) : undefined,
}).then(async (r) => ({ status: r.status, body: await r.json() }));

before(async () => {
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: project });
  mkdirSync(join(project, 'src', 'auth'), { recursive: true });
  writeFileSync(join(project, 'src', 'auth', 'login.ts'), 'export {}\n');
  execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'add', '.'], { cwd: project });
  execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'init'], { cwd: project });
  execFileSync('git', ['worktree', 'add', '-q', '-b', 'feature/login', join(project, '.claude', 'worktrees', 'agent-1')], { cwd: project });
  child = spawn(process.execPath, [join(root, 'bridge/server.mjs'), '--port', String(port)], {
    env: { ...process.env, KANTOR_HOME: home, KANTOR_CLAUDE: join(root, 'test/fixtures/fake-claude.mjs') },
    stdio: 'ignore',
  });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(base + '/api/health')).ok) break; } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  token = readFileSync(join(home, 'token'), 'utf8').trim();
});

after(() => child?.kill());

test('control API needs the token', async () => {
  const r = await fetch(base + '/api/run', { method: 'POST', body: '{}' });
  assert.equal(r.status, 401);
  const page = await (await fetch(base + '/')).text();
  assert.ok(page.includes(`content="${token}"`), 'page carries the token');
});

test('project with a worktree, and file touches land in it', async () => {
  const r = await api('/api/projects', { path: project });
  assert.equal(r.status, 200);
  const wt = join(project, '.claude', 'worktrees', 'agent-1');
  await fetch(base + '/hook', { method: 'POST', body: JSON.stringify({ hook_event_name: 'SubagentStart', session_id: 's1', cwd: project, agent_id: 'a1', agent_type: 'backend-dev' }) });
  await fetch(base + '/hook', { method: 'POST', body: JSON.stringify({ hook_event_name: 'PreToolUse', session_id: 's1', cwd: wt, agent_id: 'a1', agent_type: 'backend-dev', tool_name: 'Edit', tool_input: { file_path: join(wt, 'src/auth/login.ts') } }) });
  await new Promise((res) => setTimeout(res, 300));
  const projects = (await api('/api/projects')).body;
  const p = projects.find((x) => x.root.toLowerCase() === project.toLowerCase() || x.name === project.split(/[\\/]/).pop());
  assert.ok(p, 'project listed');
  assert.equal(p.worktrees.length, 2);
  assert.equal(p.worktrees[1].branch, 'feature/login');
  assert.equal(p.touches.at(-1).file, 'src/auth/login.ts');
  assert.equal(p.touches.at(-1).branch, 'feature/login');
  assert.ok(p.folders.some((f) => f.name === 'src'));
  const state = (await api('/api/state')).body;
  assert.equal(state.agents.find((a) => a.id === 'a1').branch, 'feature/login');
});

test('hire an agent: draft then save', async () => {
  const d = await api('/api/agents/draft', { description: 'reviewer untuk perubahan API publik', project });
  assert.equal(d.status, 200, JSON.stringify(d.body));
  assert.equal(d.body.agent.name, 'api-reviewer');
  assert.match(d.body.markdown, /^---\nname: api-reviewer\n/);
  const s = await api('/api/agents/save', { project, scope: 'project', markdown: d.body.markdown });
  assert.equal(s.status, 200, JSON.stringify(s.body));
  assert.ok(existsSync(join(project, '.claude', 'agents', 'api-reviewer.md')));
  const again = await api('/api/agents/save', { project, scope: 'project', markdown: d.body.markdown });
  assert.equal(again.status, 409);
  const defs = (await api(`/api/agents?project=${encodeURIComponent(project)}`)).body;
  assert.ok(defs.some((x) => x.name === 'api-reviewer' && x.scope === 'project'));
  assert.ok(!defs.some((x) => x.scope === 'plugin'), 'the built-in team is not loaded on its own');
});

test('hire an agent around existing skills', async () => {
  mkdirSync(join(project, '.claude', 'skills', 'bug-hunter'), { recursive: true });
  writeFileSync(join(project, '.claude', 'skills', 'bug-hunter', 'SKILL.md'), '---\nname: bug-hunter\ndescription: Diagnosis berbasis bukti saat tes gagal\n---\nbody\n');
  const skills = (await api(`/api/skills?project=${encodeURIComponent(project)}`)).body;
  assert.ok(skills.some((s) => s.name === 'bug-hunter' && s.scope === 'project'));
  const d = await api('/api/agents/draft', { project, skills: ['bug-hunter'] });
  assert.equal(d.status, 200, JSON.stringify(d.body));
  assert.match(d.body.markdown, /\nskills:\n  - bug-hunter\n/);
});

test('install the built-in team or a team kit, never overwriting', async () => {
  const kit = mkdtempSync(join(tmpdir(), 'ao-kit-'));
  mkdirSync(join(kit, 'team-kit', '.claude', 'agents'), { recursive: true });
  writeFileSync(join(kit, 'team-kit', '.claude', 'agents', 'auditor.md'), '---\nname: auditor\ndescription: Audit read-only\nmodel: opus\nskills:\n  - style-review\n---\nAudit.\n');
  writeFileSync(join(kit, 'team-kit', '.claude', 'agents', 'api-reviewer.md'), '---\nname: api-reviewer\ndescription: dari kit\n---\nx\n');
  const pv = await api('/api/team/preview', { source: kit, project });
  assert.equal(pv.status, 200, JSON.stringify(pv.body));
  assert.deepEqual(pv.body.agents.map((a) => a.name).sort(), ['api-reviewer', 'auditor']);
  assert.ok(pv.body.agents.find((a) => a.name === 'api-reviewer').exists);
  assert.deepEqual(pv.body.agents.find((a) => a.name === 'auditor').missingSkills, ['style-review']);
  const r = await api('/api/team/install', { source: kit, project });
  assert.deepEqual(r.body.installed, ['auditor']);
  assert.deepEqual(r.body.skipped, ['api-reviewer']);
  assert.match(readFileSync(join(project, '.claude', 'agents', 'api-reviewer.md'), 'utf8'), /API publik/i, 'the project file was kept');

  const b = await api('/api/team/install', { source: 'builtin', project, names: ['researcher', 'tester'] });
  assert.deepEqual(b.body.installed.sort(), ['researcher', 'tester']);
  assert.ok(existsSync(join(project, '.claude', 'agents', 'researcher.md')));
});

test('make a theme: draft, repair, save, list', async () => {
  const d = await api('/api/themes/draft', { description: 'pabrik roti dengan oven dan konveyor' });
  assert.equal(d.status, 200, JSON.stringify(d.body));
  assert.equal(d.body.theme.name, 'Pabrik Roti');
  assert.ok(d.body.warnings.length >= 1, 'repaired the short row');
  const s = await api('/api/themes/save', { theme: d.body.theme });
  assert.equal(s.body.id, 'pabrik-roti');
  const list = (await api('/api/themes')).body;
  assert.ok(list.some((t) => t.id === 'pabrik-roti' && t.source === 'user'));
  assert.equal((await api('/api/themes/pabrik-roti')).body.name, 'Pabrik Roti');
});

test('start a session from the office and queue a prompt for a running one', async () => {
  const r = await api('/api/run', { project, prompt: 'tambahkan tes login', mode: 'acceptEdits' });
  assert.equal(r.status, 200);
  await new Promise((res) => setTimeout(res, 900));
  const run = (await api('/api/state')).body.runs.find((x) => x.id === r.body.id);
  assert.equal(run.status, 'done');
  assert.equal(run.sessionId, 'fake-session-1');

  const q = await api('/api/send', { sessionId: 's1', text: 'cek juga logout' });
  assert.equal(q.body.queued, 1);
  const got = (await api('/api/inbox?session=s1')).body;
  assert.equal(got.prompts[0].text, 'cek juga logout');
  assert.equal((await api('/api/inbox?session=s1')).body.prompts.length, 0);
});

test('conversation: prompts from the office, replies and agent reports', async () => {
  const hook = (o) => fetch(base + '/hook', { method: 'POST', body: JSON.stringify({ session_id: 's2', cwd: project, ...o }) });
  await api('/api/send', { sessionId: 's2', text: 'jelaskan arsitekturnya' });
  // the mod submits it, so Claude Code reports the same prompt: it must not appear twice
  await hook({ hook_event_name: 'UserPromptSubmit', prompt: 'jelaskan arsitekturnya' });
  await hook({ hook_event_name: 'SubagentStop', agent_id: 'x9', agent_type: 'researcher', last_assistant_message: 'Laporan riset: tiga opsi.' });
  await hook({ hook_event_name: 'Stop', last_assistant_message: 'Arsitekturnya **tiga lapis**.' });
  const chat = (await api('/api/state')).body.chat.s2;
  assert.deepEqual(chat.map((e) => e.role), ['user', 'agent', 'assistant']);
  assert.equal(chat[0].via, 'office');
  assert.equal(chat[2].text, 'Arsitekturnya **tiga lapis**.');
});
