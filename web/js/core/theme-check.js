// Checks a theme and repairs what it safely can. Shared by the bridge (themes made from
// a description), the theme skill's validator script, the browser preview and the tests.

import { BACKDROPS, BACKDROP_DEFAULTS, FLOOR_VARIANTS, HEADGEAR, OUTFITS, PALETTE_DEFAULTS, SCATTERS, SHAPES, STRUCTURES } from './scene-schema.js';

export const FURNITURE_TYPES = ['desk', 'bossdesk', 'bookshelf', 'whiteboard', 'server', 'coffee', 'plant', 'table', 'couch', 'prop'];
export const TILE_TYPES = ['wall', 'floor', 'door', 'void', ...FURNITURE_TYPES];
export const ACTIVITY_NAMES = ['arriving', 'idle', 'thinking', 'listening', 'planning', 'delegating', 'coding', 'reading', 'research', 'terminal', 'waiting', 'done'];
export const POSES = ['sit', 'type', 'read', 'write', 'think', 'talk', 'phone', 'raise', 'coffee'];
export const AMBIENCE_STYLES = ['lofi', 'space', 'warehouse', 'military', 'calm', 'party'];
const FACINGS = ['up', 'down', 'left', 'right'];
const WALK = new Set(['floor', 'door']);
const MAX_W = 80;
const MAX_H = 56;
const MAX_STRUCTURES = 16;

const num = (v, lo, hi, d = 0) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d);
const isColor = (c) => typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c);

function cleanProp(entry, palette, warn, ch) {
  const out = { type: 'prop' };
  if (entry.base) out.base = String(entry.base);
  if (entry.seat) out.seat = true;
  if (entry.label) out.label = String(entry.label).slice(0, 40);
  const color = (c) => (isColor(c) || (typeof c === 'string' && palette[c]) ? c : '#888888');
  out.boxes = (Array.isArray(entry.boxes) ? entry.boxes : []).slice(0, 24).map((b) => ({
    size: [num(b?.size?.[0], 0.02, 1, 0.5), num(b?.size?.[1], 0.01, 2, 0.5), num(b?.size?.[2], 0.02, 1, 0.5)],
    at: [num(b?.at?.[0], -0.5, 0.5), num(b?.at?.[1], 0, 2), num(b?.at?.[2], -0.5, 0.5)],
    color: color(b?.color),
    ...(b?.glow ? { glow: true } : {}),
    ...(SHAPES.includes(b?.shape) && b.shape !== 'box' ? { shape: b.shape } : {}),
    ...(['x', 'y', 'z'].includes(b?.axis) ? { axis: b.axis } : {}),
  }));
  for (const b of Array.isArray(entry.boxes) ? entry.boxes : []) {
    if (b?.shape && !SHAPES.includes(b.shape)) warn(`prop "${ch}" has unknown shape "${b.shape}"; used a box`);
  }
  if (!out.boxes.length) {
    warn(`prop "${ch}" had no boxes; drew a plain crate`);
    out.boxes = [{ size: [0.8, 0.6, 0.8], at: [0, 0, 0], color: '#a87b4f' }];
  }
  if (Array.isArray(entry.sprite)) {
    out.sprite = entry.sprite.slice(0, 40).map((r) => ({
      rect: [num(r?.rect?.[0], 0, 16), num(r?.rect?.[1], -16, 16), num(r?.rect?.[2], 1, 16, 4), num(r?.rect?.[3], 1, 32, 4)].map(Math.round),
      color: color(r?.color),
    }));
  }
  return out;
}

function cleanBackdrop(b, warn) {
  if (!b || typeof b !== 'object') return null;
  if (!BACKDROPS.includes(b.type)) { warn(`backdrop type "${b.type}" is unknown; removed`); return null; }
  const out = { type: b.type };
  for (const [k, def] of Object.entries(BACKDROP_DEFAULTS[b.type])) {
    if (b[k] === undefined) continue;
    const ok = typeof def === 'boolean' ? typeof b[k] === 'boolean' : k === 'scatter' ? SCATTERS.includes(b[k]) : /^#[0-9a-f]{6}$/i.test(b[k]);
    if (ok) out[k] = b[k];
    else warn(`backdrop "${k}" was not valid; used the default`);
  }
  return out;
}

function cleanStructures(list, width, height, palette, warn) {
  const out = [];
  for (const s of Array.isArray(list) ? list.slice(0, MAX_STRUCTURES) : []) {
    const r = Array.isArray(s?.rect) && s.rect.length === 4 ? s.rect.map((v) => Math.round(+v)) : null;
    if (!STRUCTURES.includes(s?.type) || !r?.every(Number.isFinite)) { warn('a structure had no known type or rect and was removed'); continue; }
    const clamp = (v, max) => Math.max(0, Math.min(max - 1, v));
    const item = {
      type: s.type,
      rect: [clamp(Math.min(r[0], r[2]), width), clamp(Math.min(r[1], r[3]), height), clamp(Math.max(r[0], r[2]), width), clamp(Math.max(r[1], r[3]), height)],
    };
    if (s.axis === 'x' || s.axis === 'y') item.axis = s.axis;
    for (const k of ['color', 'trim']) {
      if (s[k] === undefined) continue;
      if (/^#[0-9a-f]{6}$/i.test(s[k]) || (typeof s[k] === 'string' && palette[s[k]])) item[k] = s[k];
      else warn(`structure "${k}" was not a colour; used the default`);
    }
    if (s.height !== undefined) item.height = num(s.height, 1.4, 4, 2.2);
    if (s.roof !== undefined) item.roof = num(s.roof, 0, 0.6, 0.15);
    if (s.caps === false) item.caps = false;
    out.push(item);
  }
  return out;
}

/** Keeps the known outfit fields valid; everything else under `characters` passes through. */
function cleanCharacters(ch, warn) {
  const out = { ...ch };
  for (const [key, names] of [['outfit', OUTFITS], ['headgear', HEADGEAR]]) {
    const v = out[key];
    if (v === undefined) continue;
    if (typeof v === 'string' && names.includes(v)) continue;
    const kept = v && typeof v === 'object' ? Object.entries(v).filter(([, n]) => names.includes(n)) : [];
    if (!v || typeof v !== 'object' || kept.length < Object.keys(v).length) warn(`characters.${key} had an unknown value; ignored it`);
    if (kept.length) out[key] = Object.fromEntries(kept);
    else delete out[key];
  }
  for (const k of ['suit', 'vest', 'bag', 'gearColor']) {
    if (out[k] !== undefined && !/^#[0-9a-f]{6}$/i.test(out[k])) { warn(`characters.${k} was not a #rrggbb colour; ignored it`); delete out[k]; }
  }
  return out;
}

/**
 * @param theme   candidate theme (any shape)
 * @param fallback a known-good theme to borrow palette keys and activities from
 * @returns { ok, errors: string[], warnings: string[], theme }
 */
export function checkTheme(theme, fallback = null) {
  const errors = [];
  const warnings = [];
  const warn = (m) => warnings.push(m);
  if (!theme || typeof theme !== 'object') return { ok: false, errors: ['theme is not an object'], warnings, theme: null };
  const t = JSON.parse(JSON.stringify(theme));
  t.name = String(t.name || 'Tema baru').slice(0, 60);
  t.tileSize = 16;

  // map
  if (!Array.isArray(t.map) || !t.map.length) return { ok: false, errors: ['map is missing'], warnings, theme: null };
  let rows = t.map.map((r) => String(r)).slice(0, MAX_H);
  const width = Math.min(MAX_W, Math.max(...rows.map((r) => r.length)));
  if (rows.some((r) => r.length !== width)) warn('rows had different widths; padded with walls');
  rows = rows.map((r) => r.slice(0, width).padEnd(width, '#'));

  // legend
  const legend = {};
  const palette = { ...(fallback?.palette || {}), ...(t.palette || {}) };
  const colourKeys = { ...PALETTE_DEFAULTS, ...palette };
  const floorName = (ch, entry, key) => {
    if (entry[key] === undefined || FLOOR_VARIANTS.includes(entry[key])) return entry;
    warn(`legend "${ch}" has unknown floor "${entry[key]}"; used the plain floor`);
    return { ...entry, [key]: 'floor' };
  };
  for (const [ch, entry] of Object.entries(t.legend || {})) {
    if ([...ch].length !== 1 || !entry || typeof entry !== 'object') continue;
    if (!TILE_TYPES.includes(entry.type)) { warn(`legend "${ch}" has unknown type "${entry.type}"; used floor`); legend[ch] = { type: 'floor' }; continue; }
    const e = floorName(ch, floorName(ch, entry, 'variant'), 'base');
    legend[ch] = e.type === 'prop' ? cleanProp(e, colourKeys, warn, ch) : { ...e };
  }
  if (!legend['#']) legend['#'] = { type: 'wall' };
  for (const r of rows) {
    for (const ch of r) {
      if (!legend[ch]) { warn(`character "${ch}" is not in the legend; treated as floor`); legend[ch] = { type: 'floor' }; }
    }
  }
  const type = (x, y) => legend[rows[y]?.[x]]?.type ?? 'wall';

  // borders must be walls, doors or void so nobody walks off the map
  rows = rows.map((r, y) => [...r].map((ch, x) => {
    const edge = x === 0 || y === 0 || x === width - 1 || y === rows.length - 1;
    if (!edge) return ch;
    return ['wall', 'door', 'void'].includes(legend[ch].type) ? ch : '#';
  }).join(''));

  // spots
  const spots = {};
  const inMap = (x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < width && y < rows.length;
  const doorTiles = [];
  rows.forEach((r, y) => [...r].forEach((_, x) => { if (type(x, y) === 'door') doorTiles.push([x, y]); }));
  for (const [zone, list] of Object.entries(t.spots || {})) {
    if (!Array.isArray(list)) continue;
    spots[zone] = list.filter((s) => Array.isArray(s) && inMap(+s[0], +s[1])).map((s) => {
      const out = [+s[0], +s[1], FACINGS.includes(s[2]) ? s[2] : 'down'];
      if (s[3]) out.push(true);
      return out;
    });
  }
  if (!spots.door?.length || !spots.door.every(([x, y]) => type(x, y) === 'door')) {
    if (!doorTiles.length) errors.push('the map has no door tile');
    else { spots.door = [[...doorTiles[0], 'up']]; warn('door spot moved to the first door tile'); }
  }

  // reachability from the door
  const seen = new Set();
  if (spots.door?.length) {
    const [dx, dy] = spots.door[0];
    const q = [[dx, dy]];
    seen.add(`${dx},${dy}`);
    while (q.length) {
      const [x, y] = q.shift();
      for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + ax;
        const ny = y + ay;
        const k = `${nx},${ny}`;
        if (seen.has(k) || !WALK.has(type(nx, ny))) continue;
        seen.add(k);
        q.push([nx, ny]);
      }
    }
  }
  const reachable = (x, y) => seen.has(`${x},${y}`);
  const seatOk = (x, y) => legend[rows[y][x]]?.seat && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ax, ay]) => reachable(x + ax, y + ay));

  for (const [zone, list] of Object.entries(spots)) {
    if (zone === 'door') continue;
    const before = list.length;
    spots[zone] = list.filter(([x, y, , seat]) => (seat ? seatOk(x, y) : WALK.has(type(x, y)) && reachable(x, y)));
    if (spots[zone].length < before) warn(`${before - spots[zone].length} "${zone}" spot(s) were not reachable and were dropped`);
  }

  // desks: the seat is the tile below a desk
  const desks = (spots.desks || []).filter(([x, y]) => type(x, y - 1) === 'desk');
  if (desks.length < (spots.desks || []).length) warn('some desk seats were not below a desk and were dropped');
  rows.forEach((r, y) => [...r].forEach((_, x) => {
    if (type(x, y) === 'desk' && WALK.has(type(x, y + 1)) && reachable(x, y + 1) && !desks.some(([a, b]) => a === x && b === y + 1)) desks.push([x, y + 1, 'up']);
  }));
  spots.desks = desks.map(([x, y]) => [x, y, 'up']);
  if (spots.desks.length < 3) errors.push(`only ${spots.desks.length} reachable desks; a theme needs at least 3 (desk tile with walkable floor below)`);

  if (!spots.boss?.length) {
    let boss = null;
    rows.forEach((r, y) => [...r].forEach((_, x) => {
      if (!boss && type(x, y) === 'bossdesk' && type(x - 1, y) === 'bossdesk' && type(x + 1, y) === 'bossdesk' && reachable(x, y - 1)) boss = [x, y - 1, 'down'];
    }));
    if (boss) spots.boss = [boss];
    else if (spots.desks.length > 3) { spots.boss = [spots.desks.pop()]; warn('no boss desk found; the orchestrator gets a normal desk'); }
    else spots.boss = [];
  }

  // activities
  const fallbackActs = fallback?.activities || {};
  const acts = {};
  for (const name of ACTIVITY_NAMES) {
    const a = { ...(fallbackActs[name] || { zone: 'home', pose: 'sit' }), ...((t.activities || {})[name] || {}) };
    if (!POSES.includes(a.pose)) a.pose = fallbackActs[name]?.pose || 'sit';
    if (!['home', 'stay', 'target'].includes(a.zone) && !spots[a.zone]?.length) {
      warn(`activity "${name}" pointed at "${a.zone}", which has no spots; uses the desk instead`);
      a.zone = 'home';
    }
    if (a.at !== undefined && (name !== 'delegating' || !(spots[a.at]?.length >= 2))) {
      warn(`activity "${name}" "at" needs a spot list with at least 2 reachable spots (delegating only); removed`);
      delete a.at;
    }
    if (a.ms !== undefined) a.ms = num(a.ms, 3000, 30_000, 12_000);
    acts[name] = a;
  }

  // rooms
  const clampRect = (r) => {
    if (!Array.isArray(r) || r.length !== 4) return null;
    const [x0, y0, x1, y1] = r.map((v) => Math.round(+v));
    if (![x0, y0, x1, y1].every(Number.isFinite)) return null;
    return [Math.max(0, Math.min(x0, x1)), Math.max(0, Math.min(y0, y1)), Math.min(width - 1, Math.max(x0, x1)), Math.min(rows.length - 1, Math.max(y0, y1))];
  };
  let rooms = (Array.isArray(t.rooms) ? t.rooms : []).map((r, i) => {
    const rect = clampRect(r?.rect);
    if (!rect) return null;
    const room = { id: String(r.id || `room${i}`).replace(/[^\w-]/g, '').slice(0, 30) || `room${i}`, name: String(r.name || r.id || `Ruang ${i + 1}`).slice(0, 40), rect };
    const area = clampRect(r.area);
    if (area) room.area = area;
    return room;
  }).filter(Boolean);
  if (!rooms.length) rooms = [{ id: 'main', name: t.name, rect: [1, 1, width - 2, rows.length - 2], area: [0, 0, width - 1, rows.length - 1] }];

  // palette keys every renderer reads
  for (const [k, v] of Object.entries(fallback?.palette || {})) if (!(k in palette)) palette[k] = v;
  for (const k of Object.keys(palette)) {
    const v = palette[k];
    const ok = Array.isArray(v) ? v.every(isColor) : isColor(v) || /^rgba?\(/.test(String(v));
    if (!ok) { palette[k] = fallback?.palette?.[k] ?? '#888888'; warn(`palette "${k}" was not a colour`); }
  }

  const backdrop = cleanBackdrop(t.backdrop, warn);
  const structures = cleanStructures(t.structures, width, rows.length, colourKeys, warn);

  const out = {
    name: t.name,
    description: String(t.description || '').slice(0, 200),
    tileSize: 16,
    map: rows,
    legend,
    spots,
    rooms,
    zones: t.zones && typeof t.zones === 'object' ? t.zones : {},
    activities: acts,
    ...(t.characters && typeof t.characters === 'object' ? { characters: cleanCharacters(t.characters, warn) } : {}),
    ...(backdrop ? { backdrop } : {}),
    ...(structures.length ? { structures } : {}),
    palette,
  };
  if (t.ambience != null) {
    const style = typeof t.ambience === 'string' ? t.ambience : t.ambience?.style;
    if (AMBIENCE_STYLES.includes(style)) out.ambience = { style };
    else warn(`ambience style "${style}" is unknown; using lofi (choose: ${AMBIENCE_STYLES.join(', ')})`);
  }
  return { ok: errors.length === 0, errors, warnings, theme: out };
}
