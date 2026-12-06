// Backdrops, void tiles, shapes, structures, outfits and briefings.
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkTheme } from '../web/js/core/theme-check.js';
import { briefingSpot, updateBriefings } from '../web/js/core/briefing.js';
import { World } from '../web/js/world.js';
import { drawCharacter, lookFor } from '../web/js/characters.js';
import { HEADGEAR, OUTFITS } from '../web/js/core/scene-schema.js';

const office = JSON.parse(readFileSync(new URL('../themes/office/theme.json', import.meta.url)));

const camp = () => ({
  name: 'Kamp',
  map: [
    '            ',
    ' ########## ',
    ' #.D.D.D.D# ',
    ' #...X....# ',
    ' #g.......# ',
    ' ####__#### ',
  ],
  legend: {
    ' ': { type: 'void' }, '#': { type: 'wall' }, '.': { type: 'floor', variant: 'dirt' }, g: { type: 'floor', variant: 'grass' },
    D: { type: 'desk', base: 'metal' }, _: { type: 'door' },
    X: { type: 'prop', boxes: [{ size: [1, 1, 1], at: [0, 0, 0], color: 'canvas', shape: 'pyramid' }] },
  },
  spots: { door: [[5, 5, 'up']], briefing: [[4, 4, 'right'], [5, 4, 'left'], [6, 4, 'left']], library: [[2, 4, 'up']], server: [[3, 4, 'up']], whiteboard: [[7, 4, 'up']], lounge: [[8, 4, 'up']] },
  activities: { delegating: { zone: 'target', pose: 'talk', at: 'briefing' } },
  backdrop: { type: 'terrain', scatter: 'rocks' },
  structures: [{ type: 'tent', rect: [1, 1, 10, 5], color: 'canvas', height: 2 }],
  characters: { outfit: { default: 'military', boss: 'casual' }, headgear: { boss: 'beret' } },
});

test('new scene fields pass the checker unchanged and survive a second pass', () => {
  const r = checkTheme(camp(), office);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
  assert.equal(r.theme.map[0], '            ', 'void border kept');
  assert.deepEqual(r.theme.backdrop, camp().backdrop);
  assert.deepEqual(r.theme.structures, camp().structures);
  assert.equal(r.theme.legend.X.boxes[0].shape, 'pyramid');
  assert.equal(r.theme.legend.X.boxes[0].color, 'canvas');
  assert.equal(r.theme.activities.delegating.at, 'briefing');
  assert.deepEqual(checkTheme(r.theme, office).theme, r.theme);
});

test('bad scene fields are repaired or dropped with a warning', () => {
  const bad = camp();
  bad.backdrop = { type: 'ocean' };
  bad.structures = [{ type: 'igloo', rect: [0, 0, 1, 1] }, { type: 'tube', rect: [99, 99, -5, -5], height: 40, color: 'nope' }];
  bad.legend['.'].variant = 'lava';
  bad.legend.X.boxes[0].shape = 'torus';
  bad.spots.briefing = [[4, 4, 'down']];
  bad.characters = { outfit: 'ninja', headgear: { boss: 'crown' }, suit: 'red' };
  const r = checkTheme(bad, office);
  assert.ok(r.ok, r.errors.join('; '));
  assert.equal(r.theme.backdrop, undefined);
  assert.deepEqual(r.theme.structures, [{ type: 'tube', rect: [0, 0, 11, 5], height: 4 }]);
  assert.equal(r.theme.legend['.'].variant, 'floor');
  assert.equal(r.theme.legend.X.boxes[0].shape, undefined);
  assert.equal(r.theme.activities.delegating.at, undefined);
  assert.deepEqual(r.theme.characters, {});
  assert.ok(r.warnings.length >= 8, r.warnings.join('; '));
});

test('large maps up to 80x56 are not cut', () => {
  const map = ['#'.repeat(80), ...Array.from({ length: 54 }, () => `#${'.'.repeat(78)}#`), `${'#'.repeat(40)}_${'#'.repeat(39)}`];
  const r = checkTheme({ map: map.map((row, y) => (y === 2 ? `#.D.D.D${row.slice(7)}` : row)), legend: { '.': { type: 'floor' }, D: { type: 'desk' }, _: { type: 'door' } } }, office);
  assert.ok(r.ok, r.errors.join('; '));
  assert.equal(r.theme.map.length, 56);
  assert.equal(r.theme.map[0].length, 80);
});

test('void is neither walkable nor furniture', () => {
  const w = new World(checkTheme(camp(), office).theme);
  assert.equal(w.walkable(0, 0), false);
  assert.ok(w.furniture.every((f) => f.cell.type !== 'void'));
  assert.ok(w.path({ x: 5, y: 5 }, { x: 5, y: 4 }));
});

test('every outfit and headgear draws in every facing', () => {
  const g = { fillRect() {}, set fillStyle(v) { assert.equal(typeof v, 'string'); } };
  for (const outfit of OUTFITS) {
    for (const headgear of [undefined, ...HEADGEAR]) {
      const look = lookFor({ id: 'a', role: 'coder' }, { characters: { outfit, headgear } });
      for (const facing of ['up', 'down', 'left', 'right']) drawCharacter(g, 8, 24, look, { facing, pose: 'sit', t: 0, walkPhase: 0 });
    }
  }
});

test('helmet keeps working, and themes without outfits get no new look fields', () => {
  const plain = lookFor({ id: 'a' }, { characters: { helmet: true } });
  assert.equal(plain.helmet, true);
  assert.equal('outfit' in plain, false);
  assert.equal(lookFor({ id: 'a' }, { characters: { helmet: true, outfit: 'astronaut' } }).helmet, false);
});

test('briefing: orchestrator takes the first spot, briefed agents the others, then it ends', () => {
  const agents = { boss: { activity: 'delegating', target: 'a', status: 'active' }, a: { status: 'active' }, b: { status: 'active' } };
  const actors = new Map(Object.keys(agents).map((id) => [id, { worldId: 'main' }]));
  const meetings = new Map();
  const step = (now) => updateBriefings(meetings, actors, agents, now, { ms: 100, slots: 2, canMeet: () => true });
  step(0);
  agents.boss.target = 'b';
  step(10);
  assert.deepEqual(['boss', 'a', 'b'].map((id) => briefingSpot(meetings, id, 20)), [0, 1, 2]);
  // the boss moving on to other work does not break up a running meeting
  agents.boss.activity = 'thinking';
  step(50);
  assert.equal(briefingSpot(meetings, 'a', 50), 1);
  step(200);
  assert.deepEqual(['boss', 'a', 'b'].map((id) => briefingSpot(meetings, id, 200)), [null, null, null]);
});

test('briefing: does not restart while the boss still points at the same agent', () => {
  const agents = { boss: { activity: 'delegating', target: 'a' }, a: {} };
  const actors = new Map([['boss', { worldId: 'main' }], ['a', { worldId: 'main' }]]);
  const meetings = new Map();
  for (const now of [0, 150, 300]) updateBriefings(meetings, actors, agents, now, { ms: 100, canMeet: () => true });
  assert.equal(briefingSpot(meetings, 'a', 300), null);
  actors.get('a').worldId = 'wt:x';
  meetings.clear();
  updateBriefings(meetings, actors, agents, 400, { canMeet: () => true });
  assert.equal(meetings.size, 0, 'an agent in another office is briefed the default way');
});
