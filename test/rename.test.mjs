import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const paths = new URL('../bridge/paths.mjs', import.meta.url).href;

function dataDir(home, extraEnv = {}) {
  const env = { ...process.env, HOME: home, USERPROFILE: home, ...extraEnv };
  delete env.KANTOR_HOME;
  delete env.AGENT_OFFICE_HOME;
  Object.assign(env, extraEnv);
  return execFileSync(process.execPath, ['--input-type=module', '-e', `import { DATA_DIR } from ${JSON.stringify(paths)}; console.log(DATA_DIR);`], { env, encoding: 'utf8' }).trim();
}

test('a pre-rename ~/.agent-office moves to ~/.kantor, token and themes included', () => {
  const home = mkdtempSync(join(tmpdir(), 'kantor-home-'));
  mkdirSync(join(home, '.agent-office', 'themes', 'toko'), { recursive: true });
  writeFileSync(join(home, '.agent-office', 'token'), 'x'.repeat(48));
  writeFileSync(join(home, '.agent-office', 'themes', 'toko', 'theme.json'), '{}');
  assert.equal(dataDir(home), join(home, '.kantor'));
  assert.equal(existsSync(join(home, '.agent-office')), false);
  assert.equal(readFileSync(join(home, '.kantor', 'token'), 'utf8'), 'x'.repeat(48));
  assert.ok(existsSync(join(home, '.kantor', 'themes', 'toko', 'theme.json')));
});

test('a fresh install uses ~/.kantor, and both variable names still choose the folder', () => {
  const home = mkdtempSync(join(tmpdir(), 'kantor-home-'));
  assert.equal(dataDir(home), join(home, '.kantor'));
  const custom = join(home, 'elsewhere');
  assert.equal(dataDir(home, { KANTOR_HOME: custom }), custom);
  assert.equal(dataDir(home, { AGENT_OFFICE_HOME: custom }), custom);
});
