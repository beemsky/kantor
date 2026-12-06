#!/usr/bin/env node
// Checks a theme file, prints what is wrong, and with --save stores the repaired theme in
// ~/.kantor/themes/<id>/theme.json.
//   node scripts/check-theme.mjs <theme.json> [--save] [--id <id>]

import { readFile } from 'node:fs/promises';
import { checkTheme } from '../web/js/core/theme-check.js';
import { getTheme, saveTheme } from '../bridge/themes.mjs';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--id');
if (!file) {
  console.error('Pakai: node scripts/check-theme.mjs <theme.json> [--save] [--id <id>]');
  process.exit(2);
}
let theme;
try {
  theme = JSON.parse(await readFile(file, 'utf8'));
} catch (err) {
  console.error(`Tidak bisa membaca JSON dari ${file}: ${err.message}`);
  process.exit(1);
}
const r = checkTheme(theme, await getTheme('office'));
for (const e of r.errors) console.log(`ERROR  ${e}`);
for (const w of r.warnings) console.log(`warn   ${w}`);
if (!r.ok) process.exit(1);
console.log(`OK  ${r.theme.name}: ${r.theme.map[0].length}x${r.theme.map.length}, ${r.theme.spots.desks.length} meja, ${r.theme.rooms.length} ruangan`);
if (args.includes('--save')) {
  const idIdx = args.indexOf('--id');
  const saved = await saveTheme({ theme, id: idIdx >= 0 ? args[idIdx + 1] : undefined });
  console.log(`Disimpan sebagai tema "${saved.id}"`);
}
