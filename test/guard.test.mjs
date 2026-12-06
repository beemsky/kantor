import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { allowedHosts, hostAllowed, MODEL_RE, originAllowed, RESUME_RE, safeId, transcriptAllowed, winShellArg } from '../bridge/guard.mjs';
import { applyHook, createStore } from '../web/js/core/reducer.js';

test('only loopback Host names are answered (DNS rebinding)', () => {
  const ok = allowedHosts(7777);
  assert.ok(hostAllowed('127.0.0.1:7777', ok));
  assert.ok(hostAllowed('localhost:7777', ok));
  assert.ok(hostAllowed('[::1]:7777', ok));
  assert.ok(!hostAllowed('evil.example:7777', ok));
  assert.ok(!hostAllowed('127.0.0.1:7778', ok));
  assert.ok(!hostAllowed(undefined, ok));
});

test('Origin must be the office itself when a browser sends one', () => {
  const ok = allowedHosts(7777);
  assert.ok(originAllowed(undefined, ok));
  assert.ok(originAllowed('http://127.0.0.1:7777', ok));
  assert.ok(!originAllowed('http://evil.example:7777', ok));
  assert.ok(!originAllowed('null', ok));
});

test('model and resume values cannot carry shell syntax', () => {
  for (const good of ['opus', 'claude-sonnet-5-5', 'claude-opus-5-5[1m]']) assert.ok(MODEL_RE.test(good), good);
  for (const bad of ['x & calc', 'opus;rm', 'a|b', '$(id)', '']) assert.ok(!MODEL_RE.test(bad), bad);
  assert.ok(RESUME_RE.test('0d8f2c4e-1a2b-4c3d-9e8f-001122334455'));
  assert.ok(!RESUME_RE.test('abc & calc'));
});

test('Windows shell arguments are quoted or refused', () => {
  assert.equal(winShellArg('--plugin-dir'), '--plugin-dir');
  assert.equal(winShellArg('C:\\Program Files (x86)\\kantor'), '"C:\\Program Files (x86)\\kantor"');
  for (const bad of ['x & calc', 'a|b', 'a>b', '%PATH%', 'a"b', 'x^y', 'line\nbreak']) assert.throws(() => winShellArg(bad), bad);
});

test('hook ids cannot reach Object.prototype', () => {
  assert.ok(safeId('0d8f2c4e-1a2b'));
  assert.ok(safeId(undefined));
  for (const bad of ['__proto__', 'constructor', 'prototype', 'main:__proto__', 'a b', 'x'.repeat(300)]) assert.ok(!safeId(bad), bad);
  const s = createStore();
  applyHook(s, { hook_event_name: 'PreToolUse', session_id: 's', agent_id: '__proto__', tool_name: 'Read', tool_input: {} });
  assert.equal(({}).activity, undefined, 'Object.prototype untouched');
  assert.equal(({}).toolCount, undefined);
});

test('transcripts are read only from Claude Code\'s own folder', () => {
  const home = join('/', 'home', 'u');
  assert.ok(transcriptAllowed(join(home, '.claude', 'projects', 'p', 's.jsonl'), { home }));
  assert.ok(!transcriptAllowed(join(home, '.ssh', 'id_ed25519'), { home }));
  assert.ok(!transcriptAllowed(join(home, '.claude', 'settings.json'), { home }));
  assert.ok(!transcriptAllowed(join(home, '.claude', '..', 'notes.jsonl'), { home }));
  assert.ok(transcriptAllowed(join('/', 'cfg', 'projects', 'x.jsonl'), { home, configDir: join('/', 'cfg') }));
});
