// The office: tile map from a theme, walkability, path finding and furniture drawing.

import { PALETTE_DEFAULTS } from './core/scene-schema.js';
import { drawStructures2d } from './scenery2d.js';

const WALKABLE = new Set(['floor', 'door']);

export function shadeHex(hex, amt) {
  if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.max(0, Math.min(255, c + amt));
  return '#' + ((f(n >> 16) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255)).toString(16).padStart(6, '0');
}

export function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** 3/4 view of a non-box prop part. (x, bottom) is the lower-left corner of its front. */
function drawShape(g, b, x, bottom, w, h, d, col) {
  const cx = x + w / 2;
  const light = shadeHex(col, 18);
  const path = (fill, trace) => { g.fillStyle = fill; g.beginPath(); trace(); g.fill(); };
  const poly = (fill, ...pts) => path(fill, () => { g.moveTo(...pts[0]); for (const p of pts.slice(1)) g.lineTo(...p); g.closePath(); });
  const oval = (fill, y, ry) => path(fill, () => g.ellipse(cx, y, w / 2, Math.max(0.5, ry), 0, 0, Math.PI * 2));
  if (b.shape === 'sphere') {
    oval(col, bottom - (h + d) / 2, (h + d) / 2);
  } else if (b.shape === 'dome') {
    path(col, () => g.ellipse(cx, bottom - d / 2, w / 2, h + d / 2, 0, Math.PI, Math.PI * 2));
    oval(col, bottom - d / 2, d / 2);
  } else if (b.shape === 'cylinder') {
    if (b.axis === 'x' || b.axis === 'z') {
      path(col, () => g.roundRect(x, bottom - h - d / 2, w, h + d / 2, Math.min(w, h) / 2));
    } else {
      oval(col, bottom - d / 2, d / 2);
      g.fillStyle = col;
      g.fillRect(x, bottom - h - d / 2, w, h);
      oval(light, bottom - h - d / 2, d / 2);
    }
  } else {
    // cone, pyramid and prism read as a roof: a triangle
    if (b.shape === 'cone') oval(col, bottom - d / 2, d / 2);
    const base = b.shape === 'cone' ? bottom - d / 2 : bottom;
    poly(col, [x, base], [cx, bottom - h - d / 2], [x + w, base]);
    poly(light, [cx, bottom - h - d / 2], [x + w, base], [cx, base]);
  }
}

export class World {
  constructor(theme) {
    this.theme = theme;
    this.T = theme.tileSize || 16;
    this.P = { ...PALETTE_DEFAULTS, ...theme.palette };
    this.rows = theme.map;
    this.h = this.rows.length;
    this.w = Math.max(...this.rows.map((r) => r.length));
    this.pxW = this.w * this.T;
    this.pxH = this.h * this.T;
    this.cells = [];
    for (let y = 0; y < this.h; y++) {
      const row = [];
      for (let x = 0; x < this.w; x++) {
        const ch = this.rows[y][x] ?? '#';
        row.push({ ch, ...(theme.legend[ch] || { type: 'wall' }) });
      }
      this.cells.push(row);
    }
    this.spots = theme.spots;
    this.furniture = [];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const c = this.cells[y][x];
        if (!WALKABLE.has(c.type) && c.type !== 'wall' && c.type !== 'void') this.furniture.push({ x, y, cell: c, seed: hash(`${x},${y}`) });
      }
    }
    this.chairs = (this.spots.desks || []).map(([x, y]) => ({ x, y }));
    this.screens = new Map();
    this.load = { server: 0, whiteboard: 0, lounge: 0 };
  }

  cell(x, y) { return this.cells[y]?.[x] || { type: 'wall' }; }

  /** Room containing tile (x, y). Rooms with an explicit `area` are catch-alls and checked last. */
  roomAt(x, y) {
    const rooms = this.theme.rooms || [];
    const inside = (r) => x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3];
    return rooms.find((r) => !r.area && inside(r.rect)) || rooms.find((r) => r.area && inside(r.area)) || null;
  }

  /** Floor-only texture for the 3D view (walls and furniture are built as meshes). */
  renderFloorTexture() {
    const c = document.createElement('canvas');
    c.width = this.pxW;
    c.height = this.pxH;
    const g = c.getContext('2d');
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const cell = this.cell(x, y);
        if (cell.type === 'wall') { g.fillStyle = this.P.wallTrim; g.fillRect(x * this.T, y * this.T, this.T, this.T); continue; }
        this.drawGround(g, x, y);
      }
    }
    return c;
  }

  /** Draws one furniture tile's 2D art into a small canvas (used as a texture by the 3D view). */
  furnitureSprite(f, t, w = this.T, h = 26, top = 10) {
    const c = f.sprite || (f.sprite = document.createElement('canvas'));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d');
    g.clearRect(0, 0, w, h);
    g.save();
    g.translate(-f.x * this.T, -f.y * this.T + top);
    this.drawFurniture(g, f, t);
    g.restore();
    return c;
  }
  walkable(x, y) { return WALKABLE.has(this.cell(x, y).type); }

  /** Breadth-first path on the tile grid. The goal may be a seat (couch). */
  path(from, to) {
    const key = (x, y) => y * this.w + x;
    const goal = key(to.x, to.y);
    const start = key(from.x, from.y);
    if (start === goal) return [];
    const prev = new Map([[start, -1]]);
    const queue = [start];
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (queue.length) {
      const cur = queue.shift();
      if (cur === goal) break;
      const cx = cur % this.w;
      const cy = (cur / this.w) | 0;
      for (const [dx, dy] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
        const k = key(nx, ny);
        if (prev.has(k)) continue;
        if (k !== goal && !this.walkable(nx, ny)) continue;
        prev.set(k, cur);
        queue.push(k);
      }
    }
    if (!prev.has(goal)) return null;
    const out = [];
    for (let k = goal; k !== start; k = prev.get(k)) out.push({ x: k % this.w, y: (k / this.w) | 0 });
    return out.reverse();
  }

  /** Nearest walkable tile to (x, y), for actors that end up somewhere odd. */
  nearestWalkable(x, y) {
    if (this.walkable(x, y)) return { x, y };
    for (let r = 1; r < 6; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (this.walkable(x + dx, y + dy)) return { x: x + dx, y: y + dy };
        }
      }
    }
    return { x, y };
  }

  // ---------- static layer: floors and walls ----------

  renderStatic() {
    const c = document.createElement('canvas');
    c.width = this.pxW;
    c.height = this.pxH;
    const g = c.getContext('2d');
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) this.drawGround(g, x, y);
    }
    drawStructures2d(g, this);
    this.staticLayer = c;
    return c;
  }

  drawGround(g, x, y) {
    const { T, P } = this;
    const c = this.cell(x, y);
    const px = x * T;
    const py = y * T;
    const R = (ax, ay, w, h, col) => { g.fillStyle = col; g.fillRect(px + ax, py + ay, w, h); };
    if (c.type === 'void') return; // left transparent: the backdrop shows through
    if (c.type === 'wall') {
      const below = this.cell(x, y + 1);
      if (y + 1 < this.h && below.type !== 'wall') {
        R(0, 0, T, 5, P.wallTop);
        R(0, 5, T, T - 5, P.wall);
        R(0, T - 2, T, 2, P.baseboard);
        R(0, 5, T, 1, P.wallTrim);
      } else {
        R(0, 0, T, T, P.wallTop);
        R(0, T - 1, T, 1, P.wallTrim);
        if (this.cell(x - 1, y).type !== 'wall') R(0, 0, 1, T, P.wallTrim);
        if (this.cell(x + 1, y).type !== 'wall') R(T - 1, 0, 1, T, P.wallTrim);
      }
      return;
    }
    const base = c.type === 'floor' ? (c.variant || 'floor') : (c.base || this.neighborBase(x, y));
    this.drawFloor(g, px, py, base, x, y);
    if (c.type === 'door') {
      R(1, 0, 14, T, P.door);
      R(3, 2, 10, 12, P.doormat);
    }
  }

  neighborBase(x, y) {
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const n = this.cell(x + dx, y + dy);
      if (n.type === 'floor') return n.variant || 'floor';
    }
    return 'floor';
  }

  drawFloor(g, px, py, base, x, y) {
    const { T, P } = this;
    const R = (ax, ay, w, h, col) => { g.fillStyle = col; g.fillRect(px + ax, py + ay, w, h); };
    if (base === 'carpet' || base === 'carpet2') {
      R(0, 0, T, T, P[base]);
      const dot = P[base + 'Dot'];
      for (let i = 0; i < T; i += 4) for (let j = (i / 4) % 2 ? 2 : 0; j < T; j += 4) R(j, i, 1, 1, dot);
    } else if (base === 'grass' || base === 'dirt') {
      R(0, 0, T, T, P[base]);
      for (let i = 0; i < 9; i++) {
        const k = hash(`${x},${y},${i}`);
        R(k % (T - 1), (k >>> 8) % (T - 1), base === 'grass' ? 1 : 2, base === 'grass' ? 2 : 1, P[base + 'Dot']);
      }
    } else if (base === 'asphalt') {
      R(0, 0, T, T, P.asphalt);
      for (let i = 0; i < 6; i++) {
        const k = hash(`${x},${y},${i}`);
        R(k % T, (k >>> 8) % T, 1, 1, P.asphaltLine);
      }
    } else if (base === 'metal') {
      R(0, 0, T, T, P.metal);
      R(0, 0, T, 1, P.metalLine);
      R(0, 0, 1, T, P.metalLine);
      for (const [ax, ay] of [[2, 2], [13, 2], [2, 13], [13, 13]]) R(ax, ay, 1, 1, P.metalLine);
    } else if (base === 'tile') {
      R(0, 0, T, T, P.tile);
      R(0, 0, T, 1, P.tileLine);
      R(0, 0, 1, T, P.tileLine);
    } else {
      R(0, 0, T, T, (x + y) % 2 ? P.floor : P.floorAlt);
      R(0, 7, T, 1, P.floorLine);
      R(0, 15, T, 1, P.floorLine);
      const off = (x * 5 + y * 3) % 12;
      R(off, 0, 1, 7, P.floorLine);
      R((off + 7) % 14, 8, 1, 7, P.floorLine);
    }
  }

  // ---------- furniture, drawn every frame and depth-sorted with characters ----------

  drawables(t) {
    const out = [];
    for (const f of this.furniture) {
      out.push({ y: (f.y + 1) * this.T - 0.6, draw: (g) => this.drawFurniture(g, f, t) });
    }
    for (const ch of this.chairs) {
      out.push({ y: (ch.y + 1) * this.T - 0.8, draw: (g) => this.drawChairSeat(g, ch) });
      out.push({ y: (ch.y + 1) * this.T + 0.4, draw: (g) => this.drawChairBack(g, ch) });
    }
    return out;
  }

  drawChairSeat(g, ch) {
    const { T, P } = this;
    const px = ch.x * T;
    const py = ch.y * T;
    g.fillStyle = P.chair;
    g.fillRect(px + 4, py + 9, 8, 4);
    g.fillRect(px + 7, py + 13, 2, 2);
    g.fillRect(px + 4, py + 15, 8, 1);
  }

  drawChairBack(g, ch) {
    const { T, P } = this;
    const px = ch.x * T;
    const py = ch.y * T;
    g.fillStyle = P.chair;
    g.fillRect(px + 4, py + 6, 8, 7);
    g.fillStyle = P.chairLight;
    g.fillRect(px + 5, py + 7, 6, 1);
  }

  drawFurniture(g, f, t) {
    const { T, P } = this;
    const px = f.x * T;
    const py = f.y * T;
    const R = (ax, ay, w, h, col) => { g.fillStyle = col; g.fillRect(px + ax, py + ay, w, h); };
    const s = f.seed;
    switch (f.cell.type) {
      case 'desk': {
        R(0, 4, T, 10, P.deskTop);
        R(0, 13, T, 3, P.deskEdge);
        R(1, 14, 2, 2, P.desk);
        R(T - 3, 14, 2, 2, P.desk);
        // monitor facing the seat south of the desk
        R(2, -4, 12, 9, P.monitor);
        R(7, 5, 2, 2, P.monitor);
        R(5, 7, 6, 1, P.monitor);
        this.drawScreen(g, px + 3, py - 3, 10, 7, this.screens.get(`${f.x},${f.y + 1}`), t, s);
        R(4, 9, 8, 2, P.keyboard);
        if (s % 3 === 0) { R(13, 7, 2, 3, P.cup); R(15, 8, 1, 1, P.cup); }
        if (s % 4 === 1) { R(1, 6, 3, 4, P.paper); }
        break;
      }
      case 'bossdesk': {
        const left = this.cell(f.x - 1, f.y).type === 'bossdesk';
        const right = this.cell(f.x + 1, f.y).type === 'bossdesk';
        R(0, 2, T, 12, P.bossDeskTop);
        R(0, 12, T, 4, P.bossDesk);
        if (!left) R(0, 2, 1, 14, P.bossDesk);
        if (!right) R(T - 1, 2, 1, 14, P.bossDesk);
        if (left && right) {
          // monitor seen from the back, the boss sits north of the desk
          R(3, -2, 10, 7, P.monitor);
          R(4, -1, 8, 1, P.serverEdge);
          R(5, 13, 6, 2, '#d8c27a');
        } else if (!left) {
          R(3, 4, 6, 4, P.paper);
          R(4, 5, 4, 1, P.paperLine);
          R(5, 6, 4, 1, P.paperLine);
        } else {
          R(9, 1, 2, 6, P.monitor);
          R(7, 0, 6, 2, '#e8c35a');
          R(4, 6, 3, 3, P.cup);
        }
        break;
      }
      case 'bookshelf': {
        R(0, -10, T, 26, P.shelf);
        R(1, -9, T - 2, 24, P.shelfLight);
        for (let row = 0; row < 3; row++) {
          const by = -8 + row * 8;
          let bx = 2;
          let k = s + row * 7;
          while (bx < T - 2) {
            const w = 1 + (k % 2) + (k % 5 === 0 ? 1 : 0);
            const hgt = 5 + (k % 3 === 0 ? 1 : 0);
            R(bx, by + (6 - hgt), Math.min(w, T - 2 - bx), hgt, P.books[k % P.books.length]);
            bx += w + (k % 7 === 0 ? 1 : 0);
            k = (k * 31 + 7) >>> 0;
          }
          R(1, by + 6, T - 2, 1, P.shelf);
        }
        break;
      }
      case 'whiteboard': {
        const left = this.cell(f.x - 1, f.y).type === 'whiteboard';
        const right = this.cell(f.x + 1, f.y).type === 'whiteboard';
        R(0, -9, T, 16, P.board);
        R(0, -10, T, 1, P.boardFrame);
        R(0, 6, T, 2, P.boardFrame);
        if (!left) R(0, -10, 1, 18, P.boardFrame);
        if (!right) R(T - 1, -10, 1, 18, P.boardFrame);
        const progress = this.load.whiteboard;
        const lines = 2 + (s % 2) + Math.floor(progress * 3);
        for (let i = 0; i < Math.min(lines, 5); i++) {
          const w = 4 + ((s >>> (i * 3)) % 9);
          R(2 + (i % 2) * 2, -7 + i * 3, w, 1, P.ink[(s + i) % P.ink.length]);
        }
        if (!right) R(T - 6, 4, 4, 2, P.ink[0]);
        break;
      }
      case 'server': {
        R(1, -10, T - 2, 25, P.server);
        R(1, -10, T - 2, 1, P.serverEdge);
        R(1, 14, T - 2, 1, P.serverEdge);
        const busy = this.load.server;
        const rate = busy ? 90 : 450;
        for (let u = 0; u < 6; u++) {
          const uy = -8 + u * 4;
          R(2, uy, T - 4, 3, P.serverEdge);
          for (let l = 0; l < 3; l++) {
            const on = ((Math.floor(t / rate) + s + u * 3 + l * 5) % (busy ? 3 : 5)) !== 0;
            R(4 + l * 3, uy + 1, 1, 1, on ? (l === 2 && u % 3 === 0 ? P.ledAlt : P.led) : P.ledOff);
          }
          R(T - 6, uy + 1, 3, 1, P.server);
        }
        break;
      }
      case 'coffee': {
        R(1, 2, 14, 13, P.coffee);
        R(2, 3, 12, 4, P.serverEdge);
        R(10, 4, 2, 2, P.coffeeAccent);
        R(5, 9, 6, 4, P.monitor);
        R(6, 11, 3, 2, P.cup);
        if (this.load.lounge && Math.floor(t / 300) % 2) R(7, 7, 1, 2, 'rgba(255,255,255,0.55)');
        break;
      }
      case 'plant': {
        R(4, 9, 8, 6, P.pot);
        R(4, 14, 8, 1, P.potDark);
        R(3, 8, 10, 2, P.potDark);
        R(5, -2, 6, 10, P.leaf);
        R(2, 1, 4, 6, P.leafDark);
        R(10, 0, 4, 6, P.leafDark);
        R(7, -5, 3, 5, P.leaf);
        R(6, 2, 2, 2, P.leafDark);
        break;
      }
      case 'couch': {
        const left = this.cell(f.x - 1, f.y).type === 'couch';
        const right = this.cell(f.x + 1, f.y).type === 'couch';
        R(0, -2, T, 8, P.couchDark);
        R(0, 6, T, 8, P.couch);
        R(0, 13, T, 2, P.couchDark);
        if (!left) R(0, -2, 3, 16, P.couchDark);
        if (!right) R(T - 3, -2, 3, 16, P.couchDark);
        R(left ? 0 : 3, 7, 1, 6, P.couchDark);
        break;
      }
      case 'table': {
        R(0, 3, T, 9, P.table);
        R(0, 11, T, 3, P.tableEdge);
        if (s % 2) { R(5, 5, 3, 3, P.cup); }
        else { R(3, 5, 6, 4, P.paper); }
        break;
      }
      case 'prop':
        this.drawProp(g, px, py, f.cell);
        break;
      default:
        R(2, 2, T - 4, T - 4, P.desk);
    }
  }

  color(c) {
    const v = this.P[c];
    return typeof v === 'string' ? v : (Array.isArray(v) ? v[0] : c);
  }

  /** A theme-defined prop: its own 2D sprite, or a 3/4 view drawn from its 3D boxes. */
  drawProp(g, px, py, cell) {
    const T = this.T;
    if (cell.sprite?.length) {
      for (const r of cell.sprite) {
        g.fillStyle = this.color(r.color);
        g.fillRect(px + r.rect[0], py + r.rect[1], r.rect[2], r.rect[3]);
      }
      return;
    }
    const boxes = [...(cell.boxes || [])].sort((a, b) => a.at[2] - b.at[2] || a.at[1] - b.at[1]);
    for (const b of boxes) {
      const [w, h, d] = b.size;
      const [x, y, z] = b.at;
      const left = Math.round((x + 0.5 - w / 2) * T);
      const width = Math.max(1, Math.round(w * T));
      const front = Math.round((z + 0.5 + d / 2) * T - y * T * 0.75);
      const height = Math.max(1, Math.round(h * T * 0.75));
      const depth = Math.max(1, Math.round(d * T * 0.5));
      const col = this.color(b.color);
      if (b.shape && b.shape !== 'box') {
        drawShape(g, b, px + left, py + front, width, height, depth, col);
        continue;
      }
      g.fillStyle = shadeHex(col, 18);
      g.fillRect(px + left, py + front - height - depth, width, depth);
      g.fillStyle = col;
      g.fillRect(px + left, py + front - height, width, height);
    }
  }

  drawScreen(g, x, y, w, h, mode, t, s) {
    const P = this.P;
    const R = (ax, ay, ww, hh, col) => { g.fillStyle = col; g.fillRect(x + ax, y + ay, ww, hh); };
    if (!mode) { R(0, 0, w, h, P.screenOff); R(1, 1, 2, 1, 'rgba(255,255,255,0.08)'); return; }
    if (mode === 'doc') {
      R(0, 0, w, h, P.paper);
      const off = Math.floor(t / 700) % 3;
      for (let i = 0; i < 3; i++) R(1, 1 + i * 2, 3 + ((s + i + off) % 6), 1, P.paperLine);
      return;
    }
    R(0, 0, w, h, P.screenOn);
    if (mode === 'wait') {
      if (Math.floor(t / 400) % 2) { R(4, 1, 2, 3, '#f5c542'); R(4, 5, 2, 1, '#f5c542'); }
      return;
    }
    const tick = Math.floor(t / (mode === 'code' ? 160 : 900));
    const rows = mode === 'code' ? 3 : 2;
    for (let i = 0; i < rows; i++) {
      const k = (s + (tick + i) * 2654435761) >>> 0;
      R(1 + (k % 3), 1 + i * 2, 2 + (k % 6), 1, P.code[k % P.code.length]);
    }
    if (mode !== 'code' && Math.floor(t / 500) % 2) R(8, 5, 1, 1, '#ffffff');
  }
}
