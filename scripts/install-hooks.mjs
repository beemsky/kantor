#!/usr/bin/env node
// Adds (or removes) the Kantor hooks in a Claude Code settings file. Use this only when you
// run the bridge without the plugin; the plugin brings its own hooks.
//
//   node scripts/install-hooks.mjs                    -> ~/.claude/settings.json (all projects)
//   node scripts/install-hooks.mjs --project <dir>    -> <dir>/.claude/settings.json
//   node scripts/install-hooks.mjs --uninstall [...]  -> removes them again
//   add --dry-run to print the result without writing

import { access, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const TOOL_EVENTS = ['PreToolUse', 'PostToolUse', 'PostToolUseFailure'];
const OTHER_EVENTS = ['SessionStart', 'UserPromptSubmit', 'SubagentStart', 'SubagentStop', 'Notification', 'PreCompact', 'Stop', 'SessionEnd'];
const MARK = '--kantor';
const OLD_MARKS = ['--agent-office']; // hooks written before the rename are replaced too

const args = process.argv.slice(2);
const uninstall = args.includes('--uninstall');
const dryRun = args.includes('--dry-run');
const projIdx = args.indexOf('--project');
const settingsPath = projIdx >= 0
  ? join(resolve(args[projIdx + 1]), '.claude', 'settings.json')
  : join(homedir(), '.claude', 'settings.json');

const emitPath = resolve(fileURLToPath(new URL('../hooks/emit.mjs', import.meta.url))).replace(/\\/g, '/');
const command = `node "${emitPath}" ${MARK}`;

function isOurs(entry) {
  return (entry?.hooks || []).some((h) => typeof h.command === 'string' && [MARK, ...OLD_MARKS].some((m) => h.command.includes(m)));
}

let settings = {};
let existed = true;
try {
  settings = JSON.parse(await readFile(settingsPath, 'utf8'));
} catch (err) {
  if (err.code !== 'ENOENT') {
    console.error(`Tidak bisa membaca ${settingsPath}: ${err.message}`);
    process.exit(1);
  }
  existed = false;
}

settings.hooks = settings.hooks || {};
for (const ev of [...TOOL_EVENTS, ...OTHER_EVENTS]) {
  const list = (settings.hooks[ev] || []).filter((e) => !isOurs(e));
  if (!uninstall) {
    const entry = { hooks: [{ type: 'command', command, async: true, timeout: 5 }] };
    if (TOOL_EVENTS.includes(ev)) entry.matcher = '*';
    list.push(entry);
  }
  if (list.length) settings.hooks[ev] = list;
  else delete settings.hooks[ev];
}
if (!Object.keys(settings.hooks).length) delete settings.hooks;

const out = JSON.stringify(settings, null, 2) + '\n';
if (dryRun) {
  console.log(out);
  process.exit(0);
}
await mkdir(dirname(settingsPath), { recursive: true });
const backup = settingsPath + '.bak-kantor';
const hasBackup = await access(backup).then(() => true, () => false);
if (existed && !hasBackup) await copyFile(settingsPath, backup);
await writeFile(settingsPath, out);
console.log(`${uninstall ? 'Hook Kantor dihapus dari' : 'Hook Kantor dipasang di'} ${settingsPath}`);
if (existed && !hasBackup) console.log(`Cadangan versi sebelumnya: ${backup}`);
if (!uninstall) console.log('Mulai sesi Claude Code baru supaya hook-nya kebaca.');
