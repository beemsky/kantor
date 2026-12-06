// 3D scenery: prop shapes, the backdrop around the map, and cutaway structures (tube hulls, tents).

import * as THREE from 'three';
import { BACKDROP_DEFAULTS, PALETTE_DEFAULTS } from './core/scene-schema.js';
import { noise } from './scenery2d.js';

const shapeCache = new Map();

/** Geometry filling a w x h x d box centred on the origin. */
export function shapeGeometry(shape, [w, h, d], axis) {
  const key = `${shape}|${w}|${h}|${d}|${axis || ''}`;
  if (shapeCache.has(key)) return shapeCache.get(key);
  let geo;
  if (shape === 'cylinder') {
    geo = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
    if (axis === 'x') geo.rotateZ(Math.PI / 2);
    if (axis === 'z') geo.rotateX(Math.PI / 2);
  } else if (shape === 'cone') {
    geo = new THREE.ConeGeometry(0.5, 1, 16);
  } else if (shape === 'pyramid') {
    geo = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4);
    geo.rotateY(Math.PI / 4);
  } else if (shape === 'prism') {
    const tri = new THREE.Shape([new THREE.Vector2(-0.5, -0.5), new THREE.Vector2(0.5, -0.5), new THREE.Vector2(0, 0.5)]);
    geo = new THREE.ExtrudeGeometry(tri, { depth: 1, bevelEnabled: false });
    geo.translate(0, 0, -0.5);
    if (axis === 'x') geo.rotateY(Math.PI / 2);
  } else if (shape === 'sphere') {
    geo = new THREE.SphereGeometry(0.5, 16, 12);
  } else if (shape === 'dome') {
    geo = new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    geo.scale(1, 2, 1);
    geo.translate(0, -0.5, 0);
  } else {
    geo = new THREE.BoxGeometry(1, 1, 1);
  }
  geo.scale(w, h, d);
  shapeCache.set(key, geo);
  return geo;
}

const lambert = (color, opts) => new THREE.MeshLambertMaterial({ color, ...opts });

function texture(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d'));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Adds the theme's backdrop around a stage of size { w, h } tiles.
 * Returns a list of per-frame animation callbacks (t in ms).
 */
export function buildBackdrop(scene, theme, size) {
  const type = theme.backdrop?.type;
  if (!BACKDROP_DEFAULTS[type]) return [];
  const b = { ...BACKDROP_DEFAULTS[type], ...theme.backdrop };
  const cx = size.w / 2;
  const cz = size.h / 2;
  const span = Math.max(size.w, size.h, 24);
  const anim = [];

  if (type === 'sky') {
    scene.background = texture(4, 256, (g) => {
      const grad = g.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0, b.color);
      grad.addColorStop(1, b.color2);
      g.fillStyle = grad;
      g.fillRect(0, 0, 4, 256);
    });
    const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75 });
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const range = span * 3;
    for (let i = 0; i < 26; i++) {
      const cloud = new THREE.Mesh(geo, mat);
      const x0 = noise(i, 1) * range;
      cloud.position.set(0, -8 - noise(i, 2) * 14, cz + (noise(i, 3) - 0.5) * range);
      cloud.scale.set(2 + noise(i, 4) * 3, 0.6, 1.2 + noise(i, 5) * 2);
      scene.add(cloud);
      anim.push((t) => { cloud.position.x = cx - range / 2 + ((x0 + t * 0.0005) % range); });
    }
    return anim;
  }

  if (type === 'terrain') {
    scene.background = new THREE.Color(b.sky);
    const reach = span * 6;
    const tex = texture(256, 256, (g) => {
      g.fillStyle = b.color;
      g.fillRect(0, 0, 256, 256);
      g.fillStyle = b.color2;
      for (let i = 0; i < 900; i++) g.fillRect(noise(i, 1) * 256, noise(i, 2) * 256, 3, 2);
    });
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(reach / 12, reach / 12);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(reach, reach), new THREE.MeshLambertMaterial({ map: tex }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(cx, -0.03, cz);
    ground.receiveShadow = true;
    scene.add(ground);
    if (b.scatter === 'none') return anim;
    const rocks = b.scatter === 'rocks';
    const geo = rocks ? new THREE.IcosahedronGeometry(0.5, 0) : new THREE.ConeGeometry(0.6, 1.7, 7);
    const spots = [];
    for (let i = 0; spots.length < 140 && i < 1000; i++) {
      const x = cx + (noise(i, 6) - 0.5) * span * 2.6;
      const z = cz + (noise(i, 7) - 0.5) * span * 2.6;
      if (x > -2 && x < size.w + 2 && z > -2 && z < size.h + 2) continue; // keep clear of the map
      spots.push([x, z, 0.6 + noise(i, 8) * 0.8]);
    }
    const mesh = new THREE.InstancedMesh(geo, lambert(rocks ? '#8a877d' : '#356336', { flatShading: true }), spots.length);
    const m4 = new THREE.Matrix4();
    spots.forEach(([x, z, s], i) => {
      m4.makeScale(s, rocks ? s * 0.6 : s, s).setPosition(x, (rocks ? 0.2 : 0.85) * s, z);
      mesh.setMatrixAt(i, m4);
    });
    scene.add(mesh);
    return anim;
  }

  // space
  scene.background = new THREE.Color(b.color);
  const positions = [];
  for (let i = 0; i < 1400; i++) {
    const a = noise(i, 1) * Math.PI * 2;
    const y = noise(i, 2) * 2 - 1;
    const r = Math.sqrt(1 - y * y);
    positions.push(cx + Math.cos(a) * r * 260, y * 260, cz + Math.sin(a) * r * 260);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#ffffff', size: 1.6, sizeAttenuation: false })));
  if (!b.planet) return anim;
  const tex = texture(512, 256, (g) => {
    g.fillStyle = b.ocean;
    g.fillRect(0, 0, 512, 256);
    const blob = (x, y, rx, ry, col) => {
      g.fillStyle = col;
      for (const wrap of [-512, 0, 512]) { g.beginPath(); g.ellipse(x + wrap, y, rx, ry, 0, 0, Math.PI * 2); g.fill(); }
    };
    for (let i = 0; i < 90; i++) blob((noise(i % 9, 3) * 512 + noise(i, 4) * 90) % 512, 50 + noise(i % 9, 5) * 150 + noise(i, 6) * 40, 6 + noise(i, 7) * 22, 4 + noise(i, 8) * 14, b.land);
    for (let i = 0; i < 70; i++) blob(noise(i, 9) * 512, noise(i, 10) * 256, 8 + noise(i, 11) * 30, 2 + noise(i, 12) * 5, 'rgba(255,255,255,0.45)');
    g.fillStyle = '#eef4fb';
    g.fillRect(0, 0, 512, 10);
    g.fillRect(0, 246, 512, 10);
  });
  const radius = span * 0.7;
  const earth = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 32), new THREE.MeshLambertMaterial({ map: tex }));
  earth.position.set(cx - span * 0.55, -radius - span * 0.45, cz - span * 0.5);
  earth.rotation.z = 0.35;
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.04, 48, 32),
    new THREE.MeshBasicMaterial({ color: '#7ab8ff', transparent: true, opacity: 0.22, side: THREE.BackSide, depthWrite: false }),
  );
  halo.position.copy(earth.position);
  scene.add(earth, halo);
  anim.push((t) => { earth.rotation.y = t * 0.00005; });
  return anim;
}

function mesh(group, geo, mat) {
  const m = new THREE.Mesh(geo, mat);
  group.add(m);
  return m;
}

function rod(group, from, to, thick, mat) {
  const a = new THREE.Vector3(...from);
  const dir = new THREE.Vector3(...to).sub(a);
  const m = mesh(group, new THREE.CylinderGeometry(thick, thick, dir.length(), 6), mat);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

/**
 * Cutaway shells: the far (inward facing) side is solid and the near side is a faint glaze,
 * so characters stay visible from any camera angle.
 */
function shell(group, geo, color, glaze) {
  mesh(group, geo, lambert(color, { side: THREE.BackSide }));
  if (glaze > 0) mesh(group, geo, lambert(color, { transparent: true, opacity: glaze, depthWrite: false }));
}

function tube(g, len, r, h, color, trim, glaze, caps, belly) {
  const arch = (start) => {
    const geo = new THREE.CylinderGeometry(1, 1, len, 28, 1, true, start, Math.PI);
    geo.rotateZ(Math.PI / 2);
    return geo;
  };
  shell(g, arch(0).scale(1, h, r), color, glaze);
  if (belly) mesh(g, arch(Math.PI).scale(1, Math.min(h, r), r), lambert(color)).position.y = -0.04;
  const trimMat = lambert(trim);
  const ribs = Math.max(1, Math.round(len / 3));
  for (let i = 0; i <= ribs; i++) {
    const x = -len / 2 + (len * i) / ribs;
    const points = [];
    for (let k = 0; k <= 20; k++) points.push(new THREE.Vector3(x, Math.sin((k / 20) * Math.PI) * h, -Math.cos((k / 20) * Math.PI) * r));
    mesh(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 28, 0.045, 5), trimMat);
  }
  for (const z of [-r, r]) rod(g, [-len / 2, 0.04, z], [len / 2, 0.04, z], 0.08, trimMat);
  if (!caps) return;
  for (const s of [-1, 1]) {
    const geo = new THREE.CircleGeometry(1, 28, 0, Math.PI);
    geo.rotateY((s * Math.PI) / 2);
    geo.scale(1, h, r);
    geo.translate((s * len) / 2, 0, 0);
    shell(g, geo, color, 0);
  }
}

function tent(g, len, r, h, color, trim, glaze, caps) {
  const eave = Math.min(1.15, h * 0.6);
  const section = [[-r, 0], [-r, eave], [0, h], [r, eave], [r, 0]]; // [z, y]
  const verts = [];
  const tri = (...p) => { for (const v of p) verts.push(...v); };
  const a = -len / 2;
  const b = len / 2;
  const at = (x, i) => [x, section[i][1], section[i][0]];
  for (let i = 0; i < section.length - 1; i++) {
    tri(at(a, i), at(a, i + 1), at(b, i + 1));
    tri(at(a, i), at(b, i + 1), at(b, i));
  }
  if (caps) {
    const order = [4, 0, 1, 2, 3];
    for (let i = 1; i < order.length - 1; i++) {
      tri(at(b, order[0]), at(b, order[i]), at(b, order[i + 1]));
      tri(at(a, order[0]), at(a, order[i + 1]), at(a, order[i]));
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  shell(g, geo, color, glaze);
  const pole = lambert(trim);
  for (const x of [a, b]) {
    for (let i = 0; i < section.length - 1; i++) rod(g, at(x, i), at(x, i + 1), 0.05, pole);
  }
  for (const i of [1, 2, 3]) rod(g, at(a, i), at(b, i), 0.05, pole);
}

/** Builds the theme's structures into `group` (coordinates in tiles). */
export function buildStructures(group, world) {
  const P = { ...PALETTE_DEFAULTS, ...world.P };
  for (const s of world.theme.structures || []) {
    const [x0, y0, x1, y1] = s.rect;
    const w = x1 - x0 + 1;
    const d = y1 - y0 + 1;
    const alongX = s.axis ? s.axis === 'x' : w >= d;
    const len = alongX ? w : d;
    const r = (alongX ? d : w) / 2;
    const isTube = s.type === 'tube';
    const color = world.color(s.color || (isTube ? P.hull : P.canvas));
    const trim = world.color(s.trim || (isTube ? P.hullTrim : P.canvasTrim));
    const height = s.height || Math.max(1.7, Math.min(2.8, r * (isTube ? 0.8 : 0.9)));
    const glaze = s.roof ?? (isTube ? 0.08 : 0.2);
    const g = new THREE.Group();
    g.position.set(x0 + w / 2, 0, y0 + d / 2);
    if (!alongX) g.rotation.y = Math.PI / 2;
    if (isTube) tube(g, len, r, height, color, trim, glaze, s.caps !== false, world.theme.backdrop?.type === 'space');
    else tent(g, len, r, height, color, trim, glaze, s.caps !== false);
    group.add(g);
  }
}
