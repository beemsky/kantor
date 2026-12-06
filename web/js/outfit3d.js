// Character outfits in 3D: extra parts added to the blocky figure.

import * as THREE from 'three';

const FIG_LEG = 0.34; // hip height, as in the figure built by render3d

export function addOutfit3d(renderer, L, { body, head, legL, legR }) {
  const add = (w, h, d, c, x, y, z, parent) => renderer.box(w, h, d, c, x, y, z, parent || body);
  const round = (geo, color, x, y, z, opts) => {
    const m = new THREE.Mesh(geo, renderer.mat(color, opts));
    m.position.set(x, y, z);
    head.add(m);
    return m;
  };
  const dome = (r, color, y) => round(new THREE.SphereGeometry(r, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), color, 0, y, 0);
  const disc = (r, h, color, y) => round(new THREE.CylinderGeometry(r, r, h, 14), color, 0, y, 0);
  const c = L.gearColor;

  if (L.outfit === 'astronaut') {
    add(0.27, 0.3, 0.12, '#9aa3b2', 0, FIG_LEG + 0.2, -0.15);
    add(0.1, 0.08, 0.02, L.trim, -0.07, FIG_LEG + 0.2, 0.095);
    add(0.33, 0.05, 0.21, '#7d8597', 0, FIG_LEG + 0.03, 0);
    for (const leg of [legL, legR]) add(0.14, 0.05, 0.15, L.trim, 0, -0.14, 0, leg);
  } else if (L.outfit === 'military') {
    add(0.32, 0.05, 0.2, '#2a2419', 0, FIG_LEG + 0.05, 0);
    for (const [x, y] of [[-0.08, 0.24], [0.07, 0.15], [0.05, 0.29]]) add(0.08, 0.05, 0.01, L.camo, x, FIG_LEG + y, 0.092);
    add(0.2, 0.22, 0.09, L.camo, 0, FIG_LEG + 0.2, -0.13);
  } else if (L.outfit === 'courier') {
    add(0.32, 0.04, 0.2, '#e9ecf5', 0, FIG_LEG + 0.15, 0);
    add(0.28, 0.28, 0.16, L.bag, 0, FIG_LEG + 0.2, -0.17);
  } else if (L.outfit === 'factory') {
    for (const x of [-0.095, 0.095]) add(0.12, 0.29, 0.2, L.vest, x, FIG_LEG + 0.19, 0);
    add(0.32, 0.035, 0.21, '#f5f7b0', 0, FIG_LEG + 0.14, 0);
  }

  switch (L.headgear) {
    case 'space':
      round(new THREE.SphereGeometry(0.235, 18, 12), '#cfe9ff', 0, 0.18, 0, { transparent: true, opacity: 0.25, depthWrite: false });
      // shell around the back and top, leaving the face behind the visor
      round(new THREE.SphereGeometry(0.245, 18, 12, Math.PI * 0.85, Math.PI * 1.3), c, 0, 0.18, 0, { side: THREE.DoubleSide });
      disc(0.17, 0.05, '#7d8597', 0.0);
      break;
    case 'helmet':
      dome(0.2, c, 0.25);
      disc(0.215, 0.025, c, 0.255);
      break;
    case 'beret':
      disc(0.17, 0.06, c, 0.31).rotation.z = -0.18;
      break;
    case 'hardhat':
      dome(0.18, c, 0.27);
      disc(0.22, 0.02, c, 0.275);
      break;
    case 'moto':
      dome(0.21, c, 0.21);
      add(0.04, 0.2, 0.3, c, -0.17, 0.13, -0.01, head);
      add(0.04, 0.2, 0.3, c, 0.17, 0.13, -0.01, head);
      add(0.3, 0.2, 0.04, c, 0, 0.13, -0.16, head);
      add(0.3, 0.05, 0.02, '#1f2933', 0, 0.25, 0.17, head);
      break;
    case 'cap':
      add(0.29, 0.09, 0.27, c, 0, 0.31, 0, head);
      add(0.27, 0.02, 0.12, c, 0, 0.27, 0.17, head);
      break;
    default:
      break;
  }
}
