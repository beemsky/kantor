// Builds a believable run of hook events for demo mode and for scripts/simulate.mjs.
// Output: [{ at: ms, hook: {...} } | { at: ms, usage: { agentId, model, usage } }]

import { guessRole } from './activities.js';

// Mirrors the subagents the plugin ships in agents/ (used by the demo when a project has none).
export const DEFAULT_ROSTER = [
  { name: 'researcher', description: 'Researches technical questions', model: 'opus', role: 'research', color: 'cyan' },
  { name: 'backend-dev', description: 'Implements server-side and core logic', model: 'sonnet', role: 'coder', color: 'blue' },
  { name: 'frontend-dev', description: 'Implements user interface work', model: 'sonnet', role: 'coder', color: 'purple' },
  { name: 'tester', description: 'Verifies finished work', model: 'sonnet', role: 'tester', color: 'green' },
  { name: 'reviewer', description: 'Independent code and security review', model: 'opus', role: 'security', color: 'red' },
  { name: 'docs-writer', description: 'Writes documentation', model: 'haiku', role: 'docs', color: 'pink' },
];

const MODEL_IDS = {
  opus: 'claude-opus-5-5', sonnet: 'claude-sonnet-5-5', haiku: 'claude-haiku-5-5',
  fable: 'claude-fable-5-2', mythos: 'claude-mythos-5-2',
};

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const WORK = {
  research: [
    ['WebSearch', { query: 'OAuth 2.0 PKCE mobile app best practice' }],
    ['WebFetch', { url: 'https://datatracker.ietf.org/doc/html/rfc7636' }],
    ['WebSearch', { query: 'refresh token rotation OIDC' }],
    ['WebFetch', { url: 'https://openid.net/specs/openid-connect-core-1_0.html' }],
    ['Read', { file_path: 'docs/desain/arsitektur.md' }],
    ['Write', { file_path: 'docs/riset/opsi-login.md' }],
  ],
  coder: [
    ['Read', { file_path: 'src/auth/oidc_client.dart' }],
    ['Grep', { pattern: 'refreshToken' }],
    ['Edit', { file_path: 'src/auth/oidc_client.dart' }],
    ['Edit', { file_path: 'src/auth/token_store.dart' }],
    ['Bash', { command: 'flutter test test/auth' }, 'fail'],
    ['Edit', { file_path: 'src/auth/token_store.dart' }],
    ['Bash', { command: 'flutter test test/auth' }, 'ask'],
    ['Write', { file_path: 'test/auth/pkce_test.dart' }],
  ],
  tester: [
    ['Read', { file_path: 'test/README.md' }],
    ['Bash', { command: 'pytest -q tests/integration' }],
    ['Grep', { pattern: 'FAILED' }],
    ['Bash', { command: 'pytest -q tests/integration -k checkout' }],
  ],
  security: [
    ['Bash', { command: 'git diff --stat main' }],
    ['Read', { file_path: 'src/auth/token_store.dart' }],
    ['Grep', { pattern: 'BEGIN PRIVATE KEY' }],
    ['Read', { file_path: 'config/tls/profile.yaml' }],
    ['Grep', { pattern: 'verify=False' }],
  ],
  docs: [
    ['Read', { file_path: 'README.md' }],
    ['Write', { file_path: 'docs/auth/login-oidc.md' }],
    ['Edit', { file_path: 'CHANGELOG.md' }],
  ],
  ops: [
    ['Read', { file_path: 'deploy/compose.yaml' }],
    ['Bash', { command: 'docker compose config -q' }],
    ['Edit', { file_path: 'deploy/compose.yaml' }],
    ['Bash', { command: 'docker compose up -d portal' }, 'ask'],
  ],
  generic: [
    ['Read', { file_path: 'README.md' }],
    ['Grep', { pattern: 'TODO' }],
    ['Edit', { file_path: 'src/main.py' }],
  ],
};

const DESC = {
  research: 'riset opsi login',
  coder: 'implementasi fitur',
  tester: 'jalankan tes integrasi',
  security: 'audit perubahan',
  docs: 'perbarui dokumentasi',
  ops: 'siapkan environment',
  generic: 'kerjakan tugas',
};

const REPORT = {
  research: 'Rekomendasi: Authorization Code + PKCE (RFC 7636) dengan rotasi refresh token. Sumber: datatracker.ietf.org, openid.net. Laporan lengkap di `docs/riset/opsi-login.md`.',
  coder: 'Selesai. Mengubah `src/auth/oidc_client.dart` dan `src/auth/token_store.dart`, menambah `test/auth/pkce_test.dart`. Tes `flutter test test/auth` lulus setelah satu perbaikan.',
  tester: 'PASS. `pytest -q tests/integration` 42 lulus, 0 gagal.',
  security: 'ACCEPT. Tidak ada secret di diff, verifikasi TLS aktif, token disimpan di secure storage.',
  docs: 'Menulis `docs/auth/login-oidc.md` dan menambah entri CHANGELOG.',
  ops: 'Compose valid, layanan portal naik. Perlu izin owner untuk deploy ke VPS.',
  generic: 'Selesai, ringkasan sudah dikirim.',
};

export function normalizeRoster(roster) {
  const own = (roster || []).map((r) => ({ ...r, role: r.role || guessRole(r.name, r.description) }));
  if (own.length >= 3) return own;
  // Too few real agents for a lively demo: borrow example colleagues for the missing roles.
  const roles = new Set(own.map((r) => r.role));
  return [...own, ...DEFAULT_ROSTER.filter((r) => !roles.has(r.role) && !own.some((o) => o.name === r.name))];
}

export function buildScenario(roster, { sessionId = 'demo', seed = 7, prompt } = {}) {
  const rand = rng(seed);
  const list = normalizeRoster(roster);
  const used = new Set();
  const take = (...roles) => {
    for (const role of roles) {
      const hit = list.find((r) => r.role === role && !used.has(r.name));
      if (hit) { used.add(hit.name); return hit; }
    }
    const any = list.find((r) => !used.has(r.name));
    if (any) { used.add(any.name); return any; }
    return null;
  };

  const out = [];
  const base = { session_id: sessionId, cwd: '/demo/project', transcript_path: null };
  const hook = (at, payload) => out.push({ at, hook: { ...base, ...payload } });
  const usage = (at, agentId, model, scale = 1) => out.push({
    at,
    usage: {
      agentId,
      model: MODEL_IDS[model] || model,
      usage: {
        input: Math.round((800 + rand() * 3000) * scale),
        output: Math.round((150 + rand() * 1400) * scale),
        cacheRead: Math.round((6000 + rand() * 22000) * scale),
        cacheWrite: Math.round(rand() * 2500 * scale),
      },
    },
  });

  const mainId = `main:${sessionId}`;
  const mainModel = 'opus';
  let t = 0;
  hook(t, { hook_event_name: 'SessionStart', source: 'startup', model: MODEL_IDS[mainModel] });
  t += 1800;
  hook(t, {
    hook_event_name: 'UserPromptSubmit',
    prompt: prompt || 'Tambah login OIDC + PKCE, tes, audit, lalu update dokumentasinya',
  });
  usage(t + 900, mainId, mainModel, 1.4);
  t += 4200;
  hook(t, { hook_event_name: 'PreToolUse', tool_name: 'TodoWrite', tool_input: { todos: [1, 2, 3, 4, 5] } });
  t += 4500;
  hook(t, { hook_event_name: 'PostToolUse', tool_name: 'TodoWrite' });
  usage(t, mainId, mainModel);

  let subCount = 0;
  // Delegates one task and returns the time the subagent finishes.
  const delegate = (start, agent, steps = null) => {
    if (!agent) return start;
    const id = `demo${seed}-${++subCount}`;
    const model = agent.model && agent.model !== 'inherit' ? agent.model : 'sonnet';
    const work = steps || WORK[agent.role] || WORK.generic;
    let at = start;
    hook(at, {
      hook_event_name: 'PreToolUse', tool_name: 'Agent',
      tool_input: { subagent_type: agent.name, description: DESC[agent.role] || DESC.generic },
    });
    at += 1200;
    // Developers work in their own git worktree, like agents with `isolation: worktree`.
    const cwd = agent.role === 'coder' ? `/demo/project/.claude/worktrees/${agent.name}` : base.cwd;
    hook(at, { hook_event_name: 'SubagentStart', agent_id: id, agent_type: agent.name, cwd });
    at += 3500;
    for (const [tool, input, flag] of work) {
      const sub = { agent_id: id, agent_type: agent.name, cwd };
      hook(at, { ...sub, hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input });
      usage(at + 600, id, model);
      let dur = 3800 + Math.round(rand() * 3500);
      if (flag === 'ask') {
        hook(at + 1500, { ...sub, hook_event_name: 'Notification', notification_type: 'permission_prompt', message: `Claude needs your permission to use ${tool}` });
        dur += 5000;
      }
      at += dur;
      hook(at, { ...sub, hook_event_name: flag === 'fail' ? 'PostToolUseFailure' : 'PostToolUse', tool_name: tool, error: flag === 'fail' ? '2 tests failed' : undefined });
      at += 1500 + Math.round(rand() * 1500);
    }
    hook(at, { hook_event_name: 'SubagentStop', agent_id: id, agent_type: agent.name, last_assistant_message: REPORT[agent.role] || REPORT.generic });
    hook(at + 400, { hook_event_name: 'PostToolUse', tool_name: 'Agent' });
    usage(at + 900, mainId, mainModel);
    return at;
  };

  const researcher = take('research');
  const coderA = take('coder', 'ops');
  const coderB = take('coder', 'ops', 'generic');
  const tester = take('tester');
  const auditor = take('security');
  const writer = take('docs');

  t = delegate(t + 1000, researcher) + 2500;
  // The orchestrator hands out two coding tasks back to back; they run in parallel.
  const endA = delegate(t, coderA);
  const endB = delegate(t + 2800, coderB);
  t = Math.max(endA, endB) + 2500;
  const endT = delegate(t, tester);
  const endS = delegate(t + 2600, auditor);
  t = Math.max(endT, endS) + 2500;
  t = delegate(t, writer) + 2500;

  hook(t, { hook_event_name: 'PreToolUse', tool_name: 'TodoWrite', tool_input: { todos: [1, 2, 3, 4, 5] } });
  t += 3000;
  hook(t, { hook_event_name: 'PostToolUse', tool_name: 'TodoWrite' });
  usage(t, mainId, mainModel, 1.2);
  t += 2500;
  hook(t, { hook_event_name: 'Stop', last_assistant_message: [
    'Fitur login OIDC + PKCE selesai.',
    '',
    '**Yang dikerjakan**',
    '- Riset opsi oleh tim riset, rekomendasi dipakai',
    '- `oidc_client.dart` dan `token_store.dart` diperbarui, tes `test/auth` lulus',
    '- Audit: ACCEPT, tidak ada secret di kode',
    '- Dokumentasi `docs/auth/login-oidc.md` dan CHANGELOG diperbarui',
    '',
    'Mau saya buatkan PR-nya?',
  ].join('\n') });
  t += 14000;
  hook(t, { hook_event_name: 'SessionEnd' });

  out.sort((a, b) => a.at - b.at);
  return { events: out, duration: t };
}
