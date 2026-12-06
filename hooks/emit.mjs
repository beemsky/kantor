#!/usr/bin/env node
// Claude Code hook: forwards the event JSON (stdin) to the Kantor bridge.
// Always exits 0 and never prints, so it can never block or disturb Claude Code.

const env = (k) => process.env[`KANTOR_${k}`] ?? process.env[`AGENT_OFFICE_${k}`];
const url = env('URL') || `http://127.0.0.1:${env('PORT') || 7777}/hook`;

let body = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { body += c; });
process.stdin.on('end', async () => {
  // Sessions the office starts for itself (drafting an agent or a theme) carry a label.
  const label = env('SESSION_LABEL');
  if (label) {
    try { body = JSON.stringify({ ...JSON.parse(body || '{}'), office_label: label }); } catch { /* send as is */ }
  }
  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: body || '{}',
      signal: AbortSignal.timeout(1500),
    });
  } catch { /* bridge not running: ignore */ }
  process.exit(0);
});
setTimeout(() => process.exit(0), 3000).unref();
