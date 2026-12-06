// 3D "dollhouse" view: the same office, with walls sliced at half height so you can
// look into every room, blocky characters, and a camera that flies between rooms.

import * as THREE from 'three';
import { addOutfit3d } from './outfit3d.js';
import { buildBackdrop, buildStructures, shapeGeometry } from './scenery3d.js';

const WALL_H = 1.1;
const LEG = 0.34;
const SEAT_Y = 0.3;
const SIT_PULL = 0.22;
const FACING = { down: 0, right: Math.PI / 2, up: Math.PI, left: -Math.PI / 2 };

const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

function lerpAngle(a, b, k) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}

export class Renderer3D {
  constructor(canvas, overlay, office) {
    this.canvas = canvas;
    this.overlay = overlay;
    this.og = overlay.getContext('2d');
    this.office = office;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 700);
    this.mats = new Map();
    this.figures = new Map();
    this.room = null;
    this.onRoomChange = null;
    this.cam = { azimuth: 0.42, elevation: 0.92, distance: 30, target: new THREE.Vector3() };
    this.tween = null;
    this.raycaster = new THREE.Raycaster();
    this.bindInput();
    this.build();
  }

  mat(color, opts = {}) {
    const key = `${color}|${opts.emissive || ''}|${opts.map ? opts.map.uuid : ''}`;
    if (!opts.map && this.mats.has(key)) return this.mats.get(key);
    const m = new THREE.MeshLambertMaterial({ color, ...opts });
    if (!opts.map) this.mats.set(key, m);
    return m;
  }

  canvasTexture(c) {
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    return tex;
  }

  box(w, h, d, color, x, y, z, parent, opts) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), Array.isArray(color) ? color : (color instanceof THREE.Material ? color : this.mat(color, opts)));
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    (parent || this.scene).add(m);
    return m;
  }

  // ---------- scene ----------

  build() {
    const main = this.office.world;
    this.world = main;
    this.builtVersion = this.office.worldsVersion;
    const P = main.P;
    this.mats.clear();
    this.figures.clear();
    this.live = [];
    this.floors = [];
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(P.bg);
    const b = this.bounds();

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3550, 1.6));
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.2);
    sun.position.set(b.w * 0.3, 18, b.h * 0.1);
    sun.target.position.set(b.w / 2, 0, b.h / 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -b.w * 0.75; sc.right = b.w * 0.75; sc.top = b.h; sc.bottom = -b.h;
    sc.near = 1; sc.far = Math.max(80, b.w + b.h);
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun, sun.target);

    this.maxDistance = Math.max(70, (b.w + b.h) * 1.1);
    this.animations = buildBackdrop(this.scene, this.office.theme, b);
    for (const w of this.office.worlds.values()) this.buildWorld(w);
    this.world = main;
    this.frameRoom(this.room ? this.roomById(this.room) : null, true);
  }

  /** Size of everything on stage: the main office plus branch offices to its right. */
  bounds() {
    let w = 0;
    let h = 0;
    for (const wd of this.office.worlds.values()) {
      const o = wd.offset || { x: 0, y: 0 };
      w = Math.max(w, o.x + wd.w);
      h = Math.max(h, o.y + wd.h);
    }
    return { w, h };
  }

  buildWorld(world) {
    this.world = world;
    const P = world.P;
    const o = world.offset || { x: 0, y: 0 };
    const group = new THREE.Group();
    group.position.set(o.x, 0, o.y);
    this.scene.add(group);
    this.target = group;

    const floorTex = this.canvasTexture(world.renderFloorTexture());
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(world.w, world.h), new THREE.MeshLambertMaterial({ map: floorTex, alphaTest: 0.5 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(world.w / 2, 0, world.h / 2);
    floor.receiveShadow = true;
    floor.userData.world = world;
    group.add(floor);
    this.floors.push(floor);

    // walls, sliced at half height: wall colour on the sides, a lighter "cut" on top
    const side = this.mat(P.wall);
    const wallMats = [side, side, this.mat(P.wallTop), side, side, side];
    const wallGeo = new THREE.BoxGeometry(1, WALL_H, 1);
    const wallTiles = [];
    for (let y = 0; y < world.h; y++) for (let x = 0; x < world.w; x++) if (world.cell(x, y).type === 'wall') wallTiles.push([x, y]);
    const walls = new THREE.InstancedMesh(wallGeo, wallMats, wallTiles.length);
    const m4 = new THREE.Matrix4();
    wallTiles.forEach(([x, y], i) => walls.setMatrixAt(i, m4.makeTranslation(x + 0.5, WALL_H / 2, y + 0.5)));
    walls.castShadow = true;
    walls.receiveShadow = true;
    group.add(walls);

    for (const f of world.furniture) this.buildFurniture(f);
    for (const ch of world.chairs) this.buildChair(ch.x, ch.y, 'south');
    for (const bs of world.spots.boss || []) this.buildChair(bs[0], bs[1], bs[2] === 'down' ? 'north' : 'south');
    buildStructures(group, world);
  }

  buildChair(x, y, backSide) {
    const P = this.world.P;
    const g = new THREE.Group();
    // pulled toward the desk the sitter faces
    g.position.set(x + 0.5, 0, y + 0.5 + (backSide === 'north' ? SIT_PULL : -SIT_PULL));
    this.box(0.38, 0.06, 0.38, P.chair, 0, SEAT_Y - 0.03, 0, g);
    this.box(0.05, SEAT_Y - 0.06, 0.05, P.chairLight, 0, (SEAT_Y - 0.06) / 2, 0, g);
    this.box(0.34, 0.03, 0.06, P.chairLight, 0, 0.02, 0, g);
    this.box(0.06, 0.03, 0.34, P.chairLight, 0, 0.02, 0, g);
    const bz = backSide === 'north' ? -0.18 : 0.18;
    this.box(0.38, 0.4, 0.05, P.chair, 0, SEAT_Y + 0.2, bz, g);
    this.target.add(g);
  }

  buildFurniture(f) {
    const { world } = this;
    const P = world.P;
    const g = new THREE.Group();
    g.position.set(f.x + 0.5, 0, f.y + 0.5);
    const B = (w, h, d, c, x, y, z, o) => this.box(w, h, d, c, x, y, z, g, o);
    const type = f.cell.type;
    const same = (dx) => world.cell(f.x + dx, f.y).type === type;

    if (type === 'desk') {
      B(0.96, 0.05, 0.62, P.deskTop, 0, 0.44, 0);
      for (const [lx, lz] of [[-0.42, -0.25], [0.42, -0.25], [-0.42, 0.25], [0.42, 0.25]]) B(0.05, 0.42, 0.05, P.deskEdge, lx, 0.21, lz);
      B(0.9, 0.22, 0.03, P.desk, 0, 0.3, -0.29);
      B(0.06, 0.16, 0.06, P.monitor, 0, 0.54, -0.12);
      B(0.56, 0.36, 0.04, P.monitor, 0, 0.74, -0.12);
      const sc = document.createElement('canvas');
      sc.width = 10; sc.height = 7;
      const tex = this.canvasTexture(sc);
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.3), new THREE.MeshBasicMaterial({ map: tex }));
      screen.position.set(0, 0.74, -0.098);
      g.add(screen);
      B(0.36, 0.02, 0.12, P.keyboard, 0, 0.475, 0.12);
      if (f.seed % 3 === 0) B(0.07, 0.09, 0.07, P.cup, 0.36, 0.51, 0.1);
      if (f.seed % 4 === 1) B(0.18, 0.01, 0.24, P.paper, -0.34, 0.47, 0.05);
      this.live.push({ kind: 'screen', world, canvas: sc, tex, seat: `${f.x},${f.y + 1}`, seed: f.seed, mat: screen.material });
    } else if (type === 'bossdesk') {
      const l = same(-1);
      const r = same(1);
      B(1, 0.07, 0.78, P.bossDeskTop, 0, 0.47, 0);
      B(1, 0.44, 0.05, P.bossDesk, 0, 0.22, 0.34);
      if (!l) B(0.05, 0.44, 0.78, P.bossDesk, -0.47, 0.22, 0);
      if (!r) B(0.05, 0.44, 0.78, P.bossDesk, 0.47, 0.22, 0);
      if (l && r) {
        B(0.56, 0.36, 0.04, P.monitor, 0, 0.74, 0.1);
        B(0.06, 0.18, 0.06, P.monitor, 0, 0.56, 0.12);
        B(0.3, 0.06, 0.02, '#d8c27a', 0, 0.36, 0.37);
      } else if (!l) {
        B(0.26, 0.01, 0.32, P.paper, 0, 0.51, 0);
        B(0.22, 0.012, 0.28, P.paper, 0.03, 0.52, 0.02);
      } else {
        B(0.05, 0.3, 0.05, P.monitor, 0.15, 0.65, -0.1);
        B(0.18, 0.06, 0.12, '#e8c35a', 0.15, 0.8, -0.08, { emissive: '#6b5317' });
        B(0.08, 0.1, 0.08, P.cup, -0.2, 0.55, 0.1);
      }
    } else if (type === 'bookshelf') {
      const sprite = world.furnitureSprite(f, 0, world.T, 26, 10);
      const front = this.mat('#ffffff', { map: this.canvasTexture(sprite) });
      const side = this.mat(P.shelf);
      this.box(0.98, 1.02, 0.42, [side, side, side, side, front, side], 0, 0.51, -0.27, g);
    } else if (type === 'server') {
      const sprite = world.furnitureSprite(f, 0, world.T, 26, 10);
      const tex = this.canvasTexture(sprite);
      const front = this.mat('#ffffff', { map: tex });
      const side = this.mat(P.server);
      this.box(0.82, 1.05, 0.8, [side, side, this.mat(P.serverEdge), side, front, side], 0, 0.525, 0, g);
      this.live.push({ kind: 'sprite', world, f, canvas: sprite, tex, every: 120 });
    } else if (type === 'whiteboard') {
      const sprite = world.furnitureSprite(f, 0, world.T, 18, 10);
      const tex = this.canvasTexture(sprite);
      const front = this.mat('#ffffff', { map: tex });
      const side = this.mat(P.boardFrame);
      this.box(1, 0.72, 0.05, [side, side, side, side, front, side], 0, 0.78, -0.42, g);
      if (!same(-1)) B(0.05, 0.45, 0.05, P.boardFrame, -0.45, 0.22, -0.42);
      if (!same(1)) B(0.05, 0.45, 0.05, P.boardFrame, 0.45, 0.22, -0.42);
      this.live.push({ kind: 'sprite', world, f, canvas: sprite, tex, every: 1000, h: 18 });
    } else if (type === 'coffee') {
      B(0.9, 0.5, 0.6, P.table, 0, 0.25, -0.15);
      B(0.42, 0.45, 0.36, P.coffee, -0.12, 0.72, -0.2);
      B(0.08, 0.06, 0.02, P.coffeeAccent, -0.02, 0.86, -0.01, { emissive: P.coffeeAccent });
      B(0.09, 0.1, 0.09, P.cup, -0.12, 0.55, -0.05);
      B(0.09, 0.1, 0.09, P.cup, 0.25, 0.55, -0.1);
    } else if (type === 'plant') {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.3, 8), this.mat(P.pot));
      pot.position.y = 0.15;
      pot.castShadow = true;
      g.add(pot);
      for (const [px, py, pz, r, c] of [[0, 0.5, 0, 0.24, P.leaf], [0.12, 0.66, 0.05, 0.17, P.leafDark], [-0.1, 0.62, -0.06, 0.18, P.leafDark], [0.02, 0.8, 0, 0.13, P.leaf]]) {
        const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), this.mat(c, { flatShading: true }));
        leaf.position.set(px, py, pz);
        leaf.castShadow = true;
        g.add(leaf);
      }
    } else if (type === 'couch') {
      B(1, 0.2, 0.62, P.couch, 0, 0.16, 0.04);
      B(1, 0.42, 0.2, P.couchDark, 0, 0.3, -0.33);
      if (!same(-1)) B(0.16, 0.34, 0.8, P.couchDark, -0.42, 0.2, -0.02);
      if (!same(1)) B(0.16, 0.34, 0.8, P.couchDark, 0.42, 0.2, -0.02);
    } else if (type === 'table') {
      B(0.96, 0.05, 0.72, P.table, 0, 0.36, 0);
      for (const [lx, lz] of [[-0.4, -0.28], [0.4, -0.28], [-0.4, 0.28], [0.4, 0.28]]) B(0.05, 0.34, 0.05, P.tableEdge, lx, 0.17, lz);
      if (f.seed % 2) B(0.08, 0.09, 0.08, P.cup, 0.1, 0.43, 0);
      else B(0.26, 0.012, 0.2, P.paper, -0.1, 0.39, 0);
    } else if (type === 'prop') {
      for (const b of f.cell.boxes || []) {
        const col = world.color(b.color);
        const m = B(b.size[0], b.size[1], b.size[2], col, b.at[0], b.at[1] + b.size[1] / 2, b.at[2], b.glow ? { emissive: col } : undefined);
        if (b.shape && b.shape !== 'box') m.geometry = shapeGeometry(b.shape, b.size, b.axis);
      }
    } else {
      B(0.8, 0.5, 0.8, P.desk, 0, 0.25, 0);
    }
    this.target.add(g);
  }

  // ---------- characters ----------

  figureFor(a) {
    let fig = this.figures.get(a.id);
    const lookKey = JSON.stringify(a.look);
    if (fig && fig.lookKey === lookKey) return fig;
    if (fig) this.scene.remove(fig.root);
    fig = this.buildFigure(a.look);
    fig.lookKey = lookKey;
    fig.root.rotation.y = FACING[a.facing] || 0;
    this.figures.set(a.id, fig);
    this.scene.add(fig.root);
    return fig;
  }

  buildFigure(L) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const add = (w, h, d, c, x, y, z, parent) => this.box(w, h, d, c, x, y, z, parent || body);

    const legL = new THREE.Group(); legL.position.set(-0.075, LEG, 0); body.add(legL);
    const legR = new THREE.Group(); legR.position.set(0.075, LEG, 0); body.add(legR);
    for (const leg of [legL, legR]) {
      add(0.12, LEG - 0.05, 0.13, L.pants, 0, -(LEG - 0.05) / 2, 0, leg);
      add(0.13, 0.06, 0.17, L.shoes, 0, -LEG + 0.03, 0.02, leg);
    }
    add(0.3, 0.34, 0.18, L.shirt, 0, LEG + 0.17, 0);
    add(0.31, 0.05, 0.19, L.shirtDark, 0, LEG + 0.02, 0);
    if (L.boss) {
      add(0.08, 0.1, 0.01, '#f2f2f2', 0, LEG + 0.28, 0.092);
      add(0.04, 0.2, 0.012, '#c63b3b', 0, LEG + 0.2, 0.095);
    }
    if (L.helmet) add(0.31, 0.03, 0.19, L.accent, 0, LEG + 0.12, 0);

    const armL = new THREE.Group(); armL.position.set(-0.2, LEG + 0.31, 0); body.add(armL);
    const armR = new THREE.Group(); armR.position.set(0.2, LEG + 0.31, 0); body.add(armR);
    for (const arm of [armL, armR]) {
      add(0.09, 0.26, 0.1, L.shirtDark, 0, -0.13, 0, arm);
      add(0.085, 0.06, 0.09, L.skin, 0, -0.29, 0, arm);
    }

    const head = new THREE.Group(); head.position.set(0, LEG + 0.34, 0); body.add(head);
    add(0.08, 0.04, 0.08, L.skin, 0, 0.01, 0, head);
    add(0.27, 0.26, 0.25, L.skin, 0, 0.16, 0, head);
    const eye = '#1b1b22';
    add(0.035, 0.05, 0.01, eye, -0.06, 0.17, 0.127, head);
    add(0.035, 0.05, 0.01, eye, 0.06, 0.17, 0.127, head);
    const mouth = add(0.07, 0.018, 0.01, '#7a3b3b', 0, 0.08, 0.127, head);
    if (L.headgear && L.headgear !== 'none') {
      // drawn by addOutfit3d
    } else if (L.helmet) {
      add(0.31, 0.1, 0.29, L.accent, 0, 0.3, 0, head);
    } else if (L.gear === 'cap') {
      add(0.29, 0.09, 0.27, L.accent, 0, 0.31, 0, head);
      add(0.27, 0.02, 0.12, L.accent, 0, 0.27, 0.17, head);
    } else {
      add(0.29, 0.08, 0.27, L.hair, 0, 0.31, 0, head);
      add(0.29, L.hairStyle === 1 ? 0.3 : 0.18, 0.05, L.hair, 0, L.hairStyle === 1 ? 0.15 : 0.22, -0.12, head);
      add(0.03, 0.12, 0.25, L.hair, -0.14, 0.23, -0.01, head);
      add(0.03, 0.12, 0.25, L.hair, 0.14, 0.23, -0.01, head);
      if (L.hairStyle === 2) add(0.12, 0.08, 0.12, L.hair, 0, 0.37, -0.06, head);
    }
    if (L.gear === 'glasses' && L.headgear !== 'space') {
      add(0.21, 0.02, 0.01, '#2a2a33', 0, 0.19, 0.132, head);
      add(0.07, 0.06, 0.008, '#cfe6ff', -0.06, 0.17, 0.133, head);
      add(0.07, 0.06, 0.008, '#cfe6ff', 0.06, 0.17, 0.133, head);
    } else if (L.gear === 'headset' && L.headgear !== 'space' && L.headgear !== 'moto') {
      add(0.31, 0.03, 0.05, '#202028', 0, 0.33, 0, head);
      add(0.03, 0.09, 0.08, '#202028', -0.15, 0.16, 0, head);
      add(0.03, 0.09, 0.08, '#202028', 0.15, 0.16, 0, head);
      add(0.12, 0.02, 0.02, '#202028', 0.1, 0.09, 0.11, head);
    }

    // props
    const book = new THREE.Group();
    book.position.set(0, LEG + 0.15, 0.2);
    book.rotation.x = -0.6;
    this.box(0.3, 0.02, 0.2, '#7a3b2b', 0, 0, 0, book);
    this.box(0.28, 0.025, 0.18, '#f1ede2', 0, 0.01, 0, book);
    body.add(book);
    const mug = this.box(0.08, 0.1, 0.08, '#f4f1ea', 0, -0.32, 0.05, armR);
    const phone = this.box(0.04, 0.12, 0.07, '#202028', -0.02, -0.3, 0.02, armR);

    addOutfit3d(this, L, { body, head, legL, legR });
    root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
    return { root, body, legL, legR, armL, armR, head, book, mug, phone, mouth };
  }

  poseFigure(fig, a, t, dt) {
    const k = Math.min(1, dt * 12);
    const set = (obj, prop, val) => { obj.rotation[prop] += (val - obj.rotation[prop]) * k; };
    const pose = a.pose;
    const wave = Math.sin(t / 90);
    let legs = 0;
    let armL = -0.05;
    let armR = -0.05;
    let armRz = 0;
    let bodyY = 0;
    let headTilt = 0;
    fig.book.visible = false;
    fig.mug.visible = false;
    fig.phone.visible = false;

    if (pose === 'walk') {
      const s = Math.sin(a.walkPhase * Math.PI);
      fig.legL.rotation.x = s * 0.7;
      fig.legR.rotation.x = -s * 0.7;
      armL = -s * 0.6;
      armR = s * 0.6;
      bodyY = Math.abs(Math.cos(a.walkPhase * Math.PI)) * 0.03;
    } else {
      if (a.seated) { legs = -Math.PI / 2; bodyY = SEAT_Y - LEG + 0.02; }
      set(fig.legL, 'x', legs);
      set(fig.legR, 'x', legs);
      switch (pose) {
        case 'type': armL = -1.25 + Math.sin(t / 70) * 0.12; armR = -1.25 + Math.cos(t / 70) * 0.12; headTilt = 0.15; break;
        case 'read': armL = -1.1; armR = -1.1; fig.book.visible = true; headTilt = 0.35; break;
        case 'write': armR = -2.5 + Math.sin(t / 220) * 0.15; armRz = Math.sin(t / 300) * 0.25; break;
        case 'raise': armR = -3.0; armRz = -0.15 + wave * 0.2; break;
        case 'salute': armR = -2.5; armRz = 0.95; headTilt = -0.05; break;
        case 'dance': {
          const beat = Math.sin(t / 170);
          armL = -2.7 + beat * 0.5; armR = -2.7 - beat * 0.5; armRz = beat * 0.3;
          bodyY = Math.abs(beat) * 0.07; headTilt = beat * 0.15;
          fig.legL.rotation.x = Math.max(0, beat) * 0.5; fig.legR.rotation.x = Math.max(0, -beat) * 0.5;
          break;
        }
        case 'talk': armR = -0.9 + Math.sin(t / 160) * 0.35; armL = -0.4; break;
        case 'phone': armR = -2.6; armRz = 0.55; fig.phone.visible = true; break;
        case 'coffee': armR = -1.3; fig.mug.visible = true; break;
        case 'think': armR = -2.2; armRz = 0.5; headTilt = -0.1; break;
        default: armL = a.seated ? -0.5 : -0.05; armR = a.seated ? -0.5 : -0.05;
      }
    }
    set(fig.armL, 'x', armL);
    set(fig.armR, 'x', armR);
    set(fig.armR, 'z', armRz);
    set(fig.head, 'x', headTilt);
    fig.body.position.y += (bodyY - fig.body.position.y) * k;
    fig.mouth.scale.y = pose === 'talk' && Math.floor(t / 140) % 2 ? 3 : 1;
  }

  // ---------- rooms and camera ----------

  rooms() {
    const annex = [...this.office.worlds.values()].filter((w) => w.offset).map((w) => ({
      id: w.id, name: w.branch, branch: true,
      rect: [w.offset.x, w.offset.y, w.offset.x + w.w - 1, w.offset.y + w.h - 1],
    }));
    return [...(this.office.theme.rooms || []), ...annex];
  }

  roomById(id) { return this.rooms().find((r) => r.id === id) || null; }

  roomOf(a) {
    if (a.worldId && a.worldId !== 'main') return a.worldId;
    const r = this.office.world.roomAt(Math.round(a.x), Math.round(a.y));
    return r ? r.id : null;
  }

  offsetOf(a) {
    return this.office.worldOf(a).offset || { x: 0, y: 0 };
  }

  frameRoom(room, instant = false) {
    const b = this.bounds();
    const [x0, y0, x1, y1] = room ? room.rect : [0, 0, b.w - 1, b.h - 1];
    const target = new THREE.Vector3((x0 + x1 + 1) / 2, 0.3, (y0 + y1 + 1) / 2);
    const elevation = room ? 0.88 : 0.95;
    // Fit the room's footprint (seen from the current angle) into the view.
    const rw = x1 - x0 + 1;
    const rd = y1 - y0 + 1;
    const az = this.cam.azimuth;
    const across = Math.abs(rw * Math.cos(az)) + Math.abs(rd * Math.sin(az));
    const along = Math.abs(rw * Math.sin(az)) + Math.abs(rd * Math.cos(az));
    const vHalf = Math.tan((this.camera.fov * Math.PI) / 360);
    const hHalf = vHalf * Math.max(0.6, this.camera.aspect || 1.6);
    const distW = (across / 2 + 1) / hHalf;
    const distD = ((along * Math.sin(elevation)) / 2 + WALL_H + 1) / vHalf;
    const distance = Math.max(8, Math.min(this.maxDistance, Math.max(distW, distD)));
    const to = { target, distance, azimuth: this.cam.azimuth, elevation };
    if (instant) { Object.assign(this.cam, { ...to, target: target.clone() }); this.tween = null; return; }
    this.tween = { from: { target: this.cam.target.clone(), distance: this.cam.distance, elevation: this.cam.elevation }, to, start: performance.now(), dur: 700 };
  }

  setRoom(id) {
    this.room = id || null;
    this.userMoved = false;
    this.frameRoom(this.roomById(this.room));
    this.onRoomChange?.(this.room);
  }

  cycleRoom(step) {
    const ids = [null, ...this.rooms().map((r) => r.id)];
    const i = ids.indexOf(this.room);
    this.setRoom(ids[(i + step + ids.length) % ids.length]);
  }

  bindInput() {
    const c = this.canvas;
    let drag = null;
    c.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', (e) => {
      if (drag) {
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        drag.moved += Math.abs(dx) + Math.abs(dy);
        drag.x = e.clientX; drag.y = e.clientY;
        this.cam.azimuth -= dx * 0.008;
        this.userMoved = true;
        this.cam.elevation = Math.min(1.35, Math.max(0.35, this.cam.elevation + dy * 0.005));
        this.tween = this.tween && { ...this.tween, to: { ...this.tween.to, azimuth: this.cam.azimuth, elevation: this.cam.elevation } };
      } else {
        this.office.hover = this.pick(e);
        c.style.cursor = this.office.hover ? 'pointer' : 'grab';
      }
    });
    c.addEventListener('pointerup', (e) => {
      const wasClick = drag && drag.moved < 6;
      drag = null;
      if (!wasClick) return;
      const id = this.pick(e);
      if (id) { this.office.select(id); this.office.onSelect?.(id); return; }
      if (!this.room) {
        const tile = this.tileAt(e);
        if (!tile) return;
        if (tile.world.offset) this.setRoom(tile.world.id);
        else {
          const room = tile.world.roomAt(tile.x, tile.y);
          if (room) this.setRoom(room.id);
        }
      }
    });
    c.addEventListener('pointerleave', () => { this.office.hover = null; });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.cam.distance = Math.min(this.maxDistance, Math.max(5, this.cam.distance * (e.deltaY > 0 ? 1.1 : 0.9)));
      if (this.tween) this.tween.to.distance = this.cam.distance;
    }, { passive: false });
    c.addEventListener('dblclick', () => this.setRoom(null));
  }

  ndc(e) {
    const r = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  tileAt(e) {
    this.raycaster.setFromCamera(this.ndc(e), this.camera);
    const hit = this.raycaster.intersectObjects(this.floors)[0];
    if (!hit) return null;
    const world = hit.object.userData.world;
    const o = world.offset || { x: 0, y: 0 };
    const x = Math.floor(hit.point.x - o.x);
    const y = Math.floor(hit.point.z - o.y);
    return world.cell(x, y).type === 'void' ? null : { world, x, y };
  }

  project(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    if (v.z > 1 || v.z < -1) return null;
    return { x: (v.x + 1) / 2 * this.overlay.width, y: (1 - v.y) / 2 * this.overlay.height };
  }

  pick(e) {
    const r = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    return this.office.pickAt((e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr,
      (a) => { const o = this.offsetOf(a); return this.visible(a) && this.project(a.x + 0.5 + o.x, 0.55, a.y + 0.5 + o.y); },
      40 * dpr * (14 / Math.max(10, this.cam.distance)) + 10 * dpr);
  }

  visible(a) {
    return !this.room || this.roomOf(a) === this.room;
  }

  updateCamera(now) {
    const c = this.cam;
    if (this.tween) {
      const k = Math.min(1, (now - this.tween.start) / this.tween.dur);
      const e = ease(k);
      const { from, to } = this.tween;
      c.target.lerpVectors(from.target, to.target, e);
      c.distance = from.distance + (to.distance - from.distance) * e;
      c.elevation = from.elevation + (to.elevation - from.elevation) * e;
      if (k >= 1) this.tween = null;
    }
    const cosE = Math.cos(c.elevation);
    this.camera.position.set(
      c.target.x + Math.sin(c.azimuth) * cosE * c.distance,
      c.target.y + Math.sin(c.elevation) * c.distance,
      c.target.z + Math.cos(c.azimuth) * cosE * c.distance,
    );
    this.camera.lookAt(c.target);
  }

  // ---------- frame ----------

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return false;
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      if (!this.userMoved) this.frameRoom(this.roomById(this.room), true);
    }
    const odpr = window.devicePixelRatio || 1;
    const ow = Math.round(w * odpr);
    const oh = Math.round(h * odpr);
    if (this.overlay.width !== ow || this.overlay.height !== oh) { this.overlay.width = ow; this.overlay.height = oh; }
    return true;
  }

  render(t, dt) {
    if (this.office.world !== this.world || this.office.worldsVersion !== this.builtVersion) this.build();
    if (!this.resize()) return;
    this.updateCamera(t);
    for (const animate of this.animations) animate(t);

    for (const item of this.live) {
      if (item.kind === 'screen') {
        const mode = item.world.screens.get(item.seat) || null;
        const tick = Math.floor(t / 150);
        if (item.tick === tick && item.mode === mode) continue;
        item.tick = tick; item.mode = mode;
        const g = item.canvas.getContext('2d');
        item.world.drawScreen(g, 0, 0, 10, 7, mode, t, item.seed);
        item.tex.needsUpdate = true;
      } else if (item.kind === 'sprite') {
        const tick = Math.floor(t / item.every);
        if (item.tick === tick) continue;
        item.tick = tick;
        item.world.furnitureSprite(item.f, t, item.world.T, item.h || 26, 10);
        item.tex.needsUpdate = true;
      }
    }

    const seen = new Set();
    for (const a of this.office.actors.values()) {
      seen.add(a.id);
      const fig = this.figureFor(a);
      const o = this.offsetOf(a);
      fig.root.position.set(a.x + 0.5 + o.x, 0, a.y + 0.5 + o.y);
      const onSeat = this.office.worldOf(a).cell(Math.round(a.x), Math.round(a.y)).seat;
      if (onSeat && a.pose !== 'walk') fig.root.position.y = 0.06;
      else if (a.seated && a.pose !== 'walk') {
        const f = FACING[a.facing] ?? 0;
        fig.root.position.x += Math.sin(f) * SIT_PULL;
        fig.root.position.z += Math.cos(f) * SIT_PULL;
      }
      fig.root.rotation.y = lerpAngle(fig.root.rotation.y, FACING[a.facing] ?? 0, Math.min(1, dt * 10));
      this.poseFigure(fig, a, t, dt);
      const sel = a.id === this.office.selected || a.id === this.office.hover;
      fig.root.scale.setScalar(sel ? 1.08 : 1);
    }
    for (const [id, fig] of this.figures) {
      if (!seen.has(id)) { this.scene.remove(fig.root); this.figures.delete(id); }
    }

    this.renderer.render(this.scene, this.camera);

    const g = this.og;
    g.clearRect(0, 0, this.overlay.width, this.overlay.height);
    const dpr = window.devicePixelRatio || 1;
    const zoom = Math.max(2.2, Math.min(3.2, 44 / this.cam.distance));
    this.office.drawOverlays(t, {
      g,
      view: { scale: zoom, dpr },
      project: (a) => {
        if (!this.visible(a)) return null;
        const seated = a.seated && a.pose !== 'walk';
        const o = this.offsetOf(a);
        return this.project(a.x + 0.5 + o.x, seated ? 1.05 : 1.2, a.y + 0.5 + o.y);
      },
    });
    this.drawBranchSigns(g, dpr);
  }

  /** A name plate over each branch office: the worktree's branch. */
  drawBranchSigns(g, dpr) {
    for (const w of this.office.worlds.values()) {
      if (!w.offset) continue;
      if (this.room && this.room !== w.id) continue;
      const p = this.project(w.offset.x + w.w / 2, WALL_H + 0.25, w.offset.y);
      if (!p) continue;
      const text = this.office.tr('room.branchSign', { branch: w.branch || '?' });
      g.font = `600 ${Math.round(12 * dpr)}px "IBM Plex Mono", ui-monospace, monospace`;
      const tw = g.measureText(text).width + 14 * dpr;
      const h = 20 * dpr;
      g.fillStyle = 'rgba(16,16,24,0.85)';
      g.fillRect(p.x - tw / 2, p.y - h, tw, h);
      g.fillStyle = '#ffcf6b';
      g.fillRect(p.x - tw / 2, p.y - h, 3 * dpr, h);
      g.fillStyle = '#ebe8f5';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, p.x + 1 * dpr, p.y - h / 2);
    }
  }
}
