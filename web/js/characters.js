// Procedural pixel characters: no sprite sheets needed, every agent gets a unique look.

import { hash } from './world.js';
import { drawOutfitBack, drawOutfitBody, drawOutfitHead, outfitLook } from './outfit2d.js';

const SKINS = ['#f6d2b4', '#eab894', '#d49c72', '#b97b52', '#8f5b3a', '#6a4127'];
const HAIRS = ['#2b1d14', '#4a2f1f', '#1d1d22', '#7b4a2a', '#c48a3a', '#d9c27a', '#8b8b93', '#9c3a2b'];
const PANTS = ['#2f3a56', '#3a3a46', '#4b3a2a', '#24323f', '#45405a'];

export const COLOR_NAMES = {
  red: '#d64545', blue: '#3b7fd6', green: '#3fa65a', yellow: '#e0b13a', purple: '#8b5cf6',
  orange: '#e8823a', pink: '#e46aa8', cyan: '#2cb5c0', teal: '#1f9e8f', gray: '#7d8597', grey: '#7d8597',
};

const ROLE_SHIRTS = {
  boss: '#2c3550', research: '#1f9e8f', coder: '#3b7fd6', tester: '#3fa65a', security: '#c0453f',
  docs: '#d65a95', ops: '#e0822f', generic: '#6b7a99',
};

const ROLE_GEAR = {
  boss: 'tie', research: 'glasses', coder: 'headset', tester: 'cap', security: 'glasses',
  docs: 'glasses', ops: 'cap', generic: 'none',
};

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.max(0, Math.min(255, Math.round(c + amt)));
  const r = f(n >> 16);
  const gg = f((n >> 8) & 255);
  const b = f(n & 255);
  return '#' + ((r << 16) | (gg << 8) | b).toString(16).padStart(6, '0');
}

export function lookFor(agent, theme) {
  const h = hash(agent.agentType || agent.name || agent.id);
  const ch = theme?.characters || {};
  const skins = ch.skins || SKINS;
  const hairs = ch.hairs || HAIRS;
  const role = agent.role || 'generic';
  let shirt = ch.uniform || COLOR_NAMES[agent.color] || ch.shirts?.[role] || ROLE_SHIRTS[role] || ROLE_SHIRTS.generic;
  if (ch.uniform && COLOR_NAMES[agent.color]) shirt = COLOR_NAMES[agent.color];
  const gear = ch.gear?.[role] ?? ROLE_GEAR[role] ?? 'none';
  const look = {
    skin: skins[h % skins.length],
    hair: hairs[(h >>> 5) % hairs.length],
    hairStyle: (h >>> 9) % 3,
    shirt,
    shirtDark: shade(shirt, -28),
    pants: (ch.pants || PANTS)[(h >>> 12) % (ch.pants || PANTS).length],
    shoes: '#1c1c22',
    gear: role === 'coder' && (h >>> 15) % 2 ? 'none' : gear,
    accent: shade(shirt, 40),
    boss: role === 'boss',
    helmet: ch.helmet || false,
  };
  return { ...look, ...outfitLook(look, ch, role) };
}

/**
 * Draws a character with feet centred at (fx, fy) in world pixels.
 * st: { facing: 'up'|'down'|'left'|'right', pose, seated, t, walkPhase, blink }
 */
export function drawCharacter(g, fx, fy, L, st) {
  fx = Math.round(fx);
  fy = Math.round(fy);
  const R = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(fx + x, fy + y, w, h); };
  const { facing, pose, seated, t } = st;
  const dy = seated ? 3 : pose === 'dance' ? -(Math.floor(t / 180) % 2) : 0;
  const step = pose === 'walk' ? Math.floor(st.walkPhase * 2) % 2 : -1;
  const fast = Math.floor(t / 140) % 2;
  const slow = Math.floor(t / 600) % 2;

  // shadow
  if (!seated) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(fx - 5, fy - 1, 10, 2); }

  // legs
  if (!seated) {
    const lUp = step === 0 ? 1 : 0;
    const rUp = step === 1 ? 1 : 0;
    if (facing === 'left' || facing === 'right') {
      R(-2, -5 - lUp, 3, 4, L.pants); R(-2 + (step === 0 ? -1 : 1), -1 - lUp, 3, 1, L.shoes);
      R(0, -5 - rUp, 2, 4, shade(L.pants, -12));
    } else {
      R(-3, -5, 3, 4 - lUp, L.pants); R(-3, -1 - lUp, 3, 1, L.shoes);
      R(1, -5, 3, 4 - rUp, L.pants); R(1, -1 - rUp, 3, 1, L.shoes);
    }
  } else if (facing === 'down') {
    R(-3, -5 + dy - 1, 7, 2, L.pants);
  }

  // body
  const by = -12 + dy;
  drawOutfitBack(R, L, facing, by);
  R(-4, by, 8, 7, L.shirt);
  R(3, by, 1, 7, L.shirtDark);
  if (facing === 'down') {
    if (L.boss) { R(-1, by, 2, 2, '#f2f2f2'); R(0, by + 1, 1, 5, '#c63b3b'); R(-1, by + 2, 1, 1, '#c63b3b'); }
    else R(-2, by, 4, 1, L.shirtDark);
  }
  if (L.helmet) R(-4, by + 5, 8, 1, L.accent);
  drawOutfitBody(R, L, facing, by);

  // arms
  const armL = { x: -6, y: by, h: 6 };
  const armR = { x: 4, y: by, h: 6 };
  let handProp = null;
  if (pose === 'walk') {
    armL.y += step === 0 ? -1 : 0;
    armR.y += step === 1 ? -1 : 0;
  } else if (pose === 'type') {
    armL.y -= fast; armR.y -= 1 - fast; armL.h = 5; armR.h = 5;
  } else if (pose === 'write') {
    armR.y = by - 7 + slow; armR.h = 7; armR.x = 4 + (Math.floor(t / 250) % 3) - 1;
  } else if (pose === 'raise') {
    armR.y = by - 10 - (fast ? 1 : 0); armR.h = 10;
  } else if (pose === 'salute') {
    if (facing === 'left') { armL.y = by - 8; armL.h = 7; armL.x = -5; } else { armR.y = by - 8; armR.h = 7; armR.x = 3; }
  } else if (pose === 'dance') {
    const up = Math.floor(t / 180) % 2;
    armL.y = by - (up ? 9 : 4); armL.h = up ? 9 : 5;
    armR.y = by - (up ? 4 : 9); armR.h = up ? 5 : 9;
  } else if (pose === 'talk') {
    if (fast) { armR.y = by - 3; armR.h = 5; }
  } else if (pose === 'phone') {
    armR.y = by - 5; armR.h = 5; armR.x = 3;
    handProp = 'phone';
  } else if (pose === 'read') {
    handProp = 'book';
  } else if (pose === 'coffee') {
    handProp = 'mug';
  } else if (pose === 'think' && facing === 'down') {
    armR.y = by - 2; armR.h = 4; armR.x = 3;
  }
  const drawArm = (a) => { R(a.x, a.y, 2, a.h, L.shirtDark); R(a.x, a.y + a.h, 2, 1, L.skin); };
  if (facing !== 'right') drawArm(armL);
  if (facing !== 'left') drawArm(armR);

  // head
  const hy = -20 + dy;
  R(-4, hy, 8, 8, L.skin);
  R(-1, hy + 8, 2, 0, L.skin);
  const hairTop = () => {
    if (L.headgear === 'space') return;
    if (L.helmet) { R(-5, hy - 2, 10, 5, L.accent); R(-5, hy - 2, 10, 1, '#ffffff55'); return; }
    if (L.gear === 'cap') { R(-5, hy - 1, 10, 3, L.accent); if (facing === 'down') R(-5, hy + 2, 10, 1, shade(L.accent, -40)); return; }
    R(-4, hy - 1, 8, 3, L.hair);
    if (L.hairStyle === 2) R(-2, hy - 3, 4, 2, L.hair);
  };
  if (facing === 'up') {
    R(-4, hy - 1, 8, 8, L.hair);
    if (L.hairStyle === 1) R(-4, hy + 7, 8, 3, L.hair);
    if (L.gear === 'cap') R(-5, hy - 1, 10, 3, L.accent);
    if (L.helmet) R(-5, hy - 2, 10, 5, L.accent);
    if (L.gear === 'headset') { R(-5, hy + 2, 1, 3, '#202028'); R(4, hy + 2, 1, 3, '#202028'); R(-4, hy - 2, 8, 1, '#202028'); }
  } else {
    hairTop();
    const side = facing === 'left' ? -1 : facing === 'right' ? 1 : 0;
    if (!L.helmet && L.gear !== 'cap') {
      if (side >= 0) R(-4, hy + 1, 1, L.hairStyle === 1 ? 8 : 3, L.hair);
      if (side <= 0) R(3, hy + 1, 1, L.hairStyle === 1 ? 8 : 3, L.hair);
      if (side === 1) R(-4, hy, 3, 6, L.hair);
      if (side === -1) R(1, hy, 3, 6, L.hair);
    }
    const blink = st.blink;
    const eye = '#1b1b22';
    const ey = hy + 4;
    if (side === 0) {
      R(-2, ey, 1, blink ? 1 : 2, eye);
      R(1, ey, 1, blink ? 1 : 2, eye);
      if (L.gear === 'glasses') { R(-3, ey - 1, 3, 3, '#cfe6ff66'); R(0, ey - 1, 3, 3, '#cfe6ff66'); R(-3, ey - 1, 6, 1, '#2a2a33'); }
      if (pose === 'talk' && fast) R(-1, hy + 6, 2, 1, '#7a3b3b');
      else R(-1, hy + 6, 2, 1, shade(L.skin, -40));
    } else {
      R(side > 0 ? 2 : -3, ey, 1, blink ? 1 : 2, eye);
      if (L.gear === 'glasses') R(side > 0 ? 1 : -4, ey - 1, 3, 1, '#2a2a33');
    }
    if (L.gear === 'headset') {
      R(-5, hy + 2, 1, 3, '#202028'); R(4, hy + 2, 1, 3, '#202028'); R(-4, hy - 2, 8, 1, '#202028');
      if (side >= 0) R(2, hy + 6, 2, 1, '#202028');
    }
  }

  drawOutfitHead(R, L, facing, hy);

  // props in hands
  if (handProp === 'book' && facing !== 'up') {
    R(-5, by + 1, 10, 6, '#7a3b2b');
    R(-4, by + 1, 8, 5, '#f1ede2');
    R(0, by + 1, 1, 5, '#b9b3a3');
    const flip = Math.floor(t / 1800) % 4 === 0;
    R(flip ? 1 : -3, by + 2, 2, 1, '#b9b3a3');
    R(-3, by + 4, 2, 1, '#b9b3a3');
    R(2, by + 3, 2, 1, '#b9b3a3');
    R(-6, by + 3, 1, 2, L.skin); R(5, by + 3, 1, 2, L.skin);
  } else if (handProp === 'mug') {
    R(4, by + 3, 3, 3, '#f4f1ea'); R(7, by + 4, 1, 1, '#f4f1ea');
    const sp = Math.floor(t / 250) % 3;
    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.fillRect(fx + 5, fy + by - sp, 1, 1);
    g.fillRect(fx + 6, fy + by - 2 - ((sp + 1) % 3), 1, 1);
  } else if (handProp === 'phone') {
    R(3, hy + 2, 2, 4, '#202028');
  }
}
