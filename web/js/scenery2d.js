// 2D scenery: what is drawn behind the map (backdrop) and the room-level structures on it.

import { BACKDROP_DEFAULTS, PALETTE_DEFAULTS } from './core/scene-schema.js';

/** A repeatable pseudo-random number in [0, 1) for item i. */
export function noise(i, salt = 0) {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

/** Fills the whole canvas (screen space) behind the map. */
export function drawBackdrop2d(g, w, h, theme, t) {
  const type = theme.backdrop?.type;
  if (!BACKDROP_DEFAULTS[type]) {
    g.fillStyle = theme.palette.bg;
    g.fillRect(0, 0, w, h);
    return;
  }
  const b = { ...BACKDROP_DEFAULTS[type], ...theme.backdrop };
  const unit = Math.max(1, Math.round(Math.min(w, h) / 300));
  const dot = (x, y, ww, hh, col) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), ww, hh); };
  if (type === 'sky') {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, b.color);
    grad.addColorStop(1, b.color2);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) {
      const x = ((noise(i, 1) * w + t * 0.004 * (1 + noise(i, 2))) % (w + 80 * unit)) - 60 * unit;
      const y = noise(i, 3) * h;
      for (const [dx, dy, ww] of [[0, 0, 44], [10, -6, 22], [6, 6, 30]]) dot(x + dx * unit, y + dy * unit, ww * unit, 8 * unit, 'rgba(255,255,255,0.7)');
    }
    return;
  }
  g.fillStyle = b.color;
  g.fillRect(0, 0, w, h);
  if (type === 'terrain') {
    for (let i = 0; i < 700; i++) dot(noise(i, 1) * w, noise(i, 2) * h, 3 * unit, 2 * unit, b.color2);
    if (b.scatter === 'none') return;
    for (let i = 0; i < 90; i++) {
      const x = noise(i, 4) * w;
      const y = noise(i, 5) * h;
      if (b.scatter === 'rocks') {
        dot(x, y, 9 * unit, 5 * unit, '#7c7a72');
        dot(x + 2 * unit, y - 2 * unit, 5 * unit, 3 * unit, '#9a988f');
      } else {
        dot(x + 4 * unit, y + 8 * unit, 2 * unit, 5 * unit, '#5a422c');
        for (let k = 0; k < 3; k++) dot(x + (3 - k * 1.5) * unit, y + (6 - k * 4) * unit - 2 * unit, Math.round((4 + k * 3) * unit), 4 * unit, k % 2 ? '#2f5a2e' : '#38692f');
      }
    }
    return;
  }
  // space
  for (let i = 0; i < 220; i++) {
    const on = Math.floor(t / 600 + noise(i, 3) * 9) % 9;
    dot(noise(i, 1) * w, noise(i, 2) * h, unit, unit, on ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.25)');
  }
  if (!b.planet) return;
  const r = Math.min(w, h) * 0.55;
  const cx = r * 0.25;
  const cy = h - r * 0.15;
  const disc = (rr, col) => { g.fillStyle = col; g.beginPath(); g.arc(cx, cy, rr, 0, Math.PI * 2); g.fill(); };
  disc(r * 1.05, 'rgba(120,180,255,0.18)');
  g.save();
  disc(r, b.ocean);
  g.clip();
  const turn = (t / 90_000) % 1; // one rotation every 90 s
  for (let i = 0; i < 26; i++) {
    const lon = ((noise(i, 6) + turn) % 1) * Math.PI * 2 - Math.PI;
    if (Math.abs(lon) > Math.PI / 2) continue;
    const lat = (noise(i, 7) - 0.5) * 2.4;
    const x = cx + Math.sin(lon) * Math.cos(lat) * r;
    const y = cy + Math.sin(lat) * r;
    const size = r * (0.06 + noise(i, 8) * 0.14);
    g.fillStyle = i % 5 === 0 ? 'rgba(255,255,255,0.6)' : b.land;
    g.beginPath();
    g.ellipse(x, y, Math.max(1, size * Math.cos(lon)), size * 0.7, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

/** Hull and tent outlines, drawn on the floor layer so they never cover a character. */
export function drawStructures2d(g, world) {
  const T = world.T;
  const P = { ...PALETTE_DEFAULTS, ...world.P };
  for (const s of world.theme.structures || []) {
    const [x0, y0, x1, y1] = s.rect;
    const x = x0 * T;
    const y = y0 * T;
    const w = (x1 - x0 + 1) * T;
    const h = (y1 - y0 + 1) * T;
    const tube = s.type === 'tube';
    const main = world.color(s.color || (tube ? P.hull : P.canvas));
    const trim = world.color(s.trim || (tube ? P.hullTrim : P.canvasTrim));
    const along = s.axis ? s.axis === 'x' : w >= h;
    const R = (ax, ay, ww, hh, col) => { g.fillStyle = col; g.fillRect(ax, ay, ww, hh); };
    const band = 5;
    // the two long sides
    if (along) { R(x, y, w, band, main); R(x, y + h - band, w, band, main); } else { R(x, y, band, h, main); R(x + w - band, y, band, h, main); }
    if (tube) {
      const len = along ? w : h;
      for (let k = 0; k <= len; k += T * 3) {
        const p = Math.min(k, len - 2);
        g.globalAlpha = 0.45;
        if (along) R(x + p, y, 2, h, trim); else R(x, y + p, w, 2, trim);
        g.globalAlpha = 1;
      }
    } else {
      g.globalAlpha = 0.18;
      R(x, y, w, h, main);
      g.globalAlpha = 0.7;
      if (along) R(x, y + h / 2 - 1, w, 2, trim); else R(x + w / 2 - 1, y, 2, h, trim);
      g.globalAlpha = 1;
      for (const [px, py] of [[x, y], [x + w - 5, y], [x, y + h - 5], [x + w - 5, y + h - 5]]) R(px, py, 5, 5, trim);
    }
    if (along) { R(x, y, w, 1, trim); R(x, y + h - 1, w, 1, trim); } else { R(x, y, 1, h, trim); R(x + w - 1, y, 1, h, trim); }
  }
}
