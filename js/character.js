// The character: a bone skeleton with rigid parts attached to the bones.
// Every shape is generated here in code; no model files are loaded.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { REST } from './rig.js?v=1';

const PI = Math.PI;

// Soft toon shading: a four-step ramp, low contrast.
const ramp = (() => {
  const d = new Uint8Array([150, 150, 150, 255, 150, 150, 150, 255, 222, 222, 222, 255, 255, 255, 255, 255]);
  const t = new THREE.DataTexture(d, 4, 1, THREE.RGBAFormat);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
})();
export const toon = (color) => new THREE.MeshToonMaterial({ color, gradientMap: ramp });

// --- geometry helpers ---
// capsule hanging down from the bone origin (covers the joint at both ends)
const cap = (r, len, y0 = 0) => {
  const g = new THREE.CapsuleGeometry(r, len, 6, 16);
  g.translate(0, y0 - len / 2, 0);
  return g;
};
// lathe from [radius, y] pairs; ordered bottom to top so faces point outward
const lathe = (pts, seg = 20) => {
  const a = pts[0][1] > pts[pts.length - 1][1] ? pts.slice().reverse() : pts;
  return new THREE.LatheGeometry(a.map((p) => new THREE.Vector2(p[0], p[1])), seg);
};
const ball = (r, w = 18, h = 12) => new THREE.SphereGeometry(r, w, h);
const dome = (r, frac = 0.5) => new THREE.SphereGeometry(r, 24, 12, 0, PI * 2, 0, PI * frac);
const rbox = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 3, r);

// head ball centre and radius, in head-bone space
const HC = 0.16, HR = 0.19;

export const SLOTS = {
  head: {
    names: ['Cap', 'Helmet', 'Cat beanie'],
    colours: [[0xff6b4a, 0xfff4e0], [0x3b82f6, 0xffd23f], [0x22a06b, 0xfff4e0], [0x2b2d42, 0xff6b4a], [0xf59e0b, 0x2b2d42], [0xa855f7, 0xfff4e0]],
  },
  top: {
    names: ['Hoodie', 'Jacket', 'Tee'],
    colours: [[0x2b2d42, 0xfff4e0], [0xff6b4a, 0xfff4e0], [0x3b82f6, 0xfff4e0], [0x22a06b, 0xffd23f], [0xf7c948, 0x2b2d42], [0xec4899, 0xfff4e0]],
  },
  bottom: {
    names: ['Baggy', 'Shorts', 'Joggers'],
    colours: [[0x5b8c5a, 0xfff4e0], [0x3a4a6b, 0xfff4e0], [0xc9a66b, 0x2b2d42], [0x2b2d42, 0xff6b4a], [0x7c5cbf, 0xfff4e0], [0xb85c38, 0xfff4e0]],
  },
  shoes: {
    names: ['Sneakers', 'High-tops', 'Boots'],
    colours: [[0xff8a3d, 0xfff4e0], [0xfff4e0, 0x2b2d42], [0x2b2d42, 0xfff4e0], [0xe63946, 0xfff4e0], [0x3b82f6, 0xffd23f], [0x8d5524, 0xf7c948]],
  },
};

export function buildCharacter() {
  const root = new THREE.Group();
  root.name = 'character';

  // --- skeleton ---
  const bones = {};
  for (const [name, parent, pos] of REST) {
    const b = new THREE.Bone();
    b.name = name;
    b.position.fromArray(pos);
    (parent ? bones[parent] : root).add(b);
    bones[name] = b;
  }

  // --- materials ---
  const M = {
    skin: toon(0xf2b58c), skinDark: toon(0xdb9a72), hair: toon(0x3b2a20),
    white: toon(0xfff4e0), dark: toon(0x23242f), pink: toon(0xf29a9a), sole: toon(0xf5efe2),
  };
  for (const s of Object.keys(SLOTS)) { M[s] = toon(0xffffff); M[s + 'Acc'] = toon(0xffffff); }

  const state = { head: [0, 0], top: [0, 0], bottom: [0, 0], shoes: [0, 0] }; // [variant, colour]
  const parts = { base: [], head: [], top: [], bottom: [], shoes: [] };

  // attach a mesh to a bone; o = { p: position, r: rotation, s: scale, order }
  function adder(slot) {
    return (bone, geo, mat, o = {}) => {
      const m = new THREE.Mesh(geo, mat);
      if (o.p) m.position.fromArray(o.p);
      if (o.r) m.rotation.set(o.r[0], o.r[1], o.r[2], o.order || 'XYZ');
      if (o.s) { if (typeof o.s === 'number') m.scale.setScalar(o.s); else m.scale.fromArray(o.s); }
      m.castShadow = true;
      bones[bone].add(m);
      parts[slot].push(m);
      return m;
    };
  }
  // place something on the head ball: yaw from the nose toward the left ear, pitch upward
  const onHead = (yaw, pitch, r = HR, tilt = 0) => ({
    p: [Math.sin(yaw) * Math.cos(pitch) * r, HC + Math.sin(pitch) * r, Math.cos(yaw) * Math.cos(pitch) * r],
    r: [-pitch, yaw, tilt], order: 'YXZ',
  });
  const SIDES = [['L', 1], ['R', -1]];

  // --- base body: head, face, neck, hands (never swapped) ---
  const eyes = [];
  let mouth;
  {
    const add = adder('base');
    add('head', ball(HR, 28, 20), M.skin, { p: [0, HC, 0] });
    add('neck', cap(0.05, 0.07, 0.04), M.skin);
    add('head', ball(0.018, 10, 8), M.skinDark, onHead(0, -0.2, HR + 0.004)); // nose
    const mg = new THREE.TorusGeometry(0.034, 0.007, 8, 18, PI * 0.8);
    mg.rotateZ(PI * 1.1); // open side up: a smile
    mouth = add('head', mg, M.dark, onHead(0, -0.4, HR + 0.002));
    const bg = cap(0.007, 0.036, 0.018); bg.rotateZ(PI / 2);
    for (const [, sx] of SIDES) {
      const eye = add('head', ball(0.028, 14, 10), M.dark, { ...onHead(sx * 0.37, -0.05, HR - 0.004), s: [1, 1.25, 0.45] });
      eyes.push(eye);
      add('head', ball(0.009, 8, 6), M.white, onHead(sx * 0.37 + 0.05, 0.0, HR + 0.008));
      add('head', bg, M.hair, onHead(sx * 0.37, 0.2, HR + 0.003, sx * -0.12)); // brow
      add('head', ball(0.03, 12, 8), M.pink, { ...onHead(sx * 0.62, -0.3, HR - 0.002), s: [1, 0.8, 0.25] }); // cheek
      add('head', ball(0.036, 12, 10), M.skin, { p: [sx * (HR - 0.004), HC - 0.02, 0], s: [0.5, 1, 0.8] }); // ear
      add('hand' + (sx > 0 ? 'L' : 'R'), ball(0.052, 14, 10), M.skin, { p: [0, -0.03, 0], s: [0.85, 1.05, 1] });
      add('hand' + (sx > 0 ? 'L' : 'R'), ball(0.02, 8, 6), M.skin, { p: [sx * -0.01, -0.02, 0.045] }); // thumb
    }
  }

  // hair that shows under a cap or beanie, mostly at the back
  const hairBack = (add) => add('head', dome(HR + 0.005, 0.62), M.hair, { p: [0, HC, 0], r: [-0.75, 0, 0] });

  // --- heads ---
  const HEADS = [
    function capHat(add) {
      hairBack(add);
      add('head', dome(HR + 0.014), M.head, { p: [0, HC + 0.04, 0], r: [-0.12, 0, 0], s: [1, 0.95, 1] });
      add('head', ball(1, 20, 10), M.headAcc, { p: [0, HC + 0.05, 0.2], r: [0.16, 0, 0], s: [0.15, 0.012, 0.13] }); // visor
      add('head', ball(0.018, 10, 8), M.headAcc, { p: [0, HC + 0.235, -0.022] }); // button
    },
    function helmet(add) {
      const r = HR + 0.03;
      const o = { p: [0, HC + 0.035, 0], r: [-0.22, 0, 0] };
      add('head', dome(r), M.head, o);
      const rim = new THREE.TorusGeometry(r, 0.014, 8, 36); rim.rotateX(PI / 2);
      add('head', rim, M.headAcc, o);
      const vent = cap(0.012, 0.07, 0.035); vent.rotateX(PI / 2);
      for (const x of [-0.06, 0, 0.06]) {
        const a = Math.asin(x / r);
        add('head', vent, M.dark, { p: [x, HC + 0.035 + Math.cos(a) * r - 0.006, -0.01], r: [-0.22, 0, -a] });
      }
      const strap = new THREE.TorusGeometry(HR + 0.004, 0.008, 6, 24, PI); strap.rotateZ(PI);
      add('head', strap, M.dark, { p: [0, HC + 0.03, 0.03], r: [0.25, 0, 0] });
    },
    function catBeanie(add) {
      hairBack(add);
      const o = { p: [0, HC + 0.03, 0], r: [-0.18, 0, 0] };
      add('head', dome(HR + 0.016), M.head, o);
      const brim = new THREE.TorusGeometry(HR + 0.012, 0.028, 10, 36); brim.rotateX(PI / 2);
      add('head', brim, M.headAcc, { ...o, s: [1, 1.3, 1] });
      for (const [, sx] of SIDES) {
        add('head', new THREE.ConeGeometry(0.06, 0.1, 16), M.head, { p: [sx * 0.105, HC + 0.215, -0.03], r: [-0.1, 0, sx * -0.4] });
        add('head', new THREE.ConeGeometry(0.036, 0.062, 12), M.headAcc, { p: [sx * 0.103, HC + 0.205, -0.008], r: [-0.1, 0, sx * -0.4] });
      }
    },
  ];

  // --- tops ---
  const torso = (k) => lathe([[0, -0.2], [0.15 * k, -0.2], [0.172 * k, -0.17], [0.178 * k, -0.05], [0.184 * k, 0.06], [0.16 * k, 0.13], [0.09 * k, 0.176], [0.058, 0.192], [0, 0.192]], 24);
  const hemRing = (r, tube) => { const g = new THREE.TorusGeometry(r, tube, 10, 28); g.rotateX(PI / 2); return g; };
  const TOPS = [
    function hoodie(add) {
      add('chest', torso(1), M.top, { s: [1.08, 1, 0.8] });
      add('chest', hemRing(0.158, 0.03), M.top, { p: [0, -0.185, 0], s: [1.08, 1, 0.8] });
      add('chest', ball(0.13, 18, 12), M.top, { p: [0, 0.15, -0.1], s: [1.25, 0.8, 0.7] }); // hood
      add('chest', rbox(0.2, 0.09, 0.05, 0.02), M.top, { p: [0, -0.1, 0.125], r: [-0.05, 0, 0] }); // pocket
      for (const [s, sx] of SIDES) {
        add('chest', cap(0.006, 0.08), M.topAcc, { p: [sx * 0.03, 0.12, 0.128], r: [0.25, 0, 0] }); // strings
        add('upperArm' + s, cap(0.064, 0.2), M.top);
        add('lowerArm' + s, cap(0.06, 0.17), M.top);
        add('lowerArm' + s, hemRing(0.052, 0.02), M.top, { p: [0, -0.175, 0] });
      }
    },
    function jacket(add) {
      add('chest', torso(0.97), M.top, { s: [1.08, 1, 0.8] });
      add('chest', hemRing(0.15, 0.026), M.topAcc, { p: [0, -0.185, 0], s: [1.08, 1, 0.8] });
      add('chest', hemRing(0.07, 0.024), M.topAcc, { p: [0, 0.178, 0], s: [1, 1.1, 0.95] }); // collar
      add('chest', rbox(0.016, 0.33, 0.03, 0.006), M.topAcc, { p: [0, -0.02, 0.131] }); // zip
      add('chest', rbox(0.05, 0.04, 0.02, 0.008), M.topAcc, { p: [0.09, 0.05, 0.126], r: [0, 0.35, 0] }); // patch
      for (const [s] of SIDES) {
        add('upperArm' + s, cap(0.062, 0.2), M.topAcc);
        add('lowerArm' + s, cap(0.058, 0.17), M.topAcc);
        add('lowerArm' + s, hemRing(0.05, 0.02), M.top, { p: [0, -0.175, 0] });
      }
    },
    function tee(add) {
      add('chest', torso(0.93), M.top, { s: [1.08, 1, 0.8] });
      add('chest', hemRing(0.062, 0.012), M.topAcc, { p: [0, 0.186, 0] }); // collar
      add('chest', ball(0.05, 14, 10), M.topAcc, { p: [0, 0.035, 0.125], s: [1, 1, 0.2] }); // print
      for (const [s] of SIDES) {
        add('upperArm' + s, cap(0.068, 0.07), M.top); // short sleeve
        add('upperArm' + s, cap(0.05, 0.2), M.skin);
        add('lowerArm' + s, cap(0.047, 0.19), M.skin);
      }
    },
  ];

  // --- bottoms ---
  const pelvis = (add, mat) => add('hips', ball(0.165, 20, 12), mat, { p: [0, -0.01, 0], s: [1, 0.62, 0.8] });
  const BOTTOMS = [
    function baggy(add) {
      pelvis(add, M.bottom);
      for (const [s] of SIDES) {
        add('upperLeg' + s, lathe([[0, -0.3], [0.09, -0.29], [0.092, -0.1], [0.086, 0.02], [0, 0.04]]), M.bottom);
        add('lowerLeg' + s, ball(0.092), M.bottom); // knee
        add('lowerLeg' + s, lathe([[0, -0.248], [0.09, -0.248], [0.106, -0.225], [0.099, -0.12], [0.09, 0.02], [0, 0.04]]), M.bottom);
      }
    },
    function shorts(add) {
      pelvis(add, M.bottom);
      for (const [s, sx] of SIDES) {
        add('upperLeg' + s, lathe([[0, -0.2], [0.086, -0.206], [0.103, -0.2], [0.1, -0.17], [0.088, 0.02], [0, 0.04]]), M.bottom);
        add('upperLeg' + s, rbox(0.012, 0.16, 0.035, 0.005), M.bottomAcc, { p: [sx * 0.094, -0.1, 0] }); // side stripe
        add('upperLeg' + s, cap(0.06, 0.28), M.skin);
        add('lowerLeg' + s, cap(0.055, 0.2), M.skin);
        add('lowerLeg' + s, cap(0.058, 0.07, -0.17), M.white); // sock
      }
    },
    function joggers(add) {
      pelvis(add, M.bottom);
      add('hips', hemRing(0.15, 0.02), M.bottomAcc, { p: [0, 0.03, 0], s: [1.02, 1, 0.8] }); // waistband
      for (const [s] of SIDES) {
        add('upperLeg' + s, cap(0.08, 0.28), M.bottom);
        add('lowerLeg' + s, ball(0.078), M.bottom);
        add('lowerLeg' + s, lathe([[0, -0.235], [0.056, -0.235], [0.064, -0.2], [0.076, 0.0], [0, 0.03]]), M.bottom);
        add('lowerLeg' + s, hemRing(0.052, 0.017), M.bottomAcc, { p: [0, -0.228, 0] }); // cuff
        add('lowerLeg' + s, cap(0.045, 0.04, -0.22), M.skin); // ankle
      }
    },
  ];

  // --- shoes (foot bone is at the ankle; the ground is 0.07 below it) ---
  const SHOES = [
    function sneakers(add) {
      for (const [s] of SIDES) {
        const f = 'foot' + s;
        add(f, rbox(0.108, 0.03, 0.24, 0.013), M.sole, { p: [0, -0.055, 0.04] });
        add(f, ball(1, 16, 12), M.shoes, { p: [0, -0.03, 0.045], s: [0.05, 0.042, 0.112] });
        add(f, ball(0.056, 14, 10), M.shoes, { p: [0, -0.012, -0.005], s: [1, 0.75, 1.05] });
        add(f, ball(1, 12, 8), M.shoesAcc, { p: [0, -0.035, 0.132], s: [0.046, 0.03, 0.036] }); // toe cap
        const lace = cap(0.006, 0.05, 0.025); lace.rotateZ(PI / 2);
        add(f, lace, M.shoesAcc, { p: [0, 0.008, 0.06] });
        add(f, lace, M.shoesAcc, { p: [0, 0.003, 0.085] });
      }
    },
    function highTops(add) {
      for (const [s, sx] of SIDES) {
        const f = 'foot' + s;
        add(f, rbox(0.11, 0.034, 0.24, 0.014), M.sole, { p: [0, -0.053, 0.04] });
        add(f, ball(1, 16, 12), M.shoes, { p: [0, -0.028, 0.045], s: [0.051, 0.044, 0.112] });
        add(f, cap(0.057, 0.06, 0.055), M.shoes); // shaft
        add(f, hemRing(0.05, 0.012), M.shoesAcc, { p: [0, 0.058, 0] });
        add(f, ball(1, 12, 8), M.shoesAcc, { p: [0, -0.033, 0.132], s: [0.047, 0.032, 0.036] });
        add(f, ball(0.022, 10, 8), M.shoesAcc, { p: [sx * 0.054, 0.012, 0], s: [0.3, 1, 1] }); // ankle patch
      }
    },
    function boots(add) {
      for (const [s] of SIDES) {
        const f = 'foot' + s;
        add(f, rbox(0.118, 0.042, 0.25, 0.016), M.dark, { p: [0, -0.049, 0.04] });
        add(f, ball(1, 16, 12), M.shoes, { p: [0, -0.022, 0.05], s: [0.055, 0.048, 0.112] });
        add(f, cap(0.061, 0.08, 0.075), M.shoes);
        add(f, hemRing(0.056, 0.016), M.shoesAcc, { p: [0, 0.08, 0] });
      }
    },
  ];

  const BUILDERS = { head: HEADS, top: TOPS, bottom: BOTTOMS, shoes: SHOES };

  function rebuild(slot) {
    const seen = new Set();
    for (const m of parts[slot]) {
      m.parent.remove(m);
      if (!seen.has(m.geometry)) { seen.add(m.geometry); m.geometry.dispose(); }
    }
    parts[slot].length = 0;
    BUILDERS[slot][state[slot][0]](adder(slot));
  }
  function paint(slot) {
    const [main, acc] = SLOTS[slot].colours[state[slot][1]];
    M[slot].color.setHex(main);
    M[slot + 'Acc'].color.setHex(acc);
  }
  for (const s of Object.keys(SLOTS)) { rebuild(s); paint(s); }

  // --- face animation ---
  let blinkIn = 2, blinkT = 0;
  function update(dt, smile) {
    blinkIn -= dt;
    if (blinkIn <= 0) { blinkT = 0.13; blinkIn = 2.2 + Math.random() * 3; }
    blinkT = Math.max(0, blinkT - dt);
    const sy = blinkT > 0 ? 0.12 : 1.25;
    for (const eye of eyes) eye.scale.y = sy;
    mouth.scale.setScalar(1 + 0.4 * smile);
  }

  return {
    root, bones, state,
    setVariant(slot, i) { const n = SLOTS[slot].names.length; state[slot][0] = ((i % n) + n) % n; rebuild(slot); },
    setColour(slot, i) { const n = SLOTS[slot].colours.length; state[slot][1] = ((i % n) + n) % n; paint(slot); },
    update,
  };
}

export function countTriangles(obj) {
  let n = 0;
  obj.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry;
    n += (g.index ? g.index.count : g.attributes.position.count) / 3;
  });
  return Math.round(n);
}
