// Skateboard built from code: bent deck, two trucks, four wheels.
// Lies along X (nose at +X); the deck top is DIM.DECK above the group origin.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toon } from './character.js?v=1';

export const WHEEL_R = 0.03;

export function buildBoard() {
  const g = new THREE.Group();
  g.name = 'board';
  const mk = (geo, mat, x = 0, y = 0, z = 0, parent = g) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  // deck: a subdivided slab, ends rounded and kicked up, slightly concave
  const deck = new THREE.BoxGeometry(0.8, 0.012, 0.2, 48, 1, 8);
  const pos = deck.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), ax = Math.abs(x);
    let y = pos.getY(i), z = pos.getZ(i);
    if (ax > 0.3) { const k = (ax - 0.3) / 0.1; z *= Math.sqrt(Math.max(0, 1 - k * k * 0.92)); }
    if (ax > 0.26) y += (ax - 0.26) * (ax - 0.26) * 2.4;
    y += z * z * 0.6;
    pos.setXYZ(i, x, y, z);
  }
  deck.computeVertexNormals();
  const edge = toon(0xe8c39a), grip = toon(0x2a2b33), under = toon(0xff6b4a);
  mk(deck, [edge, edge, grip, under, edge, edge], 0, 0.078, 0);

  const metal = toon(0xb9c0c9), wheelMat = toon(0xfff1d6), hub = toon(0x3b82f6);
  // wheel: lathe with rounded edges, axle along Z
  const wp = [[0, -0.017], [0.022, -0.017], [WHEEL_R, -0.009], [WHEEL_R, 0.009], [0.022, 0.017], [0, 0.017]];
  const wheelGeo = new THREE.LatheGeometry(wp.map((p) => new THREE.Vector2(p[0], p[1])), 18);
  wheelGeo.rotateX(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.038, 10); hubGeo.rotateX(Math.PI / 2);
  const markGeo = new THREE.BoxGeometry(0.008, 0.016, 0.036);
  const axleGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.17, 8); axleGeo.rotateX(Math.PI / 2);

  const wheels = [];
  for (const x of [-0.23, 0.23]) {
    mk(new RoundedBoxGeometry(0.075, 0.014, 0.06, 2, 0.005), metal, x, 0.066, 0);
    mk(new THREE.CylinderGeometry(0.016, 0.02, 0.034, 10), metal, x, 0.046, 0);
    mk(axleGeo, metal, x, WHEEL_R, 0);
    for (const z of [-0.098, 0.098]) {
      const w = new THREE.Group();
      w.position.set(x, WHEEL_R, z);
      g.add(w);
      mk(wheelGeo, wheelMat, 0, 0, 0, w);
      mk(hubGeo, hub, 0, 0, 0, w);
      mk(markGeo, hub, 0, 0.018, 0, w); // off-centre mark so the spin is visible
      wheels.push(w);
    }
  }

  let angle = 0;
  return {
    root: g,
    // speed in m/s toward +X
    spin(speed, dt) {
      angle -= (speed * dt) / WHEEL_R;
      for (const w of wheels) w.rotation.z = angle;
    },
  };
}
