#!/usr/bin/env node
// Sends a fake multi-agent run to a running bridge, through the same /hook
// endpoint Claude Code uses. Good for testing themes without spending tokens.
//
//   node scripts/simulate.mjs [--project <dir>] [--speed 2] [--loop] [--url http://127.0.0.1:7777]

import { resolve } from 'node:path';
import { buildScenario } from '../web/js/core/scenario.js';
import { rosterFor } from '../bridge/roster.mjs';

const args = process.argv.slice(2);
const val = (flag, dflt) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : dflt; };
const base = val('--url', 'http://127.0.0.1:7777');
const speed = Number(val('--speed', '1')) || 1;
const loop = args.includes('--loop');
const project = val('--project', null);

const roster = project ? await rosterFor(resolve(project)) : [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function post(path, body) {
  try {
    await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch (err) {
    console.error(`Bridge tidak bisa dihubungi di ${base}: ${err.cause?.code || err.message}`);
    process.exit(1);
  }
}

let round = 0;
do {
  round++;
  const sessionId = `sim-${Date.now().toString(36)}`;
  const { events, duration } = buildScenario(roster, { sessionId, seed: round * 13 });
  console.log(`Simulasi #${round}: ${events.length} event, ±${Math.round(duration / speed / 1000)} detik`);
  let clock = 0;
  for (const e of events) {
    await sleep(Math.max(0, (e.at - clock) / speed));
    clock = e.at;
    if (e.hook) await post('/hook', e.hook);
    else await post('/usage', e.usage);
  }
} while (loop);
