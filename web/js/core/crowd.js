// Group commands for fun: gather, line up, salute, roll call, dance, coffee break, dismiss.
// Pure functions: the office feeds in a grid and gets back a tile per character.

export const CROWD_KINDS = ['rapat', 'kumpul', 'baris', 'hormat', 'absen', 'joget', 'ngopi', 'bubar'];

const WORDS = {
  bubar: ['bubar', 'bubarkan', 'dismiss', 'dismissed', 'kerja lagi', 'back to work'],
  rapat: ['rapat', 'meeting', 'briefing'],
  hormat: ['hormat', 'salute'],
  absen: ['absen', 'roll call', 'rollcall', 'berhitung', 'hitung'],
  baris: ['baris', 'berbaris', 'apel', 'line up', 'lineup', 'fall in'],
  joget: ['joget', 'goyang', 'senam', 'dance', 'party'],
  ngopi: ['ngopi', 'istirahat', 'rehat', 'coffee', 'break'],
  kumpul: ['kumpul', 'ngumpul', 'berkumpul', 'gather', 'assemble'],
};

const normText = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();

/** Finds a room by name or id: "lounge", "ruang server", "perpus". */
export function matchRoom(text, rooms = []) {
  const q = normText(text).replace(/^(ruang(an)?|room|the) /, '');
  if (!q) return null;
  const named = rooms.map((r) => ({ r, n: normText(r.name), id: normText(r.id) }));
  return named.find((x) => x.id === q || x.n === q)?.r
    || named.find((x) => x.n.includes(q) || q.includes(x.n) || x.id.includes(q))?.r
    || named.find((x) => q.split(' ').some((w) => w.length >= 4 && (x.n.includes(w) || x.id.includes(w))))?.r
    || null;
}

/**
 * "kumpul di lounge" → { kind: 'kumpul', room: 'lounge' }. Returns null when it isn't a group command.
 * A leading ! or / is optional.
 */
export function parseCrowd(text, rooms = []) {
  let s = normText(String(text || '').replace(/^\s*[!/]+/, ''));
  if (!s) return null;
  let roomText = null;
  const m = s.match(/(?:^| )(?:di|ke|in|at|to|into) (.+)$/);
  if (m) { roomText = m[1]; s = s.slice(0, m.index).trim(); }
  s = s.replace(/^(semua|ayo|yuk|everyone|all|team|tim) /, '').replace(/ (semua|dong|ya|yuk|everyone|all)$/, '');
  let kind = null;
  for (const [k, words] of Object.entries(WORDS)) {
    if (words.some((w) => s === w || s.startsWith(w + ' ') || s.endsWith(' ' + w))) { kind = k; break; }
  }
  if (!kind) return null;
  const room = roomText ? matchRoom(roomText, rooms) : null;
  // "kumpul di ruang rapat": a meeting, in the meeting room if the theme has one.
  if (roomText && WORDS.rapat.some((w) => normText(roomText).includes(w))) kind = 'rapat';
  return { kind, room: room?.id || null, roomName: room?.name || null, unknownRoom: roomText && !room && kind !== 'rapat' ? roomText : null };
}

// ---------- placement ----------

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function faceTo(fx, fy, tx, ty) {
  const dx = tx - fx;
  const dy = ty - fy;
  if (!dx && !dy) return 'down';
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
}

/** Tiles you can stand on and reach from the door, inside rect if given. Chairs and the door are left free. */
export function freeTiles(grid, rect = null) {
  const door = grid.door;
  const seen = new Set([`${door.x},${door.y}`]);
  const queue = [[door.x, door.y]];
  const out = [];
  const reserved = new Set([...(grid.spots?.desks || []), ...(grid.spots?.door || [])].map((s) => `${s[0]},${s[1]}`));
  while (queue.length) {
    const [x, y] = queue.shift();
    const inRect = !rect || (x >= rect[0] && x <= rect[2] && y >= rect[1] && y <= rect[3]);
    if (inRect && !reserved.has(`${x},${y}`)) out.push({ x, y });
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      const k = `${nx},${ny}`;
      if (seen.has(k) || !grid.walkable(nx, ny)) continue;
      seen.add(k);
      queue.push([nx, ny]);
    }
  }
  return out;
}

function biggestRoom(grid) {
  let best = null;
  for (const r of grid.rooms || []) {
    const n = freeTiles(grid, r.rect).length;
    if (!best || n > best.n) best = { r, n };
  }
  return best?.r || null;
}

function centerOf(tiles) {
  const cx = tiles.reduce((s, t) => s + t.x, 0) / tiles.length;
  const cy = tiles.reduce((s, t) => s + t.y, 0) / tiles.length;
  return tiles.reduce((b, t) => (Math.hypot(t.x - cx, t.y - cy) < Math.hypot(b.x - cx, b.y - cy) ? t : b));
}

const byDistance = (tiles, p) => [...tiles].sort((a, b) => (Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y)) || a.y - b.y || a.x - b.x);

/** Picks tiles near p, at least `gap` tiles apart (Chebyshev), falling back to closer ones when it runs out. */
function spread(tiles, p, n, gap) {
  const sorted = byDistance(tiles, p);
  const pick = [];
  for (const t of sorted) {
    if (pick.length >= n) break;
    if (pick.every((q) => Math.max(Math.abs(q.x - t.x), Math.abs(q.y - t.y)) >= gap)) pick.push(t);
  }
  for (const t of sorted) {
    if (pick.length >= n) break;
    if (!pick.includes(t)) pick.push(t);
  }
  return pick;
}

/** Rows of standing tiles: the longest straight runs, two rows apart, nearest the room's middle first. */
function lines(tiles, n) {
  const set = new Set(tiles.map((t) => `${t.x},${t.y}`));
  const runs = [];
  const rowsY = [...new Set(tiles.map((t) => t.y))];
  for (const y of rowsY) {
    const xs = tiles.filter((t) => t.y === y).map((t) => t.x).sort((a, b) => a - b);
    let start = xs[0];
    for (let i = 1; i <= xs.length; i++) {
      if (i === xs.length || xs[i] !== xs[i - 1] + 1) {
        runs.push({ y, x0: start, x1: xs[i - 1], len: xs[i - 1] - start + 1 });
        start = xs[i];
      }
    }
  }
  const midY = tiles.reduce((s, t) => s + t.y, 0) / tiles.length;
  runs.sort((a, b) => (Math.min(b.len, n) - Math.min(a.len, n)) || Math.abs(a.y - midY) - Math.abs(b.y - midY));
  const out = [];
  const usedY = [];
  for (const r of runs) {
    if (out.length >= n) break;
    if (usedY.some((y) => Math.abs(y - r.y) < 2)) continue;
    usedY.push(r.y);
    const take = Math.min(r.len, n - out.length);
    const x0 = r.x0 + Math.floor((r.len - take) / 2);
    for (let i = 0; i < take; i++) out.push({ x: x0 + i, y: r.y });
  }
  if (out.length < n) for (const t of tiles) { if (out.length >= n) break; if (!out.some((o) => o.x === t.x && o.y === t.y)) out.push(t); }
  return { tiles: out, set };
}

/**
 * Where everyone stands.
 * grid: { walkable(x,y), door:{x,y}, spots, rooms:[{id,name,rect}] }
 * ids: characters, boss first if there is one. Returns Map(id → { x, y, facing, pose, seated? }).
 */
export function crowdSlots(kind, grid, ids, { room = null, bossId = null } = {}) {
  const out = new Map();
  if (!ids.length || kind === 'bubar') return out;
  const rooms = grid.rooms || [];
  let rect = room ? rooms.find((r) => r.id === room)?.rect : null;
  const members = ids.filter((id) => id !== bossId);
  const boss = ids.includes(bossId) ? bossId : null;

  if (kind === 'ngopi' && !rect) {
    const lounge = grid.spots?.lounge?.[0];
    const r = lounge && rooms.find((q) => lounge[0] >= q.rect[0] && lounge[0] <= q.rect[2] && lounge[1] >= q.rect[1] && lounge[1] <= q.rect[3]);
    rect = r?.rect || null;
  }
  const inRect = (s) => !rect || (s[0] >= rect[0] && s[0] <= rect[2] && s[1] >= rect[1] && s[1] <= rect[3]);
  if (kind === 'rapat' && grid.meeting?.length >= 2 && inRect(grid.meeting[0])) {
    // Around the meeting table, using the theme's briefing seats.
    const [b0, ...seats] = grid.meeting;
    const taken = new Set(grid.meeting.map((s) => `${s[0]},${s[1]}`));
    const extra = byDistance(freeTiles(grid).filter((t) => !taken.has(`${t.x},${t.y}`)), { x: b0[0], y: b0[1] });
    const chair = (s) => ({ x: s[0], y: s[1], facing: s[2] || 'down', pose: s[3] ? 'sit' : 'stand', seated: Boolean(s[3]) });
    const lead = boss || members[0];
    out.set(lead, { ...chair(b0), pose: 'talk' });
    let e = 0;
    members.filter((id) => id !== lead).forEach((id, i) => {
      if (seats[i]) out.set(id, chair(seats[i]));
      else { const t = extra[e++] || { x: b0[0], y: b0[1] }; out.set(id, { ...t, facing: faceTo(t.x, t.y, b0[0], b0[1]), pose: 'stand' }); }
    });
    return out;
  }
  if (kind === 'rapat' && !rect && grid.spots?.whiteboard?.length) {
    const wb = grid.spots.whiteboard.map(([x, y]) => ({ x, y }));
    const tiles = freeTiles(grid);
    const front = centerOf(wb);
    const bossTile = byDistance(tiles, front)[0];
    const audienceAt = { x: bossTile.x, y: bossTile.y + 3 };
    const rest = tiles.filter((t) => !(t.x === bossTile.x && t.y === bossTile.y) && t.y > bossTile.y);
    const seats = spread(rest, audienceAt, members.length, 1);
    if (boss) out.set(boss, { ...bossTile, facing: 'down', pose: 'talk' });
    members.forEach((id, i) => { const t = seats[i] || bossTile; out.set(id, { ...t, facing: boss ? faceTo(t.x, t.y, bossTile.x, bossTile.y) : 'up', pose: 'stand' }); });
    return out;
  }
  if (!rect) rect = (kind === 'rapat' ? null : biggestRoom(grid)?.rect) || null;
  let tiles = freeTiles(grid, rect);
  if (tiles.length < ids.length) tiles = freeTiles(grid);
  if (!tiles.length) return out;

  if (kind === 'baris' || kind === 'hormat' || kind === 'absen') {
    const pose = kind === 'hormat' ? 'salute' : 'stand';
    const { tiles: row } = lines(tiles, members.length || 1);
    members.forEach((id, i) => out.set(id, { ...row[i], facing: 'down', pose }));
    if (boss) {
      const front = row.length ? row.reduce((b, t) => (t.y > b.y ? t : b), row[0]) : centerOf(tiles);
      const midX = row.length ? Math.round(row.filter((t) => t.y === front.y).reduce((s, t) => s + t.x, 0) / row.filter((t) => t.y === front.y).length) : front.x;
      const taken = new Set(row.map((t) => `${t.x},${t.y}`));
      const spot = byDistance(tiles.filter((t) => t.y >= front.y + 2 && !taken.has(`${t.x},${t.y}`)), { x: midX, y: front.y + 2 })[0]
        || byDistance(tiles.filter((t) => !taken.has(`${t.x},${t.y}`)), { x: midX, y: front.y + 2 })[0];
      if (spot) out.set(boss, { ...spot, facing: 'up', pose: kind === 'hormat' ? 'salute' : 'talk' });
      else out.set(boss, { ...front, facing: 'down', pose });
    }
    return out;
  }

  const center = centerOf(tiles);
  if (kind === 'joget') {
    const picks = spread(tiles, center, ids.length, 2);
    ids.forEach((id, i) => out.set(id, { ...(picks[i] || center), facing: 'down', pose: 'dance' }));
    return out;
  }
  if (kind === 'ngopi') {
    const sofa = (grid.spots?.lounge || []).filter(([x, y]) => !rect || (x >= rect[0] && x <= rect[2] && y >= rect[1] && y <= rect[3]));
    const onSofa = new Set(sofa.slice(0, ids.length).map(([x, y]) => `${x},${y}`));
    const picks = spread(tiles.filter((t) => !onSofa.has(`${t.x},${t.y}`)), center, ids.length, 1);
    let p = 0;
    ids.forEach((id, i) => {
      const s = sofa[i];
      if (s) out.set(id, { x: s[0], y: s[1], facing: s[2] || 'down', pose: 'coffee', seated: Boolean(s[3]) });
      else { const t = picks[p++] || center; out.set(id, { ...t, facing: faceTo(t.x, t.y, center.x, center.y), pose: 'coffee' }); }
    });
    return out;
  }
  // kumpul (and rapat in a named room): a huddle around the middle, boss in it.
  const mid = boss ? center : null;
  const ring = byDistance(tiles.filter((t) => !mid || t.x !== mid.x || t.y !== mid.y), center);
  if (boss) out.set(boss, { ...center, facing: 'down', pose: 'talk' });
  members.forEach((id, i) => { const t = ring[i] || center; out.set(id, { ...t, facing: faceTo(t.x, t.y, center.x, center.y), pose: 'stand' }); });
  return out;
}
