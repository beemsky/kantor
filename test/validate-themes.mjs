// Every built-in theme must pass the same checks a theme made from a description goes
// through, with nothing to repair.
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkTheme } from '../web/js/core/theme-check.js';

const dir = new URL('../themes/', import.meta.url);
const office = JSON.parse(readFileSync(new URL('office/theme.json', dir)));

for (const id of readdirSync(dir)) {
  test(`built-in theme ${id}`, () => {
    const th = JSON.parse(readFileSync(new URL(`${id}/theme.json`, dir)));
    const r = checkTheme(th, office);
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.warnings, []);
    assert.ok(th.rooms?.length, 'has rooms for the room tabs');
    assert.ok(th.spots.desks.length >= 8, 'room for a team');
  });
}

test('repairs a sloppy generated theme', () => {
  const sloppy = {
    name: 'Pabrik',
    map: ['#########', '#..D.D.D', '#.......#', '#X......#', '####_###'],
    legend: { '#': { type: 'wall' }, '.': { type: 'floor' }, D: { type: 'desk' }, _: { type: 'door' }, X: { type: 'prop', boxes: [{ size: [9, 1, 1], at: [0, 0, 0], color: 'nope' }] } },
    spots: { desks: [[3, 2], [99, 99]], library: [[0, 0]] },
    activities: { research: { zone: 'library', pose: 'dance' } },
  };
  const r = checkTheme(sloppy, office);
  assert.ok(r.ok, r.errors.join('; '));
  assert.equal(r.theme.map[1], '#..D.D.D#', 'padded and walled');
  assert.equal(r.theme.spots.door[0][0], 4);
  assert.equal(r.theme.activities.research.zone, 'home');
  assert.equal(r.theme.activities.research.pose, 'read');
  assert.equal(r.theme.legend.X.boxes[0].size[0], 1);
  assert.ok(r.theme.spots.desks.length >= 3);
});

test('rejects a theme with no door', () => {
  const r = checkTheme({ map: ['####', '#..#', '####'], legend: { '#': { type: 'wall' }, '.': { type: 'floor' } } }, office);
  assert.equal(r.ok, false);
});
