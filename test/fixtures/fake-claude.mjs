#!/usr/bin/env node
// Stands in for `claude` in tests (KANTOR_CLAUDE=test/fixtures/fake-claude.mjs).
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
let input = '';
process.stdin.on('data', (c) => { input += c; });
process.stdin.on('end', () => {
  if (args.includes('stream-json')) {
    const sid = 'fake-session-1';
    const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
    out({ type: 'system', subtype: 'init', session_id: sid, model: 'claude-sonnet-5-5' });
    out({ type: 'assistant', session_id: sid, parent_tool_use_id: null, message: { content: [{ type: 'text', text: `Siap, mengerjakan: ${input.slice(0, 40)}` }] } });
    setTimeout(() => { out({ type: 'result', is_error: false, result: 'Selesai (palsu).', total_cost_usd: 0.01, session_id: sid }); process.exit(0); }, 300);
    return;
  }
  let result;
  if (input.includes('Designing a Kantor theme')) {
    const t = JSON.parse(readFileSync(new URL('../../themes/kurir/theme.json', import.meta.url)));
    t.name = 'Pabrik Roti';
    t.map[1] = t.map[1].slice(0, -1);
    result = 'Here it is:\n```json\n' + JSON.stringify(t) + '\n```';
  } else if (input.includes('Designing a Claude Code subagent') && input.includes('must use these skills')) {
    result = JSON.stringify({ name: 'debugger', description: 'Mendiagnosis tes yang gagal.', model: 'sonnet', color: 'orange', tools: null, disallowedTools: null, isolation: null, skills: ['bug-hunter', 'not-installed'], body: 'Pakai bug-hunter.' });
  } else if (input.includes('Designing a Claude Code subagent')) {
    result = JSON.stringify({
      name: 'api-reviewer', description: 'Meninjau perubahan pada API publik. Pakai sebelum rilis.',
      model: 'opus', color: 'yellow', tools: ['Read', 'Grep', 'Glob', 'Bash'], disallowedTools: ['Write', 'Edit'], isolation: null,
      body: 'Kamu peninjau API.\n\n1. Baca diff.\n2. Laporkan temuan.',
    });
  } else {
    result = 'no idea';
  }
  process.stdout.write(JSON.stringify({ type: 'result', result, total_cost_usd: 0.02, session_id: 'x' }) + '\n');
});
