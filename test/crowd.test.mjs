import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parseCrowd, crowdSlots, matchRoom } from '../web/js/core/crowd.js';

const WALK = new Set(['floor', 'door']);
function gridFor(name) {
  const th = JSON.parse(readFileSync(new URL(`../themes/${name}/theme.json`, import.meta.url)));
  const cell = (x, y) => th.legend[th.map[y]?.[x]]?.type || 'wall';
  const d = th.spots.door[0];
  return { th, grid: { walkable: (x, y) => WALK.has(cell(x, y)), door: { x: d[0], y: d[1] }, spots: th.spots, rooms: th.rooms } };
}

test('parses group commands in Indonesian and English', () => {
  const { th } = gridFor('office');
  assert.deepEqual(parseCrowd('kumpul di lounge', th.rooms), { kind: 'kumpul', room: 'lounge', roomName: 'Lounge', unknownRoom: null });
  assert.equal(parseCrowd('!baris', th.rooms).kind, 'baris');
  assert.equal(parseCrowd('semua hormat', th.rooms).kind, 'hormat');
  assert.equal(parseCrowd('kumpul di ruang rapat', th.rooms).kind, 'rapat');
  assert.equal(parseCrowd('line up', th.rooms).kind, 'baris');
  assert.equal(parseCrowd('Bubar!', th.rooms).kind, 'bubar');
  assert.equal(parseCrowd('kumpul ke perpus', th.rooms).room, 'library');
  assert.equal(parseCrowd('kumpul di ruang server', th.rooms).room, 'server');
  assert.equal(parseCrowd('tolong perbaiki bug login', th.rooms), null);
  assert.equal(parseCrowd('kumpul di mars', th.rooms).unknownRoom, 'mars');
  assert.equal(matchRoom('perpustakaan', th.rooms).id, 'library');
});

test('every kind puts each character on its own reachable tile, in every built-in theme', () => {
  const themes = readdirSync(new URL('../themes/', import.meta.url));
  const ids = ['boss', ...Array.from({ length: 9 }, (_, i) => `a${i}`)];
  for (const name of themes) {
    const { grid } = gridFor(name);
    for (const kind of ['rapat', 'kumpul', 'baris', 'hormat', 'absen', 'joget', 'ngopi']) {
      const slots = crowdSlots(kind, grid, ids, { bossId: 'boss' });
      assert.equal(slots.size, ids.length, `${name}/${kind}`);
      const keys = [...slots.values()].map((s) => `${s.x},${s.y}`);
      assert.equal(new Set(keys).size, keys.length, `${name}/${kind} overlaps: ${keys}`);
      for (const s of slots.values()) assert.ok(grid.walkable(s.x, s.y) || s.seated, `${name}/${kind} ${s.x},${s.y}`);
    }
  }
});

test('baris makes a straight line with the boss in front', () => {
  const { grid } = gridFor('office');
  const slots = crowdSlots('baris', grid, ['boss', 'a', 'b', 'c', 'd'], { bossId: 'boss' });
  const ys = new Set(['a', 'b', 'c', 'd'].map((id) => slots.get(id).y));
  assert.equal(ys.size, 1);
  assert.ok(slots.get('boss').y > [...ys][0]);
  assert.equal(slots.get('boss').facing, 'up');
});

test('kumpul in a named room stays in that room', () => {
  const { grid, th } = gridFor('office');
  const r = th.rooms.find((x) => x.id === 'library').rect;
  const slots = crowdSlots('kumpul', grid, ['boss', 'a', 'b'], { bossId: 'boss', room: 'library' });
  for (const s of slots.values()) assert.ok(s.x >= r[0] && s.x <= r[2] && s.y >= r[1] && s.y <= r[3]);
});
