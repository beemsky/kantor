import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { styleFor } from '../web/js/ambience.js';
import { checkTheme, AMBIENCE_STYLES } from '../web/js/core/theme-check.js';

test('every built-in theme names a known music style', () => {
  const byTheme = Object.fromEntries(readdirSync(new URL('../themes/', import.meta.url)).map((n) => [n, styleFor(JSON.parse(readFileSync(new URL(`../themes/${n}/theme.json`, import.meta.url))))]));
  assert.ok(Object.values(byTheme).every((s) => AMBIENCE_STYLES.includes(s)));
  assert.equal(byTheme.office, 'lofi');
  assert.equal(byTheme.station, 'space');
  assert.equal(byTheme.markas, 'military');
});

test('theme check keeps a known style and drops an unknown one', () => {
  const base = JSON.parse(readFileSync(new URL('../themes/office/theme.json', import.meta.url)));
  assert.deepEqual(checkTheme({ ...base, ambience: 'military' }).theme.ambience, { style: 'military' });
  const bad = checkTheme({ ...base, ambience: { style: 'disco' } });
  assert.equal(bad.theme.ambience, undefined);
  assert.ok(bad.warnings.some((w) => w.includes('disco')));
  assert.equal(styleFor(bad.theme), 'lofi');
});
