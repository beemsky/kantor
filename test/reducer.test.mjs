import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyHook, applyUsage, createStore, pruneDone, setRoster } from '../web/js/core/reducer.js';
import { activityForTool, guessRole } from '../web/js/core/activities.js';
import { shortModel, fmtTokens } from '../web/js/core/models.js';
import { buildScenario } from '../web/js/core/scenario.js';

const base = { session_id: 's1', cwd: '/p' };

test('tools map to activities', () => {
  assert.equal(activityForTool('Edit'), 'coding');
  assert.equal(activityForTool('WebSearch'), 'research');
  assert.equal(activityForTool('Grep'), 'reading');
  assert.equal(activityForTool('Bash'), 'terminal');
  assert.equal(activityForTool('PowerShell'), 'terminal');
  assert.equal(activityForTool('Agent'), 'delegating');
  assert.equal(activityForTool('TodoWrite'), 'planning');
  assert.equal(activityForTool('SomethingNew'), 'thinking');
});

test('model names shorten', () => {
  assert.equal(shortModel('claude-sonnet-4-5-20250929'), 'Sonnet 4.5');
  assert.equal(shortModel('claude-opus-4-20250514'), 'Opus 4');
  assert.equal(shortModel('claude-3-5-haiku-20241022'), 'Haiku 3.5');
  assert.equal(shortModel('claude-fable-5-2'), 'Fable 5.2');
  assert.equal(shortModel('opus'), 'Opus');
  assert.equal(shortModel('inherit'), null);
  assert.equal(fmtTokens(1234), '1.2k');
  assert.equal(fmtTokens(2_500_000), '2.50M');
});

test('roles are guessed from names', () => {
  assert.equal(guessRole('riset'), 'research');
  assert.equal(guessRole('backend-dev'), 'coder');
  assert.equal(guessRole('payment-verifier'), 'tester');
  assert.equal(guessRole('docs-writer'), 'docs');
});

test('subagent lifecycle', () => {
  const s = createStore();
  setRoster(s, [{ name: 'riset', model: 'fable', color: 'cyan' }]);
  applyHook(s, { ...base, hook_event_name: 'UserPromptSubmit', prompt: 'hi' });
  assert.equal(s.agents['main:s1'].activity, 'listening');

  applyHook(s, { ...base, hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_input: { subagent_type: 'riset' } });
  applyHook(s, { ...base, hook_event_name: 'SubagentStart', agent_id: 'a1', agent_type: 'riset' });
  const sub = s.agents.a1;
  assert.equal(sub.kind, 'subagent');
  assert.equal(sub.model, 'fable');
  assert.equal(sub.color, 'cyan');
  assert.equal(s.agents['main:s1'].target, 'a1');

  applyHook(s, { ...base, hook_event_name: 'PreToolUse', agent_id: 'a1', agent_type: 'riset', tool_name: 'WebSearch', tool_input: { query: 'pkce' } });
  assert.equal(sub.activity, 'research');
  assert.equal(sub.detail, '"pkce"');

  applyUsage(s, 'a1', { model: 'claude-fable-5-2', usage: { input: 10, output: 5, cacheRead: 100, cacheWrite: 0 } });
  assert.equal(sub.model, 'claude-fable-5-2');
  assert.equal(sub.tokens.output, 5);

  applyHook(s, { ...base, hook_event_name: 'SubagentStop', agent_id: 'a1', agent_type: 'riset' });
  assert.equal(sub.status, 'done');
  assert.deepEqual(pruneDone(s, Date.now() + 10 * 60_000), ['a1']);

  applyHook(s, { ...base, hook_event_name: 'SessionEnd' });
  assert.equal(Object.keys(s.agents).length, 0);
});

test('demo scenario runs through the reducer', () => {
  const s = createStore();
  const { events } = buildScenario([], { sessionId: 'd' });
  let maxAgents = 0;
  for (const e of events) {
    if (e.hook) applyHook(s, e.hook, e.at);
    else applyUsage(s, e.usage.agentId, e.usage, e.at);
    maxAgents = Math.max(maxAgents, Object.keys(s.agents).length);
  }
  assert.ok(maxAgents >= 6, `saw ${maxAgents} agents`);
  assert.equal(Object.keys(s.agents).length, 0);
});

test('a subagent seen before its start event gets its name when the name arrives', () => {
  const s = createStore();
  setRoster(s, [{ name: 'researcher', model: 'opus', color: 'cyan' }]);
  const base = { session_id: 'x', cwd: '/p' };
  applyHook(s, { ...base, hook_event_name: 'PreToolUse', agent_id: 'aa0ce9f9b1', tool_name: 'Read', tool_input: { file_path: 'a.md' } });
  assert.equal(s.agents.aa0ce9f9b1.name, 'subagent');
  applyHook(s, { ...base, hook_event_name: 'SubagentStart', agent_id: 'aa0ce9f9b1', agent_type: 'researcher' });
  const a = s.agents.aa0ce9f9b1;
  assert.equal(a.name, 'researcher');
  assert.equal(a.agentType, 'researcher');
  assert.equal(a.color, 'cyan');
  assert.equal(a.model, 'opus');
});
