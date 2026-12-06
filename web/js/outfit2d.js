// Character outfits: the extra look fields, and their 2D pixel art.

const DEFAULT_HEADGEAR = { astronaut: 'space', military: 'helmet', courier: 'cap', factory: 'hardhat' };

/** A theme value that is either one name for everyone or { role: name, default: name }. */
const forRole = (v, role) => (typeof v === 'string' ? v : v?.[role] ?? v?.default);

/** The look fields an outfit changes. Returns {} for themes that use neither outfit nor headgear. */
export function outfitLook(look, ch, role) {
  const outfit = forRole(ch.outfit, role) || 'casual';
  let headgear = forRole(ch.headgear, role);
  if (!headgear) {
    headgear = DEFAULT_HEADGEAR[outfit] || null;
    if (outfit === 'military' && role === 'boss') headgear = 'beret';
    if (outfit === 'courier' && role === 'ops') headgear = 'moto';
  }
  if (outfit === 'casual' && !headgear) return {};
  const out = { outfit, headgear };
  if (headgear) out.helmet = false;
  // the role colour stays visible as trim, so agents can still be told apart
  out.trim = look.shirt;
  const gearDefaults = {
    space: '#eef1f6', helmet: '#4f5a34', beret: role === 'boss' ? '#8f2f2a' : '#3c4a2a',
    hardhat: role === 'boss' ? '#f4f4f0' : '#f2c230', moto: look.shirt, cap: look.accent,
  };
  out.gearColor = ch.gearColor || gearDefaults[headgear] || look.accent;
  if (outfit === 'astronaut') {
    const suit = ch.suit || '#e4e8ee';
    Object.assign(out, { shirt: suit, shirtDark: '#b9c0cc', pants: suit, shoes: '#8b93a3', boss: false });
  } else if (outfit === 'military') {
    Object.assign(out, { shoes: '#2a2419', boss: false, camo: '#3a3f28' });
  } else if (outfit === 'courier') {
    Object.assign(out, { boss: false, bag: ch.bag || '#d9822b' });
  } else if (outfit === 'factory') {
    Object.assign(out, { vest: ch.vest || '#ff8a1f', boss: false });
  }
  return out;
}

/** Behind the body: packs seen from the front or side. */
export function drawOutfitBack(R, L, facing, by) {
  const pack = L.outfit === 'astronaut' ? '#9aa3b2' : L.outfit === 'courier' ? L.bag : null;
  if (!pack) return;
  if (facing === 'down') R(-6, by - 1, 12, 5, pack);
  else if (facing === 'left') R(3, by - 1, 4, 7, pack);
  else if (facing === 'right') R(-7, by - 1, 4, 7, pack);
}

/** On top of the torso. */
export function drawOutfitBody(R, L, facing, by) {
  if (L.outfit === 'astronaut') {
    R(-4, by + 5, 8, 1, '#7d8597');
    if (facing === 'up') { R(-4, by, 8, 6, '#9aa3b2'); R(-2, by + 1, 4, 2, L.trim); } else R(-3, by + 2, 3, 2, L.trim);
  } else if (L.outfit === 'military') {
    for (const [x, y] of [[-3, 1], [1, 0], [0, 3], [-2, 4]]) R(x, by + y, 2, 1, L.camo);
    R(-4, by + 5, 8, 1, '#2a2419');
  } else if (L.outfit === 'courier') {
    R(-4, by + 3, 8, 1, '#e9ecf5');
    if (facing === 'up') { R(-4, by, 8, 6, L.bag); R(-4, by, 8, 1, '#00000055'); } else if (facing === 'down') { R(0, by, 1, 7, L.shirtDark); R(-3, by, 1, 3, L.bag); R(2, by, 1, 3, L.bag); }
  } else if (L.outfit === 'factory') {
    R(-4, by, 3, 6, L.vest);
    R(1, by, 3, 6, L.vest);
    if (facing === 'up') R(-4, by, 8, 6, L.vest);
    R(-4, by + 3, 8, 1, '#f5f7b0');
  }
}

/** Over the head: hats and helmets. */
export function drawOutfitHead(R, L, facing, hy) {
  const c = L.gearColor;
  const front = facing === 'down';
  const side = facing === 'left' ? -1 : facing === 'right' ? 1 : 0;
  switch (L.headgear) {
    case 'space':
      R(-5, hy - 3, 10, 2, c);
      R(-6, hy - 1, 2, 8, c);
      R(4, hy - 1, 2, 8, c);
      R(-5, hy + 7, 10, 2, c);
      if (facing === 'up') {
        R(-5, hy - 1, 10, 9, c);
        R(-5, hy + 5, 10, 1, '#b9c0cc');
        R(-1, hy - 3, 2, 4, L.trim);
      }
      else {
        // see-through visor on the side the astronaut faces
        const x = side < 0 ? -5 : side > 0 ? -1 : -4;
        const w = side ? 6 : 8;
        R(x, hy + 1, w, 6, '#4aa8d855');
        R(x, hy - 1, w, 2, '#2f5f86');
        R(x + 1, hy + 2, 1, 2, '#ffffffaa');
        if (side) R(side < 0 ? 1 : -5, hy - 1, 4, 8, c);
      }
      break;
    case 'helmet':
      R(-5, hy - 2, 10, 4, c);
      R(-3, hy - 3, 6, 1, c);
      R(-6, hy + 1, 12, 1, c);
      break;
    case 'beret':
      R(-5, hy - 1, 10, 2, c);
      R(-3, hy - 2, 8, 1, c);
      if (front) R(-2, hy, 2, 1, '#e8c35a');
      break;
    case 'hardhat':
      R(-4, hy - 3, 8, 4, c);
      R(-6, hy + 1, 12, 1, c);
      R(-1, hy - 4, 2, 2, c);
      break;
    case 'moto':
      R(-5, hy - 3, 10, 5, c);
      R(-5, hy + 2, 1, 6, c);
      R(4, hy + 2, 1, 6, c);
      if (facing === 'up') R(-5, hy + 2, 10, 6, c);
      else { R(-4, hy + 1, 8, 2, '#1f2933aa'); R(-4, hy + 7, 8, 1, c); }
      break;
    case 'cap':
      R(-5, hy - 2, 10, 4, c);
      if (front) R(-5, hy + 2, 10, 1, '#00000066');
      else if (side) R(side < 0 ? -7 : 4, hy + 1, 3, 1, c);
      break;
    default:
      break;
  }
}
